import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase';
import {
  CartItem,
  CatalogItem,
  CategoryRecord,
  CustomerPage,
  CustomerProfile,
  FilterCategory,
  OrderRecord,
  SiteSettings,
} from './types';
import {
  DEFAULT_SETTINGS,
  IMAGES,
  INITIAL_CART,
  INITIAL_CATALOG,
  INITIAL_CATEGORIES,
  formatWhatsAppUrl,
  isDealActiveNow,
} from './store/catalog';
import { resolveCatalogAssetUrl } from './store/menuUtils';
import {
  createOrderInFirestore,
  fetchFreshStorefrontFromServer,
  readCachedStoreSnapshot,
  subscribeStorefront,
} from './store/firestoreStore';
import {
  ensureCustomerProfileForUser,
  saveCustomerProfileInFirestore,
  subscribeMyOrders,
  writeGuestCheckoutDetails,
} from './store/customerStore';
import { CustomerHeader } from './components/CustomerHeader';
import { CustomerFooter } from './components/CustomerFooter';
import { HomePage } from './components/HomePage';
import { MenuPage } from './components/MenuPage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { CartPage } from './components/CartPage';
import { CheckoutPage } from './components/CheckoutPage';
import { ConfirmationPage } from './components/ConfirmationPage';
import { LoginPage } from './components/LoginPage';
import { AboutPage } from './components/AboutPage';
import { ContactPage } from './components/ContactPage';
import { AdminPortal } from './components/AdminPortal';
import { InstallAppBanner, OfflineIndicator } from './components/PWAPrompt';

const CART_STORAGE_KEY = 'flavorist_cart_v1';

function readPersistedCart(): CartItem[] {
  if (typeof window === 'undefined') return INITIAL_CART;
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return INITIAL_CART;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_CART;
    return parsed
      .filter(
        (c): c is CartItem =>
          Boolean(c) &&
          typeof c.id === 'string' &&
          typeof c.name === 'string' &&
          typeof c.price === 'number' &&
          Number.isFinite(c.price) &&
          typeof c.qty === 'number' &&
          c.qty >= 1
      )
      .map((c) => ({
        id: c.id,
        name: c.name,
        size: typeof c.size === 'string' ? c.size : '',
        extras: Array.isArray(c.extras) ? c.extras.map(String) : [],
        price: Math.max(0, Math.round(c.price)),
        qty: Math.max(1, Math.min(99, Math.round(c.qty))),
        img: resolveCatalogAssetUrl(typeof c.img === 'string' ? c.img : '', c.id, c.name),
      }));
  } catch {
    return INITIAL_CART;
  }
}

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return hash === '#/admin' || path.endsWith('/admin');
}

export default function App() {
  const [inAdminMode, setInAdminMode] = useState<boolean>(isAdminPath);
  const [initialCache] = useState(() => readCachedStoreSnapshot());

  const [page, setPage] = useState<CustomerPage>('home');
  const [menuCategory, setMenuCategory] = useState<FilterCategory>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [categories, setCategories] = useState<CategoryRecord[]>(
    () => initialCache?.categories ?? INITIAL_CATEGORIES
  );
  const [catalog, setCatalog] = useState<CatalogItem[]>(
    () => initialCache?.products ?? INITIAL_CATALOG
  );
  const [settings, setSettings] = useState<SiteSettings>(
    () => initialCache?.settings ?? DEFAULT_SETTINGS
  );
  const [storeReady, setStoreReady] = useState<boolean>(false);
  const [activeProduct, setActiveProduct] = useState<CatalogItem>(() => {
    const source = initialCache?.products ?? INITIAL_CATALOG;
    return source.find((x) => x.name === 'Malai Boti') ?? source[0];
  });

  const [cart, setCart] = useState<CartItem[]>(readPersistedCart);
  const [badgeBounceKey, setBadgeBounceKey] = useState(0);
  const [latestOrder, setLatestOrder] = useState<OrderRecord | null>(null);

  // Customer Firebase Auth persistent session state
  const [customerUser, setCustomerUser] = useState<User | null>(null);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);

  const [isConfirmingOrder, setIsConfirmingOrder] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  const refreshStore = useCallback(async () => {
    try {
      const fresh = await fetchFreshStorefrontFromServer();
      setCategories(fresh.categories);
      setCatalog(fresh.products);
      setSettings(fresh.settings);
      setStoreReady(true);
    } catch {
      // Live onSnapshot listener reconciles automatically
    }
  }, []);

  useEffect(() => {
    let active = true;
    let initialServerResolved = false;

    const safetyTimer = window.setTimeout(() => {
      if (active) {
        initialServerResolved = true;
        setStoreReady(true);
      }
    }, 3500);

    fetchFreshStorefrontFromServer()
      .then((fresh) => {
        if (!active) return;
        initialServerResolved = true;
        window.clearTimeout(safetyTimer);
        setCategories(fresh.categories);
        setCatalog(fresh.products);
        setSettings(fresh.settings);
        setStoreReady(true);
      })
      .catch(() => {
        if (!active) return;
        initialServerResolved = true;
        window.clearTimeout(safetyTimer);
        setStoreReady(true);
      });

    const unsubscribe = subscribeStorefront((update) => {
      if (!active || !initialServerResolved) return;
      if (update.categories) {
        setCategories(update.categories);
      }
      if (update.products) {
        setCatalog(update.products);
      }
      if (update.settings) {
        setSettings(update.settings);
      }
    });

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  // Track persistent customer login across browser reloads
  useEffect(() => {
    let active = true;
    let unsubOrders: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (unsubOrders) {
        unsubOrders();
        unsubOrders = null;
      }

      setCustomerUser(user);
      if (!user) {
        setCustomerProfile(null);
        setMyOrders([]);
        return;
      }

      try {
        const profile = await ensureCustomerProfileForUser(user);
        if (active) {
          setCustomerProfile(profile);
        }
      } catch {
        // Non-fatal if user cancels or offline temporarily
      }

      unsubOrders = subscribeMyOrders(
        user.uid,
        (ordersList) => {
          if (active) setMyOrders(ordersList);
        },
        () => {
          // Silently ignore transient listener errors for non-admin sessions
        }
      );
    });

    return () => {
      active = false;
      unsubAuth();
      if (unsubOrders) unsubOrders();
    };
  }, []);

  useEffect(() => {
    const onRouteChange = () => {
      setInAdminMode(isAdminPath());
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }, [cart]);

  const enterAdminMode = useCallback(() => {
    setInAdminMode(true);
    setMobileMenuOpen(false);
    if (window.location.hash.replace(/\/+$/, '').toLowerCase() !== '#/admin') {
      window.location.hash = '#/admin';
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearAdminUrl = useCallback(() => {
    if (window.location.pathname.replace(/\/+$/, '').toLowerCase().endsWith('/admin')) {
      const cleanPath = window.location.pathname.replace(/\/admin\/?$/i, '/') || '/';
      window.history.pushState({}, '', cleanPath);
    } else if (window.location.hash.replace(/\/+$/, '').toLowerCase() === '#/admin') {
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
    }
  }, []);

  const navigateCustomer = useCallback(
    (nextPage: CustomerPage, subcat?: FilterCategory) => {
      setInAdminMode(false);
      clearAdminUrl();
      setMobileMenuOpen(false);
      setPage(nextPage);
      if (nextPage === 'menu') {
        setMenuCategory(subcat ?? 'all');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [clearAdminUrl]
  );

  const openProductByName = useCallback(
    (itemName: string) => {
      const found = catalog.find((x) => x.name === itemName) ?? catalog[0];
      if (!found) return;
      setInAdminMode(false);
      clearAdminUrl();
      setMobileMenuOpen(false);
      setActiveProduct(found);
      setPage('product');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [catalog, clearAdminUrl]
  );

  const handleOpenDeals = useCallback(() => {
    const activeDeals = catalog.filter((x) => isDealActiveNow(x));
    if (activeDeals.length === 1) {
      openProductByName(activeDeals[0].name);
    } else {
      navigateCustomer('menu', 'deals');
    }
  }, [catalog, navigateCustomer, openProductByName]);

  const handleAddToCart = (
    item: CatalogItem,
    sizeLabel: string,
    extras: string[],
    unitPrice: number,
    qty: number
  ) => {
    setCart((prev) => {
      const extrasKey = extras.slice().sort().join('|');
      const existingIdx = prev.findIndex(
        (c) =>
          c.name === item.name &&
          c.size === sizeLabel &&
          c.extras.slice().sort().join('|') === extrasKey
      );
      if (existingIdx >= 0) {
        return prev.map((c, idx) =>
          idx === existingIdx ? { ...c, qty: c.qty + qty } : c
        );
      }
      return [
        ...prev,
        {
          id: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: item.name,
          size: sizeLabel,
          extras,
          price: unitPrice,
          qty,
          img: item.img,
        },
      ];
    });
    setBadgeBounceKey((k) => k + 1);
  };

  const handleUpdateCartQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, qty: Math.max(1, item.qty + delta) } : item
      )
    );
  };

  const handleRemoveCartItem = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePlaceOrder = async (
    orderInput: Omit<OrderRecord, 'id' | 'status' | 'createdAt' | 'createdAtMs'>,
    detailsUsed: {
      name: string;
      phone: string;
      address: string;
      area: 'Canal Gardens' | 'Other Area';
    }
  ) => {
    setIsConfirmingOrder(true);
    try {
      const newOrder = await createOrderInFirestore(orderInput);

      if (customerUser) {
        // Persist any newly supplied or edited delivery details + increment order count in Firestore
        try {
          const cleanAddress = detailsUsed.address.trim();
          const existingAddresses = [...(customerProfile?.addresses || [])];
          let nextAddresses = existingAddresses;

          if (cleanAddress) {
            if (existingAddresses.length === 0) {
              nextAddresses = [
                {
                  id: 'addr-home',
                  label: 'Home',
                  address: cleanAddress,
                  area: detailsUsed.area,
                  isDefault: true,
                },
              ];
            } else {
              const defIdx = existingAddresses.findIndex((a) => a.isDefault);
              const targetIdx = defIdx >= 0 ? defIdx : 0;
              nextAddresses = existingAddresses.map((a, idx) =>
                idx === targetIdx
                  ? { ...a, address: cleanAddress, area: detailsUsed.area, isDefault: true }
                  : a
              );
            }
          }

          const updatedProfile = await saveCustomerProfileInFirestore(
            customerUser.uid,
            customerProfile,
            {
              name: detailsUsed.name || customerProfile?.name || 'Customer',
              phone: detailsUsed.phone || customerProfile?.phone || '',
              email: customerProfile?.email || '',
              address: cleanAddress || customerProfile?.address || '',
              area: detailsUsed.area || customerProfile?.area || 'Canal Gardens',
              addresses: nextAddresses,
              ordersCount: (customerProfile?.ordersCount ?? 0) + 1,
            }
          );
          setCustomerProfile(updatedProfile);
        } catch {
          // Order already saved; ignore secondary profile stat failure
        }
      } else {
        writeGuestCheckoutDetails(detailsUsed);
      }

      setLatestOrder(newOrder);
      setCart([]);
      setPage('confirmation');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      showToast('Could not submit order. Please check your connection or call us directly.');
    } finally {
      setIsConfirmingOrder(false);
    }
  };

  const resolvedActiveProduct =
    catalog.find((x) => x.id === activeProduct.id) ?? catalog[0] ?? activeProduct;
  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const activeNavKey =
    page === 'menu' && menuCategory === 'pizza'
      ? 'pizza'
      : (page === 'menu' && menuCategory === 'deals') ||
        (page === 'product' && resolvedActiveProduct?.isDeal)
      ? 'deals'
      : page;

  return (
    <div className="min-h-screen flex flex-col bg-secondary text-on-secondary">
      {inAdminMode ? (
        <AdminPortal
          onRefreshStore={refreshStore}
          onExitToStorefront={() => navigateCustomer('home')}
          onToast={showToast}
        />
      ) : !storeReady ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-gutter-md bg-secondary text-on-secondary px-page-margin">
          <img
            src={IMAGES.brandLogo}
            width={72}
            height={72}
            loading="lazy"
            alt="Flavorist Logo"
            className="w-18 h-18 object-contain"
          />
          <div className="w-10 h-10 rounded-full border-4 border-cream-gold/30 border-t-primary animate-spin" />
        </div>
      ) : (
        <>
          <CustomerHeader
            activeNav={activeNavKey}
            cartCount={cartCount}
            badgeBounceKey={badgeBounceKey}
            mobileMenuOpen={mobileMenuOpen}
            settings={settings}
            customerName={customerProfile?.name ?? customerUser?.displayName ?? null}
            onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
            onNavigate={navigateCustomer}
            onOpenDeal={handleOpenDeals}
          />

          <main className="flex-1">
            {page === 'home' && (
              <HomePage
                catalog={catalog}
                settings={settings}
                onNavigate={navigateCustomer}
                onOpenProduct={openProductByName}
              />
            )}

            {page === 'menu' && (
              <MenuPage
                catalog={catalog}
                categories={categories}
                activeCategory={menuCategory}
                onSelectCategory={setMenuCategory}
                onOpenProduct={openProductByName}
              />
            )}

            {page === 'product' && resolvedActiveProduct && (
              <ProductDetailPage
                product={resolvedActiveProduct}
                onBackToMenu={() => navigateCustomer('menu', menuCategory)}
                onAddToCart={handleAddToCart}
              />
            )}

            {page === 'cart' && (
              <CartPage
                cart={cart}
                freeDelivery={settings.freeDelivery}
                onUpdateQty={handleUpdateCartQty}
                onRemoveItem={handleRemoveCartItem}
                onBrowseMenu={() => navigateCustomer('menu', 'all')}
                onCheckout={() => navigateCustomer('checkout')}
              />
            )}

            {page === 'checkout' && (
              <CheckoutPage
                cart={cart}
                freeDelivery={settings.freeDelivery}
                storeAddress={settings.address}
                customerUser={customerUser}
                customerProfile={customerProfile}
                onProfileUpdated={(profile) => setCustomerProfile(profile)}
                onBrowseMenu={() => navigateCustomer('menu', 'all')}
                onPlaceOrder={handlePlaceOrder}
                onToast={showToast}
              />
            )}

            {page === 'confirmation' && (
              <ConfirmationPage
                order={latestOrder}
                phone1={settings.phone1}
                onBackHome={() => navigateCustomer('home')}
              />
            )}

            {page === 'login' && (
              <LoginPage
                customerUser={customerUser}
                customerProfile={customerProfile}
                myOrders={myOrders}
                shopPhone={settings.phone1}
                onProfileUpdated={(profile) => setCustomerProfile(profile)}
                onEnterAdminLogin={enterAdminMode}
                onBrowseMenu={() => navigateCustomer('menu', 'all')}
                onToast={showToast}
              />
            )}

            {page === 'about' && (
              <AboutPage
                settings={settings}
                onExploreMenu={() => navigateCustomer('menu', 'all')}
                onContactUs={() => navigateCustomer('contact')}
              />
            )}

            {page === 'contact' && <ContactPage settings={settings} onToast={showToast} />}
          </main>

          <CustomerFooter
            settings={settings}
            onToast={showToast}
            onOpenAdmin={enterAdminMode}
          />

          {/* Floating WhatsApp Button */}
          <a
            href={formatWhatsAppUrl(settings.whatsapp)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Chat with Flavorist on WhatsApp"
            title="WhatsApp Flavorist"
            className="btn-proto fixed bottom-5 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex items-center justify-center gap-1.5 bg-success text-on-success font-label text-label-lg px-4 py-3 lg:p-0 lg:w-14 lg:h-14 rounded-full shadow-md hover:bg-primary hover:text-on-primary ring-2 ring-cream-gold/40"
          >
            <svg className="w-5 h-5 lg:w-7 lg:h-7 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.8 14.08c-.24.68-1.41 1.3-1.96 1.38-.5.07-1.14.1-1.84-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07s.77-2.18 1.04-2.48c.27-.3.6-.37.8-.37h.58c.19 0 .44-.07.69.53.26.62.87 2.13.95 2.28.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.17-.31.38-.45.51-.15.15-.3.31-.13.61.17.3.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.37 1.46.3.15.47.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.34.08.12.08.7-.16 1.38z" />
            </svg>
            <span className="lg:hidden">WhatsApp</span>
          </a>
        </>
      )}

      {/* Loading Spinner Overlay (before Order Confirmation) */}
      {isConfirmingOrder && (
        <div className="fixed inset-0 z-50 bg-chocolate-dark/85 flex flex-col items-center justify-center gap-gutter-md">
          <div className="w-14 h-14 rounded-full border-4 border-cream-gold border-t-primary animate-spin" />
          <p className="font-headline text-headline-md text-cream-gold uppercase">
            Confirming your order...
          </p>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 right-6 z-50 bg-chocolate-dark text-cream-gold border border-primary px-gutter-lg py-3 rounded-full shadow-md font-label text-label-lg page-enter"
        >
          {toastMsg}
        </div>
      )}

      <OfflineIndicator />
      <InstallAppBanner />
    </div>
  );
}
