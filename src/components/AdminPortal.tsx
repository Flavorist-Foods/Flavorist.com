import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  AdminTab,
  CatalogItem,
  CategoryRecord,
  CustomerRecord,
  OrderRecord,
  OrderStatus,
  ProductPrices,
  ProductStatus,
  SiteSettings,
} from '../types';
import { IMAGES, getAdminPriceSummary, sanitizePhoneHref } from '../store/catalog';
import { isSyntheticPhoneEmail, subscribeAdminCustomers } from '../store/customerStore';
import {
  BOOTSTRAPPED_ADMIN_EMAILS,
  BOOTSTRAPPED_ADMIN_UIDS,
  bulkUpdatePricesInFirestore,
  checkAdminAccess,
  createCategoryInFirestore,
  deleteCategoryInFirestore,
  deleteOrderInFirestore,
  deleteProductInFirestore,
  ensureSelfAdminRecordInFirestore,
  fetchAllAdminStoreData,
  quickUpdateProductPriceInFirestore,
  renameCategoryInFirestore,
  reorderCategoriesInFirestore,
  saveProductInFirestore,
  saveSettingsInFirestore,
  seedFirestoreIfEmpty,
  subscribeAdminOrders,
  syncMenuUpdatesInFirestoreIfNeeded,
  updateOrderStatusInFirestore,
} from '../store/firestoreStore';
import { DEFAULT_FOOD_IMAGE, getMappedFoodImage, isPlaceholderImage } from '../store/menuUtils';
import { processImageToWebpDataUrl, uploadProcessedImage } from '../utils/imageUpload';
import {
  playOrderChime,
  showOrderSystemNotification,
  unlockOrderAudio,
} from '../utils/orderNotificationAudio';
import { FoodImage } from './FoodImage';

interface AdminPortalProps {
  onRefreshStore: () => Promise<void>;
  onExitToStorefront: () => void;
  onToast: (msg: string) => void;
}

const ADMIN_TABS: { id: AdminTab; label: string }[] = [
  { id: 'orders', label: 'Orders' },
  { id: 'customers', label: 'Customers' },
  { id: 'products', label: 'Products' },
  { id: 'categories', label: 'Categories' },
  { id: 'deals', label: 'Deals' },
  { id: 'settings', label: 'Basic Settings' },
  { id: 'security', label: 'Password' },
];

const ORDER_STATUSES: OrderStatus[] = [
  'New',
  'Preparing',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

const ORDER_STATUS_BADGE_CLASS: Record<OrderStatus, string> = {
  New: 'bg-fire-red text-on-fire-red',
  Preparing: 'bg-flame-yellow text-on-flame-yellow',
  'Out for Delivery': 'bg-primary text-on-primary',
  Delivered: 'bg-success text-on-success',
  Cancelled: 'bg-surface-container text-outline',
};

const SEEN_ORDERS_STORAGE_KEY = 'flavorist_admin_seen_order_ids_v1';

function readPersistedSeenOrderIds(): Set<string> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SEEN_ORDERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return new Set(parsed.map((id) => String(id)));
  } catch {
    return null;
  }
}

function writePersistedSeenOrderIds(ids: Iterable<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(ids).slice(-250);
    window.localStorage.setItem(SEEN_ORDERS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage failures in restricted WebViews
  }
}

const STATUS_LABELS: Record<ProductStatus, string> = {
  available: 'Available',
  out_of_stock: 'Out of Stock',
  hidden: 'Hidden',
};

const STATUS_BADGE_CLASS: Record<ProductStatus, string> = {
  available: 'bg-success text-on-success',
  out_of_stock: 'bg-flame-yellow text-on-flame-yellow',
  hidden: 'bg-surface-container text-outline',
};

export const AdminPortal: React.FC<AdminPortalProps> = ({
  onRefreshStore,
  onExitToStorefront,
  onToast,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string>('');

  // Auth form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Admin workspace data
  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [products, setProducts] = useState<CatalogItem[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Orders & live notification state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | OrderStatus>('All');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [selectedCustomerIdFilter, setSelectedCustomerIdFilter] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  const [liveOrderAlert, setLiveOrderAlert] = useState<OrderRecord | null>(null);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<OrderRecord | null>(null);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const ordersInitializedRef = useRef(false);

  // Customers state
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Unlock audio playback cleanly on the admin's first interaction & resume
  useEffect(() => {
    if (!firebaseUser || !isAuthorizedAdmin) return;
    const handleUnlock = () => {
      unlockOrderAudio();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        unlockOrderAudio();
      }
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('touchstart', handleUnlock, { passive: true });
    window.addEventListener('click', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('touchstart', handleUnlock);
      window.removeEventListener('click', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [firebaseUser, isAuthorizedAdmin]);

  // Products filter & quick-edit state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCat, setFilterCat] = useState<string>('all');
  const [quickPrices, setQuickPrices] = useState<Record<string, ProductPrices>>({});
  const [savingQuickId, setSavingQuickId] = useState<string | null>(null);

  // Bulk price tool state
  const [bulkCat, setBulkCat] = useState<string>('');
  const [bulkDirection, setBulkDirection] = useState<'increase' | 'decrease'>('increase');
  const [bulkMode, setBulkMode] = useState<'percent' | 'fixed'>('percent');
  const [bulkAmount, setBulkAmount] = useState<string>('10');
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  // Add/Edit Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodHasSizes, setProdHasSizes] = useState(false);
  const [prodBase, setProdBase] = useState('');
  const [prodS, setProdS] = useState('');
  const [prodM, setProdM] = useState('');
  const [prodL, setProdL] = useState('');
  const [prodStatus, setProdStatus] = useState<ProductStatus>('available');
  const [prodImgPreview, setProdImgPreview] = useState('');
  const [prodPendingDataUrl, setProdPendingDataUrl] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  // Delete product / deal modal state
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);

  // Categories tab state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteCatModal, setDeleteCatModal] = useState<{
    category: CategoryRecord;
    productCount: number;
    moveTargetId: string;
  } | null>(null);

  // Deals modal state
  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [editingDealId, setEditingDealId] = useState<string | null>(null);
  const [dealName, setDealName] = useState('');
  const [dealIncludedText, setDealIncludedText] = useState('');
  const [dealPrice, setDealPrice] = useState('');
  const [dealActive, setDealActive] = useState(true);
  const [dealStartDate, setDealStartDate] = useState('');
  const [dealEndDate, setDealEndDate] = useState('');
  const [dealImgPreview, setDealImgPreview] = useState('');
  const [dealPendingDataUrl, setDealPendingDataUrl] = useState<string | null>(null);
  const [savingDeal, setSavingDeal] = useState(false);

  // Settings tab state
  const [settingsForm, setSettingsForm] = useState<SiteSettings | null>(null);
  const [logoPendingDataUrl, setLogoPendingDataUrl] = useState<string | null>(null);
  const [heroPendingDataUrl, setHeroPendingDataUrl] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Change password state
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const showBanner = useCallback(
    (type: 'success' | 'error', text: string) => {
      setBanner({ type, text });
      onToast(text);
    },
    [onToast]
  );

  const formatFirebaseAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password login is not enabled in Firebase Console yet. Click "Continue with Google (Gmail)" below to open the Admin Panel immediately.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Incorrect email or password. Try "Forgot password?" or sign in with Google below.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in window was closed. Please try again.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Browser blocked the sign-in popup. Please allow popups and try again.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain must be added in Firebase Console → Authentication → Settings → Authorized domains.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters long.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts. Please wait a moment and try again.';
    }
    return msg || 'Authentication failed. Please try again.';
  };

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setIsAuthorizedAdmin(false);
        setAdminEmail('');
        setAuthReady(true);
        return;
      }
      const allowed = await checkAdminAccess(user);
      setIsAuthorizedAdmin(allowed);
      setAdminEmail(user.email || '');
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!firebaseUser || !isAuthorizedAdmin) return;
    setLoadingData(true);
    try {
      await ensureSelfAdminRecordInFirestore(firebaseUser);
      await seedFirestoreIfEmpty();
      let data = await fetchAllAdminStoreData();
      const migrated = await syncMenuUpdatesInFirestoreIfNeeded(data.products);
      if (migrated) {
        data = await fetchAllAdminStoreData();
        await onRefreshStore();
      }
      setCategories(data.categories);
      setProducts(data.products);
      setSettings(data.settings);
      setSettingsForm(data.settings);
      setBulkCat((prev) => prev || data.categories[0]?.id || '');
      const nextQuick: Record<string, ProductPrices> = {};
      for (const p of data.products) {
        nextQuick[p.id] = { ...p.prices };
      }
      setQuickPrices(nextQuick);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to load admin data.');
    } finally {
      setLoadingData(false);
    }
  }, [firebaseUser, isAuthorizedAdmin, onRefreshStore, showBanner]);

  useEffect(() => {
    if (firebaseUser && isAuthorizedAdmin) {
      void loadAdminData();
    }
  }, [firebaseUser, isAuthorizedAdmin, loadAdminData]);

  // Live Orders Subscription + Notifications
  useEffect(() => {
    if (!firebaseUser || !isAuthorizedAdmin) {
      setOrders([]);
      seenOrderIdsRef.current = new Set();
      ordersInitializedRef.current = false;
      setLiveOrderAlert(null);
      setAlertDismissed(false);
      return;
    }

    const notifyForOrder = (order: OrderRecord) => {
      onToast(`New Order #FLV-${order.id} from ${order.customerName}!`);
      if (soundEnabledRef.current) {
        void playOrderChime();
      }
      void showOrderSystemNotification(order, !soundEnabledRef.current);
    };

    const unsubscribe = subscribeAdminOrders(
      (incomingOrders) => {
        if (!ordersInitializedRef.current) {
          const persistedIds = readPersistedSeenOrderIds();
          seenOrderIdsRef.current = new Set(incomingOrders.map((o) => o.id));
          ordersInitializedRef.current = true;
          setOrders(incomingOrders);
          writePersistedSeenOrderIds(seenOrderIdsRef.current);

          const unseenNewOrders = persistedIds
            ? incomingOrders.filter((o) => !persistedIds.has(o.id) && o.status === 'New')
            : [];
          const firstNew = incomingOrders.find((o) => o.status === 'New');
          if (unseenNewOrders.length > 0) {
            const newest = unseenNewOrders[0];
            setLiveOrderAlert(newest);
            setAlertDismissed(false);
            notifyForOrder(newest);
          } else if (firstNew) {
            setLiveOrderAlert(firstNew);
            setAlertDismissed(false);
          }
          return;
        }

        const freshNewOrders = incomingOrders.filter(
          (o) => !seenOrderIdsRef.current.has(o.id) && o.status === 'New'
        );
        incomingOrders.forEach((o) => seenOrderIdsRef.current.add(o.id));
        setOrders(incomingOrders);
        writePersistedSeenOrderIds(seenOrderIdsRef.current);

        if (freshNewOrders.length > 0) {
          const newest = freshNewOrders[0];
          setLiveOrderAlert(newest);
          setAlertDismissed(false);
          notifyForOrder(newest);
        }
      },
      (err) => {
        showBanner('error', err instanceof Error ? err.message : 'Failed to load live orders.');
      }
    );

    return unsubscribe;
  }, [firebaseUser, isAuthorizedAdmin, onToast, showBanner]);

  // Live Customers Subscription
  useEffect(() => {
    if (!firebaseUser || !isAuthorizedAdmin) {
      setCustomers([]);
      return;
    }
    return subscribeAdminCustomers(
      (list) => setCustomers(list),
      (err) => {
        showBanner('error', err instanceof Error ? err.message : 'Failed to load customers.');
      }
    );
  }, [firebaseUser, isAuthorizedAdmin, showBanner]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');

    const trimmedEmail = loginEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAuthError('Please enter a valid email address.');
      return;
    }

    if (!loginPassword) {
      setAuthError('Please enter your password.');
      return;
    }

    setAuthBusy(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, loginPassword);
      setLoginPassword('');
      setActiveTab('orders');
      setBanner(null);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setLoginPassword('');
      setActiveTab('orders');
      setBanner(null);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError('');
    setAuthNotice('');
    const trimmedEmail = loginEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAuthError('Enter your admin email address above first, then click Forgot password.');
      return;
    }
    setAuthBusy(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setAuthNotice(`Password reset email sent to ${trimmedEmail}. Check your inbox (and Spam folder).`);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setAuthBusy(true);
    try {
      await reload(auth.currentUser);
      const allowed = await checkAdminAccess(auth.currentUser);
      setFirebaseUser(auth.currentUser);
      setIsAuthorizedAdmin(allowed);
      if (!auth.currentUser.emailVerified) {
        setAuthError('Your email is still not verified. Please click the verification link in your inbox.');
      }
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    try {
      window.localStorage.removeItem(SEEN_ORDERS_STORAGE_KEY);
    } catch {
      // ignore
    }
    setIsAuthorizedAdmin(false);
    setAdminEmail('');
    setAlertDismissed(false);
    setBanner(null);
    onToast('Logged out.');
  };

  const categoryNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) map[c.id] = c.name;
    return map;
  }, [categories]);

  const regularProducts = useMemo(
    () => products.filter((p) => !p.isDeal),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return regularProducts.filter((p) => {
      if (filterCat !== 'all' && p.cat !== filterCat) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.desc.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [regularProducts, filterCat, searchQuery]);

  const dealItems = useMemo(() => products.filter((p) => p.isDeal), [products]);

  const newOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'New').length,
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (selectedCustomerIdFilter && o.customerId !== selectedCustomerIdFilter) return false;
      if (orderStatusFilter !== 'All' && o.status !== orderStatusFilter) return false;
      if (
        q &&
        !o.customerName.toLowerCase().includes(q) &&
        !o.phone.toLowerCase().includes(q) &&
        !(o.customerEmail || '').toLowerCase().includes(q) &&
        !o.id.toLowerCase().includes(q) &&
        !o.itemsSummary.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, orderStatusFilter, orderSearchQuery, selectedCustomerIdFilter]);

  const customerOrderCountMap = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of orders) {
      if (o.customerId) {
        counts[o.customerId] = (counts[o.customerId] || 0) + 1;
      }
    }
    return counts;
  }, [orders]);

  const customerNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of customers) map[c.id] = c.name;
    return map;
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.area.toLowerCase().includes(q)
    );
  }, [customers, customerSearchQuery]);

  const handleUpdateOrderStatus = async (order: OrderRecord, nextStatus: OrderStatus) => {
    setUpdatingOrderId(order.id);
    try {
      await updateOrderStatusInFirestore(order.id, nextStatus);
      if (liveOrderAlert?.id === order.id && nextStatus !== 'New') {
        setLiveOrderAlert(null);
      }
      showBanner('success', `Order #FLV-${order.id} marked as ${nextStatus}.`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to update order status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmDeleteOrder = async () => {
    if (!deleteOrderTarget) return;
    const target = deleteOrderTarget;
    try {
      await deleteOrderInFirestore(target.id);
      setDeleteOrderTarget(null);
      if (liveOrderAlert?.id === target.id) {
        setLiveOrderAlert(null);
      }
      showBanner('success', `Order #FLV-${target.id} deleted.`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not delete order.');
    }
  };

  // Quick-Edit Price Save
  const handleQuickPriceSave = async (item: CatalogItem) => {
    const edited = quickPrices[item.id];
    if (!edited) return;
    setSavingQuickId(item.id);
    try {
      await quickUpdateProductPriceInFirestore(item.id, edited);
      await loadAdminData();
      await onRefreshStore();
      showBanner('success', `Updated price for ${item.name}.`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to update price.');
    } finally {
      setSavingQuickId(null);
    }
  };

  // Bulk Pricing Tool
  const handleApplyBulkPricing = async () => {
    setBulkConfirmOpen(false);
    const num = Number(bulkAmount);
    if (!bulkCat || !Number.isFinite(num) || num <= 0) {
      showBanner('error', 'Enter a valid amount greater than 0.');
      return;
    }
    try {
      const updatedCount = await bulkUpdatePricesInFirestore(
        bulkCat,
        products,
        bulkDirection,
        bulkMode,
        num
      );
      await loadAdminData();
      await onRefreshStore();
      showBanner(
        'success',
        `Updated prices on ${updatedCount} items in ${categoryNameMap[bulkCat] || bulkCat}.`
      );
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Bulk price update failed.');
    }
  };

  // Open Add / Edit Product Modal
  const openAddProductModal = () => {
    const defaultCat = categories.find((c) => c.id !== 'deals')?.id || categories[0]?.id || 'burgers';
    setEditingProductId(null);
    setProdName('');
    setProdCat(defaultCat);
    setProdDesc('');
    setProdHasSizes(defaultCat === 'pizza');
    setProdBase('');
    setProdS(defaultCat === 'pizza' ? '500' : '');
    setProdM(defaultCat === 'pizza' ? '1000' : '');
    setProdL(defaultCat === 'pizza' ? '1400' : '');
    setProdStatus('available');
    setProdImgPreview(DEFAULT_FOOD_IMAGE);
    setProdPendingDataUrl(null);
    setProductModalOpen(true);
  };

  const openEditProductModal = (item: CatalogItem) => {
    const hasSizes = item.prices.base === undefined;
    setEditingProductId(item.id);
    setProdName(item.name);
    setProdCat(item.cat);
    setProdDesc(item.desc);
    setProdHasSizes(hasSizes);
    setProdBase(item.prices.base !== undefined ? String(item.prices.base) : '');
    setProdS(item.prices.S !== undefined ? String(item.prices.S) : '');
    setProdM(item.prices.M !== undefined ? String(item.prices.M) : '');
    setProdL(item.prices.L !== undefined ? String(item.prices.L) : '');
    setProdStatus(item.status);
    setProdImgPreview(item.img);
    setProdPendingDataUrl(null);
    setProductModalOpen(true);
  };

  const handleImageFileSelect = async (
    file: File | undefined,
    onPreview: (url: string) => void,
    onPending: (url: string) => void
  ) => {
    if (!file) return;
    try {
      const webpDataUrl = await processImageToWebpDataUrl(file);
      onPreview(webpDataUrl);
      onPending(webpDataUrl);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Invalid image file.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) {
      showBanner('error', 'Product name is required.');
      return;
    }

    const prices: ProductPrices = {};
    if (prodHasSizes) {
      if (prodS.trim() !== '' && Number(prodS) >= 0) prices.S = Math.round(Number(prodS));
      if (prodM.trim() !== '' && Number(prodM) >= 0) prices.M = Math.round(Number(prodM));
      if (prodL.trim() !== '' && Number(prodL) >= 0) prices.L = Math.round(Number(prodL));
      if (prices.S === undefined && prices.M === undefined && prices.L === undefined) {
        showBanner('error', 'Enter at least one size price.');
        return;
      }
    } else {
      const baseNum = Number(prodBase);
      if (prodBase.trim() === '' || !Number.isFinite(baseNum) || baseNum <= 0) {
        showBanner('error', 'Enter a valid product price.');
        return;
      }
      prices.base = Math.round(baseNum);
    }

    setSavingProduct(true);
    try {
      let imgUrl = prodImgPreview;
      if (prodPendingDataUrl) {
        imgUrl = await uploadProcessedImage(prodPendingDataUrl);
      }

      const existingItem = editingProductId
        ? products.find((p) => p.id === editingProductId)
        : undefined;
      const maxSort = products.reduce((m, p) => Math.max(m, p.sortOrder ?? 0), 0);

      await saveProductInFirestore(editingProductId, {
        name: prodName.trim(),
        cat: prodCat,
        desc: prodDesc.trim(),
        img: imgUrl,
        prices,
        status: prodStatus,
        isDeal: existingItem?.isDeal ?? prodCat === 'deals',
        included: existingItem?.included ?? [],
        startDate: existingItem?.startDate ?? '',
        endDate: existingItem?.endDate ?? '',
        sortOrder: existingItem?.sortOrder ?? maxSort + 1,
      });

      showBanner(
        'success',
        editingProductId
          ? `Saved changes to ${prodName.trim()}.`
          : `Added ${prodName.trim()} to the menu.`
      );
      setProductModalOpen(false);
      await loadAdminData();
      await onRefreshStore();
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await deleteProductInFirestore(target.id);
      setDeleteTarget(null);
      await loadAdminData();
      await onRefreshStore();
      showBanner('success', `${target.name} was deleted from the website.`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  // Categories Handlers
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      await createCategoryInFirestore(newCategoryName.trim(), categories);
      setNewCategoryName('');
      await loadAdminData();
      await onRefreshStore();
      showBanner('success', 'Category added.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to add category.');
    }
  };

  const handleRenameCategory = async (id: string) => {
    if (!renameValue.trim()) return;
    try {
      await renameCategoryInFirestore(id, renameValue.trim());
      setRenamingId(null);
      await loadAdminData();
      await onRefreshStore();
      showBanner('success', 'Category renamed.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to rename category.');
    }
  };

  const handleMoveCategory = async (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIdx, 0, moved);
    setCategories(reordered);
    try {
      await reorderCategoriesInFirestore(reordered);
      await onRefreshStore();
      showBanner('success', 'Category order saved.');
    } catch (err) {
      await loadAdminData();
      showBanner('error', err instanceof Error ? err.message : 'Could not reorder categories.');
    }
  };

  const handleRequestDeleteCategory = async (cat: CategoryRecord) => {
    const count = products.filter((p) => p.cat === cat.id).length;
    if (count > 0) {
      const otherCat = categories.find((c) => c.id !== cat.id)?.id || '';
      setDeleteCatModal({ category: cat, productCount: count, moveTargetId: otherCat });
      return;
    }
    try {
      await deleteCategoryInFirestore(cat.id, 'delete', undefined, products);
      await loadAdminData();
      await onRefreshStore();
      showBanner('success', `Deleted category "${cat.name}".`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not delete category.');
    }
  };

  const handleConfirmDeleteCategory = async (action: 'move' | 'delete') => {
    if (!deleteCatModal) return;
    try {
      await deleteCategoryInFirestore(
        deleteCatModal.category.id,
        action,
        action === 'move' ? deleteCatModal.moveTargetId : undefined,
        products
      );
      const name = deleteCatModal.category.name;
      setDeleteCatModal(null);
      await loadAdminData();
      await onRefreshStore();
      showBanner('success', `Deleted category "${name}".`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to delete category.');
    }
  };

  // Deals Handlers
  const openAddDealModal = () => {
    setEditingDealId(null);
    setDealName('');
    setDealIncludedText('');
    setDealPrice('');
    setDealActive(true);
    setDealStartDate('');
    setDealEndDate('');
    setDealImgPreview(dealItems[0]?.img || DEFAULT_FOOD_IMAGE);
    setDealPendingDataUrl(null);
    setDealModalOpen(true);
  };

  const openEditDealModal = (deal: CatalogItem) => {
    setEditingDealId(deal.id);
    setDealName(deal.name);
    setDealIncludedText((deal.included || []).join(', '));
    setDealPrice(String(deal.prices.base ?? 550));
    setDealActive(deal.status === 'available');
    setDealStartDate(deal.startDate || '');
    setDealEndDate(deal.endDate || '');
    setDealImgPreview(deal.img);
    setDealPendingDataUrl(null);
    setDealModalOpen(true);
  };

  const handleSaveDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Number(dealPrice);
    if (!dealName.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
      showBanner('error', 'Deal name and a valid deal price are required.');
      return;
    }

    const included = dealIncludedText
      .split(/,|\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingDeal(true);
    try {
      let imgUrl = dealImgPreview;
      if (dealPendingDataUrl) {
        imgUrl = await uploadProcessedImage(dealPendingDataUrl);
      }

      const existingDeal = editingDealId ? products.find((p) => p.id === editingDealId) : undefined;
      const maxSort = products.reduce((m, p) => Math.max(m, p.sortOrder ?? 0), 0);
      const resolvedDealCat =
        categories.find((c) => c.id === 'deals')?.id ||
        categories.find((c) => c.name.toLowerCase() === 'deals')?.id ||
        existingDeal?.cat ||
        categories[0]?.id ||
        'deals';

      await saveProductInFirestore(editingDealId, {
        name: dealName.trim(),
        cat: resolvedDealCat,
        img: imgUrl,
        prices: { base: Math.round(priceNum) },
        desc: included.join(' + ') || dealName.trim(),
        status: dealActive ? 'available' : 'hidden',
        isDeal: true,
        included,
        startDate: dealStartDate || '',
        endDate: dealEndDate || '',
        sortOrder: existingDeal?.sortOrder ?? maxSort + 1,
      });

      showBanner(
        'success',
        editingDealId ? `Updated deal "${dealName.trim()}".` : `Created deal "${dealName.trim()}".`
      );
      setDealModalOpen(false);
      await loadAdminData();
      await onRefreshStore();
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save deal.');
    } finally {
      setSavingDeal(false);
    }
  };

  const handleToggleDealSwitch = async (deal: CatalogItem) => {
    const nextActive = deal.status !== 'available';
    try {
      await saveProductInFirestore(deal.id, {
        name: deal.name,
        cat: deal.cat || 'deals',
        img: deal.img,
        prices: { base: deal.prices.base ?? 550 },
        desc: deal.desc || (deal.included || []).join(' + ') || deal.name,
        status: nextActive ? 'available' : 'hidden',
        isDeal: true,
        included: deal.included || [],
        startDate: deal.startDate || '',
        endDate: deal.endDate || '',
        sortOrder: deal.sortOrder ?? 0,
      });
      await loadAdminData();
      await onRefreshStore();
      showBanner('success', `${deal.name} is now ${nextActive ? 'ON' : 'OFF'}.`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not update deal status.');
    }
  };

  // Settings Save
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    setSavingSettings(true);
    try {
      let logoUrl = settingsForm.logoUrl;
      let heroBannerUrl = settingsForm.heroBannerUrl;
      if (logoPendingDataUrl) {
        logoUrl = await uploadProcessedImage(logoPendingDataUrl);
      }
      if (heroPendingDataUrl) {
        heroBannerUrl = await uploadProcessedImage(heroPendingDataUrl);
      }

      const saved = await saveSettingsInFirestore({
        ...settingsForm,
        logoUrl,
        heroBannerUrl,
      });

      setSettings(saved);
      setSettingsForm(saved);
      setLogoPendingDataUrl(null);
      setHeroPendingDataUrl(null);
      await onRefreshStore();
      showBanner('success', 'Store settings updated across the website.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  // Password Change (for Email/Password accounts)
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email) return;
    if (newPwd.length < 8) {
      showBanner('error', 'New password must be at least 8 characters.');
      return;
    }
    if (newPwd !== confirmNewPwd) {
      showBanner('error', 'New passwords do not match.');
      return;
    }
    setSavingPwd(true);
    try {
      const credential = EmailAuthProvider.credential(firebaseUser.email, currentPwd);
      await reauthenticateWithCredential(firebaseUser, credential);
      await updatePassword(firebaseUser, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmNewPwd('');
      showBanner('success', 'Password changed successfully.');
    } catch (err) {
      showBanner('error', formatFirebaseAuthError(err));
    } finally {
      setSavingPwd(false);
    }
  };

  const handleLinkPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email) return;
    if (newPwd.length < 8) {
      showBanner('error', 'Password must be at least 8 characters.');
      return;
    }
    if (newPwd !== confirmNewPwd) {
      showBanner('error', 'Passwords do not match.');
      return;
    }
    setSavingPwd(true);
    try {
      const credential = EmailAuthProvider.credential(firebaseUser.email, newPwd);
      await linkWithCredential(firebaseUser, credential);
      setNewPwd('');
      setConfirmNewPwd('');
      showBanner('success', `Password set! You can now also sign in with ${firebaseUser.email} and this password.`);
    } catch (err) {
      showBanner('error', formatFirebaseAuthError(err));
    } finally {
      setSavingPwd(false);
    }
  };

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'password')
  );

  // Loading Firebase Auth Check
  if (!authReady) {
    return (
      <section className="flex-1 flex items-center justify-center py-section px-page-margin bg-secondary">
        <div className="bg-surface text-secondary rounded-xl p-gutter-xl shadow-lg font-title text-title-lg">
          Checking admin access...
        </div>
      </section>
    );
  }

  // Signed in, but email unverified or not an authorized admin
  if (firebaseUser && !isAuthorizedAdmin) {
    const rawEmail = (firebaseUser.email || '').toLowerCase();
    const isPhoneAccount = isSyntheticPhoneEmail(rawEmail);
    const isBootstrappedCandidate =
      BOOTSTRAPPED_ADMIN_EMAILS.includes(rawEmail) ||
      BOOTSTRAPPED_ADMIN_UIDS.includes(firebaseUser.uid);
    const needsVerification =
      !firebaseUser.emailVerified && !isPhoneAccount && isBootstrappedCandidate;
    const safeAccountLabel = isPhoneAccount
      ? `customer phone account (${rawEmail.split('@')[0]})`
      : firebaseUser.email || 'unknown user';
    return (
      <section className="flex-1 flex items-center justify-center py-section px-page-margin lg:px-gutter-xl bg-secondary">
        <div className="max-w-md w-full bg-surface text-on-surface rounded-xl p-gutter-lg lg:p-gutter-xl shadow-lg flex flex-col gap-gutter-md text-center page-enter">
          <img
            src={settings?.logoUrl || IMAGES.brandLogo}
            width={56}
            height={56}
            loading="lazy"
            alt="Flavorist Logo"
            className="w-14 h-14 object-contain mx-auto"
          />
          <h1 className="font-headline text-headline-lg text-secondary uppercase">
            {needsVerification ? 'Verify Your Email' : 'Admin Access Required'}
          </h1>
          <p className="font-body text-body-md text-outline">
            {needsVerification
              ? `Signed in as ${firebaseUser.email}. Please check your inbox and click the verification link, then refresh.`
              : `Signed in as ${safeAccountLabel}, which is not authorized for Flavorist Admin.`}
          </p>
          {authError && (
            <p
              role="alert"
              className="rounded-lg bg-error/10 border border-error px-3 py-2 font-label text-label-sm text-error"
            >
              {authError}
            </p>
          )}
          {needsVerification && (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={authBusy}
                onClick={handleRefreshVerification}
                className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-flame-yellow disabled:opacity-60"
              >
                I&apos;ve Verified — Refresh
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={async () => {
                  try {
                    await sendEmailVerification(firebaseUser);
                    onToast('Verification email sent.');
                  } catch (err) {
                    setAuthError(formatFirebaseAuthError(err));
                  }
                }}
                className="font-label text-label-sm text-secondary underline cursor-pointer"
              >
                Resend Verification Email
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="btn-proto w-full bg-fire-red text-on-fire-red font-label text-label-lg py-3 rounded-full cursor-pointer"
          >
            Sign Out &amp; Switch Account
          </button>
          <button
            type="button"
            onClick={onExitToStorefront}
            className="font-label text-label-sm text-outline hover:text-secondary underline cursor-pointer"
          >
            ← Back to Website
          </button>
        </div>
      </section>
    );
  }

  // Unauthenticated Screen: Simple Email + Password Login (with Google fallback)
  if (!firebaseUser) {
    return (
      <section className="flex-1 flex items-center justify-center py-section px-page-margin lg:px-gutter-xl bg-secondary">
        <form
          onSubmit={handleLogin}
          className="max-w-md w-full bg-surface text-on-surface rounded-xl p-gutter-lg lg:p-gutter-xl shadow-lg flex flex-col gap-gutter-md page-enter"
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <img
              src={settings?.logoUrl || IMAGES.brandLogo}
              width={56}
              height={56}
              loading="lazy"
              alt="Flavorist Logo"
              className="w-14 h-14 object-contain"
            />
            <h1 className="font-headline text-headline-lg text-secondary uppercase">
              Flavorist Admin Login
            </h1>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-secondary uppercase">Email</span>
            <input
              type="email"
              value={loginEmail}
              onChange={(e) => {
                setLoginEmail(e.target.value);
                if (authError) setAuthError('');
              }}
              placeholder="Enter Email"
              autoComplete="username"
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-3 text-on-surface focus:outline-2 focus:outline-primary"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-secondary uppercase">Password</span>
            <input
              type="password"
              value={loginPassword}
              onChange={(e) => {
                setLoginPassword(e.target.value);
                if (authError) setAuthError('');
              }}
              placeholder="Enter password"
              autoComplete="current-password"
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-3 text-on-surface focus:outline-2 focus:outline-primary"
            />
          </label>

          {authError && (
            <p
              role="alert"
              className="rounded-lg bg-error/10 border border-error px-3 py-2 font-label text-label-sm text-error text-center"
            >
              {authError}
            </p>
          )}

          {authNotice && (
            <p
              role="status"
              className="rounded-lg bg-success/10 border border-success px-3 py-2 font-label text-label-sm text-success text-center"
            >
              {authNotice}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3.5 rounded-full cursor-pointer hover:bg-flame-yellow disabled:opacity-60"
          >
            {authBusy ? 'Please wait...' : 'Login'}
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={handleForgotPassword}
              className="font-label text-label-sm text-outline hover:text-primary underline cursor-pointer"
            >
              Forgot password?
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-outline-subtle" />
            <span className="font-label text-label-sm text-outline uppercase">or</span>
            <span className="h-px flex-1 bg-outline-subtle" />
          </div>

          <button
            type="button"
            disabled={authBusy}
            onClick={handleGoogleLogin}
            className="btn-proto w-full bg-surface-container text-secondary border border-outline-subtle font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-cream-gold disabled:opacity-60 flex items-center justify-center gap-2.5"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.79 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.91 6.16-4.91z"
              />
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-2 3.72-4.94 3.72-8.69z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#34A853"
                d="M12 23c3.24 0 5.95-1.08 7.93-2.91l-3.7-2.87c-1.07.72-2.44 1.19-4.23 1.19-2.86 0-5.29-2.31-6.16-4.91H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
            </svg>
            <span>Continue with Google (Gmail)</span>
          </button>

          <button
            type="button"
            onClick={onExitToStorefront}
            className="font-label text-label-sm text-outline hover:text-secondary underline text-center cursor-pointer"
          >
            ← Back to Website
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-screen">
      {/* Persistent Admin Sidebar */}
      <aside className="lg:col-span-3 bg-chocolate-dark text-on-chocolate-dark p-gutter-md lg:p-gutter-lg flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-outline/30 gap-gutter-md">
        <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <img
                src={settings?.logoUrl || IMAGES.brandLogo}
                width={44}
                height={44}
                loading="lazy"
                alt="Flavorist Logo"
                className="w-11 h-11 object-contain shrink-0"
              />
              <div>
                <span className="font-script text-script-md text-cream-gold block leading-none">
                  Flavorist
                </span>
                <span className="font-label text-label-sm text-surface-container-high/80">
                  Owner Admin
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden px-3 py-2 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm cursor-pointer"
            >
              Logout
            </button>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {ADMIN_TABS.map((tab) => {
              const active = activeTab === tab.id;
              const badgeCount = tab.id === 'orders' ? newOrdersCount : 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id === 'orders') {
                      setSelectedCustomerIdFilter('');
                    }
                    setBanner(null);
                  }}
                  className={`flex items-center justify-between gap-2 text-left px-4 py-2.5 lg:py-3 rounded-full font-label text-label-sm lg:text-label-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'text-on-chocolate-dark hover:bg-secondary'
                  }`}
                >
                  <span>{tab.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-label-sm tabular-nums ${
                        active
                          ? 'bg-chocolate-dark text-cream-gold'
                          : 'bg-fire-red text-on-fire-red animate-pulse'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col gap-2">
          <p className="font-body text-label-sm text-surface-container-high/70 text-center truncate">
            {adminEmail}
          </p>
          <button
            type="button"
            onClick={onExitToStorefront}
            className="btn-proto bg-surface text-secondary font-label text-label-lg py-2.5 rounded-full cursor-pointer hover:bg-cream-gold"
          >
            View Website
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="btn-proto bg-fire-red text-on-fire-red font-label text-label-lg py-2.5 rounded-full cursor-pointer"
          >
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="lg:col-span-9 p-page-margin lg:p-gutter-xl bg-secondary text-on-secondary flex flex-col gap-gutter-md">
        {/* Mobile Storefront Link */}
        <div className="flex lg:hidden items-center justify-between gap-2">
          <span className="font-body text-label-sm text-surface-container-high truncate">
            {adminEmail}
          </span>
          <button
            type="button"
            onClick={onExitToStorefront}
            className="px-3.5 py-1.5 rounded-full bg-surface text-secondary font-label text-label-sm cursor-pointer shrink-0"
          >
            View Website
          </button>
        </div>

        {/* Live Order Notification Banner */}
        {(liveOrderAlert || (!alertDismissed && newOrdersCount > 0)) && (
          <div
            role="alert"
            className="rounded-xl bg-primary text-on-primary px-4 py-3 shadow-md ring-2 ring-flame-yellow flex flex-wrap items-center justify-between gap-3 page-enter"
          >
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-chocolate-dark text-cream-gold font-label text-label-sm shrink-0">
                {newOrdersCount || 1}
              </span>
              <div className="flex flex-col">
                <span className="font-headline text-title-md uppercase">
                  {liveOrderAlert
                    ? `New Order #FLV-${liveOrderAlert.id} · Rs. ${liveOrderAlert.total.toLocaleString()}`
                    : `${newOrdersCount} New Order${newOrdersCount === 1 ? '' : 's'} Waiting`}
                </span>
                {liveOrderAlert && (
                  <span className="font-body text-label-sm opacity-90">
                    {liveOrderAlert.customerName} ({liveOrderAlert.phone}) · {liveOrderAlert.itemsSummary}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activeTab !== 'orders' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="px-4 py-1.5 rounded-full bg-chocolate-dark text-cream-gold font-label text-label-sm cursor-pointer hover:bg-surface hover:text-secondary"
                >
                  View Orders
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLiveOrderAlert(null);
                  setAlertDismissed(true);
                }}
                className="underline font-label text-label-sm cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Status Banner */}
        {banner && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 font-label text-label-lg flex items-center justify-between gap-2 ${
              banner.type === 'success'
                ? 'bg-success text-on-success'
                : 'bg-fire-red text-on-fire-red'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="underline text-label-sm cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {loadingData && products.length === 0 ? (
          <div className="bg-surface text-secondary rounded-xl p-gutter-xl text-center font-title text-title-lg">
            Loading store data...
          </div>
        ) : (
          <>
            {/* 0. LIVE ORDERS & NOTIFICATIONS */}
            {activeTab === 'orders' && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                      Customer Orders
                    </h1>
                    <p className="font-body text-body-md text-surface-container-high/80">
                      Orders placed at checkout appear here live with instant alerts.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        unlockOrderAudio();
                        const next = !soundEnabled;
                        setSoundEnabled(next);
                        if (next) void playOrderChime();
                      }}
                      className={`px-4 py-2 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                        soundEnabled
                          ? 'bg-success text-on-success'
                          : 'bg-surface-container text-secondary'
                      }`}
                    >
                      Sound Alerts: {soundEnabled ? 'ON' : 'OFF'}
                    </button>
                    {typeof window !== 'undefined' &&
                      'Notification' in window &&
                      window.Notification.permission === 'default' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const perm = await window.Notification.requestPermission();
                              if (perm === 'granted') {
                                showBanner('success', 'Browser desktop notifications enabled.');
                              }
                            } catch {
                              // ignore
                            }
                          }}
                          className="px-4 py-2 rounded-full bg-surface text-secondary font-label text-label-sm hover:bg-cream-gold cursor-pointer"
                        >
                          Enable Browser Alerts
                        </button>
                      )}
                  </div>
                </div>

                {/* Order Status Filter Pills & Search */}
                <div className="bg-surface text-on-surface rounded-xl p-gutter-md shadow-md flex flex-col gap-3">
                  {selectedCustomerIdFilter && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-cream-gold/30 border border-primary/40 px-3 py-2">
                      <span className="font-label text-label-sm text-secondary">
                        Filtered to customer:{' '}
                        <strong>
                          {customerNameById[selectedCustomerIdFilter] || selectedCustomerIdFilter}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedCustomerIdFilter('')}
                        className="font-label text-label-sm text-fire-red underline cursor-pointer"
                      >
                        Show All Orders
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {(['All', ...ORDER_STATUSES] as const).map((statusOption) => {
                      const count =
                        statusOption === 'All'
                          ? orders.length
                          : orders.filter((o) => o.status === statusOption).length;
                      const active = orderStatusFilter === statusOption;
                      return (
                        <button
                          key={statusOption}
                          type="button"
                          onClick={() => setOrderStatusFilter(statusOption)}
                          className={`px-3.5 py-1.5 rounded-full font-label text-label-sm cursor-pointer transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface-container text-secondary hover:bg-cream-gold'
                          }`}
                        >
                          {statusOption} ({count})
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="search"
                    value={orderSearchQuery}
                    onChange={(e) => setOrderSearchQuery(e.target.value)}
                    placeholder="Search orders by customer name, phone, email, order # or items..."
                    aria-label="Search orders"
                    className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  />
                </div>

                {/* Orders List */}
                {filteredOrders.length === 0 ? (
                  <div className="bg-surface text-on-surface rounded-xl p-gutter-xl text-center shadow-md">
                    <p className="font-body text-body-lg text-outline">
                      {orders.length === 0
                        ? 'No orders yet. New customer orders placed from Checkout will appear here immediately.'
                        : 'No orders match the current filter.'}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-gutter-md">
                    {filteredOrders.map((order) => {
                      const cleanWaDigits = order.phone.replace(/\D/g, '');
                      const normalizedWa = cleanWaDigits.startsWith('0')
                        ? `92${cleanWaDigits.slice(1)}`
                        : cleanWaDigits;
                      const waUrl = normalizedWa
                        ? `https://wa.me/${normalizedWa}?text=${encodeURIComponent(
                            `Assalam o Alaikum ${order.customerName}! Your Flavorist order #FLV-${order.id} (Rs. ${order.total.toLocaleString()}) status is: ${order.status}.`
                          )}`
                        : null;

                      return (
                        <article
                          key={order.id}
                          className={`bg-surface text-on-surface rounded-xl p-gutter-md shadow-md flex flex-col gap-3 ${
                            order.status === 'New' ? 'ring-2 ring-fire-red' : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-headline text-headline-md text-secondary uppercase">
                                #FLV-{order.id}
                              </span>
                              <span
                                className={`px-3 py-0.5 rounded-full font-label text-label-sm ${
                                  ORDER_STATUS_BADGE_CLASS[order.status]
                                }`}
                              >
                                {order.status}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-secondary font-label text-label-sm uppercase">
                                {order.mode === 'pickup' ? 'Pickup' : 'Delivery'}
                              </span>
                              <span className="font-body text-label-sm text-outline">
                                {order.createdAt}
                              </span>
                            </div>

                            <span className="font-title text-title-lg text-secondary tabular-nums">
                              Rs. {order.total.toLocaleString()}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-body-md">
                            <div className="flex flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-title text-title-md text-secondary">
                                  {order.customerName}
                                </p>
                                {order.customerId ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const linkedCustomer = customers.find(
                                        (c) => c.id === order.customerId
                                      );
                                      setCustomerSearchQuery(
                                        linkedCustomer?.phone ||
                                          linkedCustomer?.name ||
                                          order.customerId ||
                                          order.phone ||
                                          ''
                                      );
                                      setSelectedCustomerIdFilter('');
                                      setActiveTab('customers');
                                    }}
                                    className="px-2.5 py-0.5 rounded-full bg-cream-gold/60 text-secondary font-label text-label-sm hover:bg-primary hover:text-on-primary cursor-pointer"
                                  >
                                    Registered Customer →
                                  </button>
                                ) : (
                                  <span className="font-label text-label-sm text-outline">
                                    (Guest)
                                  </span>
                                )}
                              </div>
                              <a
                                href={`tel:${sanitizePhoneHref(order.phone)}`}
                                className="font-label text-label-lg text-primary hover:underline w-fit tabular-nums"
                              >
                                {order.phone}
                              </a>
                              {order.customerEmail && (
                                <span className="font-body text-label-sm text-outline">
                                  {order.customerEmail}
                                </span>
                              )}
                              <p className="font-body text-body-md text-outline">
                                {order.address} · {order.area}
                              </p>
                            </div>

                            <div className="flex flex-col gap-1 rounded-lg bg-surface-container/70 p-3">
                              <span className="font-label text-label-sm text-secondary uppercase">
                                Items · {order.paymentMethod}
                              </span>
                              <p className="font-body text-body-md text-secondary">
                                {order.itemsSummary}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {ORDER_STATUSES.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={updatingOrderId === order.id || order.status === st}
                                  onClick={() => handleUpdateOrderStatus(order, st)}
                                  className={`px-3 py-1.5 rounded-full font-label text-label-sm cursor-pointer transition-colors disabled:cursor-default ${
                                    order.status === st
                                      ? 'bg-secondary text-cream-gold'
                                      : 'bg-surface-container text-secondary hover:bg-cream-gold'
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-2">
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-4 py-1.5 rounded-full bg-success text-on-success font-label text-label-sm hover:opacity-90"
                                >
                                  WhatsApp
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeleteOrderTarget(order)}
                                className="px-4 py-1.5 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 0B. CUSTOMERS */}
            {activeTab === 'customers' && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                      Customers ({customers.length})
                    </h1>
                    <p className="font-body text-body-md text-surface-container-high/80">
                      Registered customers with saved delivery details and linked order counts.
                    </p>
                  </div>
                </div>

                <div className="bg-surface text-on-surface rounded-xl p-gutter-md shadow-md">
                  <input
                    type="search"
                    value={customerSearchQuery}
                    onChange={(e) => setCustomerSearchQuery(e.target.value)}
                    placeholder="Search customers by name, phone, email, or address..."
                    aria-label="Search customers"
                    className="w-full rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  />
                </div>

                {filteredCustomers.length === 0 ? (
                  <div className="bg-surface text-on-surface rounded-xl p-gutter-xl text-center shadow-md">
                    <p className="font-body text-body-lg text-outline">
                      {customers.length === 0
                        ? 'No registered customers yet. Customers who sign up on the website will appear here.'
                        : 'No customers match your search.'}
                    </p>
                  </div>
                ) : (
                  <div className="bg-surface text-on-surface rounded-xl divide-y divide-outline-subtle shadow-md">
                    {filteredCustomers.map((customer) => {
                      const linkedCount = customerOrderCountMap[customer.id] || 0;
                      const totalOrders = Math.max(linkedCount, customer.ordersCount);
                      const methodLabel =
                        customer.authMethod === 'google'
                          ? 'Google'
                          : customer.authMethod === 'phone'
                          ? 'Phone'
                          : 'Email';

                      return (
                        <div
                          key={customer.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-container/30 transition-colors"
                        >
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-title text-title-md text-secondary">
                                {customer.name}
                              </p>
                              <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-secondary font-label text-label-sm">
                                {methodLabel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-body-md">
                              {customer.phone ? (
                                <a
                                  href={`tel:${sanitizePhoneHref(customer.phone)}`}
                                  className="font-label text-label-lg text-primary hover:underline tabular-nums"
                                >
                                  {customer.phone}
                                </a>
                              ) : (
                                <span className="font-body text-label-sm text-outline">
                                  No phone saved
                                </span>
                              )}
                              {customer.email && (
                                <span className="font-body text-body-md text-secondary">
                                  {customer.email}
                                </span>
                              )}
                            </div>

                            <p className="font-body text-body-md text-outline">
                              {customer.address
                                ? `${customer.address} · ${customer.area}`
                                : 'No saved delivery address yet'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="px-3.5 py-1.5 rounded-full bg-cream-gold/50 text-secondary font-label text-label-sm tabular-nums">
                              {totalOrders} {totalOrders === 1 ? 'Order' : 'Orders'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCustomerIdFilter(customer.id);
                                setOrderStatusFilter('All');
                                setOrderSearchQuery('');
                                setActiveTab('orders');
                              }}
                              className="px-4 py-1.5 rounded-full bg-secondary text-on-secondary font-label text-label-sm hover:bg-primary hover:text-on-primary cursor-pointer"
                            >
                              View Orders
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {/* 1. PRODUCTS & PRICING */}
            {activeTab === 'products' && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                    Products &amp; Pricing
                  </h1>
                  <button
                    type="button"
                    onClick={openAddProductModal}
                    className="btn-proto bg-primary text-on-primary font-label text-label-lg px-6 py-3 rounded-full cursor-pointer shadow-md hover:bg-flame-yellow"
                  >
                    + Add Product
                  </button>
                </div>

                {/* Search & Category Filter */}
                <div className="bg-surface text-on-surface rounded-xl p-gutter-md shadow-md grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search products by name..."
                    aria-label="Search products"
                    className="sm:col-span-7 rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  />
                  <select
                    value={filterCat}
                    onChange={(e) => setFilterCat(e.target.value)}
                    aria-label="Filter by category"
                    className="sm:col-span-5 rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  >
                    <option value="all">All Categories ({regularProducts.length})</option>
                    {categories
                      .filter((c) => c.id !== 'deals')
                      .map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                  </select>
                </div>

                {/* Bulk Price Adjustment Tool */}
                <div className="bg-surface text-on-surface rounded-xl p-gutter-md shadow-md flex flex-col gap-3">
                  <h2 className="font-title text-title-md text-secondary">
                    Category Price Tool (Increase / Decrease All Prices)
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <select
                      value={bulkCat}
                      onChange={(e) => setBulkCat(e.target.value)}
                      aria-label="Category for bulk price change"
                      className="sm:col-span-4 rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={bulkDirection}
                      onChange={(e) =>
                        setBulkDirection(e.target.value as 'increase' | 'decrease')
                      }
                      aria-label="Increase or decrease"
                      className="sm:col-span-3 rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                    >
                      <option value="increase">Increase (+)</option>
                      <option value="decrease">Decrease (-)</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={bulkAmount}
                      onChange={(e) => setBulkAmount(e.target.value)}
                      placeholder="Amount"
                      aria-label="Amount"
                      className="sm:col-span-2 rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                    />
                    <select
                      value={bulkMode}
                      onChange={(e) => setBulkMode(e.target.value as 'percent' | 'fixed')}
                      aria-label="Percent or Rupees"
                      className="sm:col-span-1 rounded-lg border border-outline-subtle bg-surface-container/40 px-2 py-2.5 text-on-surface"
                    >
                      <option value="percent">%</option>
                      <option value="fixed">Rs.</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setBulkConfirmOpen(true)}
                      className="sm:col-span-2 bg-secondary text-on-secondary font-label text-label-sm py-2.5 px-4 rounded-full hover:bg-primary hover:text-on-primary cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {/* Product List with Quick Price Edit */}
                <div className="bg-surface text-on-surface rounded-xl divide-y divide-outline-subtle shadow-md">
                  {filteredProducts.length === 0 ? (
                    <p className="p-6 text-center font-body text-body-md text-outline">
                      No matching products found.
                    </p>
                  ) : (
                    filteredProducts.map((item) => {
                      const qPrices = quickPrices[item.id] || item.prices;
                      const isSized = item.prices.base === undefined;
                      const priceChanged =
                        JSON.stringify(qPrices) !== JSON.stringify(item.prices);

                      return (
                        <div
                          key={item.id}
                          className="p-4 flex flex-col gap-3 hover:bg-surface-container/30 transition-colors"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-16 h-16 rounded-lg overflow-hidden bg-surface-container shrink-0">
                                <FoodImage
                                  src={item.img}
                                  alt={item.name}
                                  width={64}
                                  height={64}
                                  loading="lazy"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-title text-title-md text-secondary truncate">
                                  {item.name}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                  <span className="font-body text-body-md text-outline">
                                    {categoryNameMap[item.cat] || item.cat}
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                                      STATUS_BADGE_CLASS[item.status]
                                    }`}
                                  >
                                    {STATUS_LABELS[item.status]}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditProductModal(item)}
                                className="px-4 py-2 rounded-full bg-surface-container text-secondary font-label text-label-sm hover:bg-cream-gold cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="px-4 py-2 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm hover:opacity-90 cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>

                          {/* Direct Quick-Edit Price Row */}
                          <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-19">
                            <span className="font-label text-label-sm text-outline">
                              Quick Price:
                            </span>
                            {isSized ? (
                              <>
                                {item.prices.S !== undefined && (
                                  <label className="inline-flex items-center gap-1 font-label text-label-sm text-secondary">
                                    <span>S</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={qPrices.S ?? ''}
                                      onChange={(e) =>
                                        setQuickPrices((prev) => ({
                                          ...prev,
                                          [item.id]: {
                                            ...qPrices,
                                            S: Number(e.target.value) || 0,
                                          },
                                        }))
                                      }
                                      className="w-20 rounded-lg border border-outline-subtle px-2 py-1 text-on-surface bg-surface"
                                    />
                                  </label>
                                )}
                                {item.prices.M !== undefined && (
                                  <label className="inline-flex items-center gap-1 font-label text-label-sm text-secondary">
                                    <span>M</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={qPrices.M ?? ''}
                                      onChange={(e) =>
                                        setQuickPrices((prev) => ({
                                          ...prev,
                                          [item.id]: {
                                            ...qPrices,
                                            M: Number(e.target.value) || 0,
                                          },
                                        }))
                                      }
                                      className="w-20 rounded-lg border border-outline-subtle px-2 py-1 text-on-surface bg-surface"
                                    />
                                  </label>
                                )}
                                {item.prices.L !== undefined && (
                                  <label className="inline-flex items-center gap-1 font-label text-label-sm text-secondary">
                                    <span>L</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={qPrices.L ?? ''}
                                      onChange={(e) =>
                                        setQuickPrices((prev) => ({
                                          ...prev,
                                          [item.id]: {
                                            ...qPrices,
                                            L: Number(e.target.value) || 0,
                                          },
                                        }))
                                      }
                                      className="w-20 rounded-lg border border-outline-subtle px-2 py-1 text-on-surface bg-surface"
                                    />
                                  </label>
                                )}
                              </>
                            ) : (
                              <label className="inline-flex items-center gap-1 font-label text-label-sm text-secondary">
                                <span>Rs.</span>
                                <input
                                  type="number"
                                  min="1"
                                  value={qPrices.base ?? ''}
                                  onChange={(e) =>
                                    setQuickPrices((prev) => ({
                                      ...prev,
                                      [item.id]: { base: Number(e.target.value) || 0 },
                                    }))
                                  }
                                  className="w-24 rounded-lg border border-outline-subtle px-2 py-1 text-on-surface bg-surface"
                                />
                              </label>
                            )}
                            {priceChanged && (
                              <button
                                type="button"
                                disabled={savingQuickId === item.id}
                                onClick={() => handleQuickPriceSave(item)}
                                className="px-3.5 py-1 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer hover:bg-flame-yellow"
                              >
                                {savingQuickId === item.id ? 'Saving...' : 'Save Price'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* 2. CATEGORIES */}
            {activeTab === 'categories' && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                  Categories
                </h1>

                <form
                  onSubmit={handleAddCategory}
                  className="bg-surface text-on-surface rounded-xl p-gutter-md shadow-md flex flex-col sm:flex-row gap-3"
                >
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="New category name (e.g., Wraps)"
                    className="flex-1 rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  />
                  <button
                    type="submit"
                    className="btn-proto bg-primary text-on-primary font-label text-label-lg px-6 py-2.5 rounded-full cursor-pointer hover:bg-flame-yellow"
                  >
                    + Add Category
                  </button>
                </form>

                <div className="bg-surface text-on-surface rounded-xl divide-y divide-outline-subtle shadow-md">
                  {categories.map((cat, idx) => {
                    const count = products.filter((p) => p.cat === cat.id).length;
                    const isRenaming = renamingId === cat.id;
                    return (
                      <div
                        key={cat.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex-1 min-w-0">
                          {isRenaming ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                className="rounded-lg border border-outline-subtle px-3 py-1.5 text-on-surface"
                              />
                              <button
                                type="button"
                                onClick={() => handleRenameCategory(cat.id)}
                                className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingId(null)}
                                className="px-3 py-1.5 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <p className="font-title text-title-md text-secondary">{cat.name}</p>
                              <p className="font-body text-body-md text-outline">
                                {count} {count === 1 ? 'item' : 'items'}
                              </p>
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveCategory(idx, -1)}
                            className="px-3 py-1.5 rounded-full bg-surface-container text-secondary font-label text-label-sm disabled:opacity-40 cursor-pointer"
                          >
                            ↑ Up
                          </button>
                          <button
                            type="button"
                            disabled={idx === categories.length - 1}
                            onClick={() => handleMoveCategory(idx, 1)}
                            className="px-3 py-1.5 rounded-full bg-surface-container text-secondary font-label text-label-sm disabled:opacity-40 cursor-pointer"
                          >
                            ↓ Down
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(cat.id);
                              setRenameValue(cat.name);
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-surface-container text-secondary font-label text-label-sm hover:bg-cream-gold cursor-pointer"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteCategory(cat)}
                            className="px-3.5 py-1.5 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. DEALS */}
            {activeTab === 'deals' && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                    Deals
                  </h1>
                  <button
                    type="button"
                    onClick={openAddDealModal}
                    className="btn-proto bg-primary text-on-primary font-label text-label-lg px-6 py-3 rounded-full cursor-pointer shadow-md hover:bg-flame-yellow"
                  >
                    + Add Deal
                  </button>
                </div>

                <div className="flex flex-col gap-gutter-md">
                  {dealItems.length === 0 ? (
                    <div className="bg-surface text-outline rounded-xl p-6 text-center font-body text-body-md">
                      No deals added yet.
                    </div>
                  ) : (
                    dealItems.map((deal) => (
                      <div
                        key={deal.id}
                        className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-lg shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-20 h-16 rounded-lg overflow-hidden bg-surface-container shrink-0">
                            <FoodImage
                              src={deal.img}
                              alt={deal.name}
                              width={80}
                              height={64}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <p className="font-title text-title-lg text-secondary">{deal.name}</p>
                            <p className="font-body text-body-md text-outline">
                              {(deal.included || []).join(' + ') || deal.desc} ·{' '}
                              {getAdminPriceSummary(deal)}
                            </p>
                            {(deal.startDate || deal.endDate) && (
                              <p className="font-label text-label-sm text-outline mt-0.5">
                                Dates: {deal.startDate || 'Any'} → {deal.endDate || 'No end'}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleDealSwitch(deal)}
                            className={`px-4 py-2 rounded-full font-label text-label-sm cursor-pointer ${
                              deal.status === 'available'
                                ? 'bg-success text-on-success'
                                : 'bg-surface-container text-secondary'
                            }`}
                          >
                            {deal.status === 'available' ? 'ON' : 'OFF'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditDealModal(deal)}
                            className="px-4 py-2 rounded-full bg-surface-container text-secondary font-label text-label-sm hover:bg-cream-gold cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(deal)}
                            className="px-4 py-2 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 4. BASIC SETTINGS */}
            {activeTab === 'settings' && settingsForm && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                  Basic Settings
                </h1>

                <form
                  onSubmit={handleSaveSettings}
                  className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md flex flex-col gap-gutter-md"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-secondary uppercase">
                        Order Phone 1
                      </span>
                      <input
                        type="text"
                        value={settingsForm.phone1}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, phone1: e.target.value })
                        }
                        required
                        className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-secondary uppercase">
                        Order Phone 2
                      </span>
                      <input
                        type="text"
                        value={settingsForm.phone2}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, phone2: e.target.value })
                        }
                        className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-secondary uppercase">
                        WhatsApp Number
                      </span>
                      <input
                        type="text"
                        value={settingsForm.whatsapp}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, whatsapp: e.target.value })
                        }
                        required
                        className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-secondary uppercase">
                        Shop Address
                      </span>
                      <input
                        type="text"
                        value={settingsForm.address}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, address: e.target.value })
                        }
                        required
                        className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-secondary uppercase">
                        Opening Hours
                      </span>
                      <input
                        type="text"
                        value={settingsForm.openingHours}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, openingHours: e.target.value })
                        }
                        required
                        className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md border-t border-outline-subtle pt-4">
                    <div className="flex flex-col gap-2">
                      <span className="font-label text-label-sm text-secondary uppercase">
                        Store Logo (JPG, PNG, WebP · Max 5 MB)
                      </span>
                      <img
                        src={settingsForm.logoUrl}
                        width={80}
                        height={80}
                        loading="lazy"
                        alt="Logo preview"
                        className="w-20 h-20 rounded-xl object-contain bg-chocolate-dark p-2"
                      />
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        onChange={(e) =>
                          handleImageFileSelect(
                            e.target.files?.[0],
                            (url) =>
                              setSettingsForm((prev) => (prev ? { ...prev, logoUrl: url } : prev)),
                            setLogoPendingDataUrl
                          )
                        }
                        className="font-body text-body-md text-outline"
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <span className="font-label text-label-sm text-secondary uppercase">
                        Hero Banner Image (JPG, PNG, WebP · Max 5 MB)
                      </span>
                      <img
                        src={settingsForm.heroBannerUrl}
                        width={160}
                        height={96}
                        loading="lazy"
                        alt="Hero banner preview"
                        className="w-40 h-24 rounded-xl object-cover bg-surface-container"
                      />
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        onChange={(e) =>
                          handleImageFileSelect(
                            e.target.files?.[0],
                            (url) =>
                              setSettingsForm((prev) =>
                                prev ? { ...prev, heroBannerUrl: url } : prev
                              ),
                            setHeroPendingDataUrl
                          )
                        }
                        className="font-body text-body-md text-outline"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-surface-container p-4">
                    <div>
                      <p className="font-title text-title-md text-secondary">Free Home Delivery</p>
                      <p className="font-body text-body-md text-outline">
                        Show Free Home Delivery badge and FREE delivery across the site.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm({
                          ...settingsForm,
                          freeDelivery: !settingsForm.freeDelivery,
                        })
                      }
                      className={`px-5 py-2.5 rounded-full font-label text-label-lg cursor-pointer ${
                        settingsForm.freeDelivery
                          ? 'bg-success text-on-success'
                          : 'bg-surface text-secondary border border-outline-subtle'
                      }`}
                    >
                      {settingsForm.freeDelivery ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="btn-proto bg-primary text-on-primary font-label text-label-lg py-3.5 px-8 rounded-full shadow-md hover:bg-flame-yellow cursor-pointer w-full sm:w-fit"
                  >
                    {savingSettings ? 'Saving Settings...' : 'Save Settings'}
                  </button>
                </form>
              </div>
            )}

            {/* 5. PASSWORD & ACCOUNT */}
            {activeTab === 'security' && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                  Account &amp; Password
                </h1>

                <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md max-w-lg flex flex-col gap-gutter-md">
                  <div className="rounded-lg bg-surface-container p-3 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-outline uppercase">
                      Signed In Admin
                    </span>
                    <span className="font-title text-title-md text-secondary break-all">
                      {adminEmail}
                    </span>
                  </div>

                  {hasPasswordProvider ? (
                    <form onSubmit={handleChangePassword} className="flex flex-col gap-gutter-md">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-secondary uppercase">
                          Current Password
                        </span>
                        <input
                          type="password"
                          value={currentPwd}
                          onChange={(e) => setCurrentPwd(e.target.value)}
                          required
                          className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-secondary uppercase">
                          New Password (min 8 characters)
                        </span>
                        <input
                          type="password"
                          value={newPwd}
                          onChange={(e) => setNewPwd(e.target.value)}
                          required
                          className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-secondary uppercase">
                          Confirm New Password
                        </span>
                        <input
                          type="password"
                          value={confirmNewPwd}
                          onChange={(e) => setConfirmNewPwd(e.target.value)}
                          required
                          className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={savingPwd}
                        className="btn-proto bg-primary text-on-primary font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-flame-yellow"
                      >
                        {savingPwd ? 'Updating...' : 'Update Password'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleLinkPassword} className="flex flex-col gap-gutter-md">
                      <p className="font-body text-body-md text-outline">
                        You are signed in with Google ({adminEmail}). Want to also sign in with a
                        password? Set a password below (requires Email/Password enabled in Firebase
                        Console):
                      </p>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-secondary uppercase">
                          New Password (min 8 characters)
                        </span>
                        <input
                          type="password"
                          value={newPwd}
                          onChange={(e) => setNewPwd(e.target.value)}
                          placeholder="Enter new password"
                          required
                          className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-secondary uppercase">
                          Confirm Password
                        </span>
                        <input
                          type="password"
                          value={confirmNewPwd}
                          onChange={(e) => setConfirmNewPwd(e.target.value)}
                          placeholder="Confirm password"
                          required
                          className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2.5 text-on-surface"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={savingPwd}
                        className="btn-proto bg-primary text-on-primary font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-flame-yellow"
                      >
                        {savingPwd ? 'Saving Password...' : 'Set Password for Email Login'}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/80 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prod-modal-title"
        >
          <form
            onSubmit={handleSaveProduct}
            className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-lg max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-lg flex flex-col gap-gutter-sm my-auto"
          >
            <h2 id="prod-modal-title" className="font-headline text-headline-md text-secondary uppercase">
              {editingProductId ? 'Edit Product' : 'Add Product'}
            </h2>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-secondary uppercase">Name</span>
              <input
                type="text"
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                required
                className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-secondary uppercase">Category</span>
                <select
                  value={prodCat}
                  onChange={(e) => setProdCat(e.target.value)}
                  className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
                >
                  {categories
                    .filter((c) => c.id !== 'deals')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-secondary uppercase">Status</span>
                <select
                  value={prodStatus}
                  onChange={(e) => setProdStatus(e.target.value as ProductStatus)}
                  className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
                >
                  <option value="available">Available</option>
                  <option value="out_of_stock">Out of Stock</option>
                  <option value="hidden">Hidden</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-secondary uppercase">
                Short Description
              </span>
              <textarea
                rows={2}
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
              />
            </label>

            <label className="flex items-center gap-2 font-label text-label-sm text-secondary cursor-pointer py-1">
              <input
                type="checkbox"
                checked={prodHasSizes}
                onChange={(e) => setProdHasSizes(e.target.checked)}
                className="accent-primary w-4 h-4"
              />
              <span>This product has sizes (Small / Medium / Large)</span>
            </label>

            {prodHasSizes ? (
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-outline">Small Rs.</span>
                  <input
                    type="number"
                    min="0"
                    value={prodS}
                    onChange={(e) => setProdS(e.target.value)}
                    placeholder="Optional"
                    className="rounded-lg border border-outline-subtle px-2 py-2 text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-outline">Medium Rs.</span>
                  <input
                    type="number"
                    min="0"
                    value={prodM}
                    onChange={(e) => setProdM(e.target.value)}
                    placeholder="Optional"
                    className="rounded-lg border border-outline-subtle px-2 py-2 text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-outline">Large Rs.</span>
                  <input
                    type="number"
                    min="0"
                    value={prodL}
                    onChange={(e) => setProdL(e.target.value)}
                    placeholder="Optional"
                    className="rounded-lg border border-outline-subtle px-2 py-2 text-on-surface"
                  />
                </label>
              </div>
            ) : (
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-secondary uppercase">Price (Rs.)</span>
                <input
                  type="number"
                  min="1"
                  value={prodBase}
                  onChange={(e) => setProdBase(e.target.value)}
                  required
                  className="rounded-lg border border-outline-subtle px-3 py-2 text-on-surface"
                />
              </label>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <span className="font-label text-label-sm text-secondary uppercase">
                Main Image (JPG, PNG, WebP · Max 5 MB)
              </span>
              <img
                src={
                  prodImgPreview && !isPlaceholderImage(prodImgPreview)
                    ? prodImgPreview
                    : getMappedFoodImage(editingProductId || undefined, prodName || prodCat)
                }
                width={144}
                height={112}
                loading="lazy"
                alt={prodName || 'Product preview'}
                className="w-36 h-28 rounded-lg object-cover bg-surface-container"
              />
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(e) =>
                  handleImageFileSelect(
                    e.target.files?.[0],
                    setProdImgPreview,
                    setProdPendingDataUrl
                  )
                }
                className="font-body text-body-md text-outline"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="px-5 py-2.5 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-label text-label-lg cursor-pointer hover:bg-flame-yellow"
              >
                {savingProduct ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Deal Modal */}
      {dealModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/80 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deal-modal-title"
        >
          <form
            onSubmit={handleSaveDeal}
            className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-lg max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-lg flex flex-col gap-gutter-sm my-auto"
          >
            <h2 id="deal-modal-title" className="font-headline text-headline-md text-secondary uppercase">
              {editingDealId ? 'Edit Deal' : 'Add Deal'}
            </h2>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-secondary uppercase">Deal Name</span>
              <input
                type="text"
                value={dealName}
                onChange={(e) => setDealName(e.target.value)}
                required
                className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-secondary uppercase">
                Items Included (comma separated)
              </span>
              <input
                type="text"
                value={dealIncludedText}
                onChange={(e) => setDealIncludedText(e.target.value)}
                placeholder="Zinger Burger, Fries, Next Coke"
                className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-secondary uppercase">
                  Deal Price (Rs.)
                </span>
                <input
                  type="number"
                  min="1"
                  value={dealPrice}
                  onChange={(e) => setDealPrice(e.target.value)}
                  required
                  className="rounded-lg border border-outline-subtle px-3 py-2 text-on-surface"
                />
              </label>

              <button
                type="button"
                onClick={() => setDealActive(!dealActive)}
                className={`py-2.5 px-4 rounded-full font-label text-label-sm cursor-pointer ${
                  dealActive
                    ? 'bg-success text-on-success'
                    : 'bg-surface-container text-secondary'
                }`}
              >
                Deal Status: {dealActive ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-outline">
                  Start Date (Optional)
                </span>
                <input
                  type="date"
                  value={dealStartDate}
                  onChange={(e) => setDealStartDate(e.target.value)}
                  className="rounded-lg border border-outline-subtle px-2 py-2 text-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-outline">End Date (Optional)</span>
                <input
                  type="date"
                  value={dealEndDate}
                  onChange={(e) => setDealEndDate(e.target.value)}
                  className="rounded-lg border border-outline-subtle px-2 py-2 text-on-surface"
                />
              </label>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <span className="font-label text-label-sm text-secondary uppercase">
                Deal Image (JPG, PNG, WebP · Max 5 MB)
              </span>
              <img
                src={
                  dealImgPreview && !isPlaceholderImage(dealImgPreview)
                    ? dealImgPreview
                    : DEFAULT_FOOD_IMAGE
                }
                width={144}
                height={112}
                loading="lazy"
                alt={dealName || 'Deal preview'}
                className="w-36 h-28 rounded-lg object-cover bg-surface-container"
              />
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(e) =>
                  handleImageFileSelect(
                    e.target.files?.[0],
                    setDealImgPreview,
                    setDealPendingDataUrl
                  )
                }
                className="font-body text-body-md text-outline"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                onClick={() => setDealModalOpen(false)}
                className="px-5 py-2.5 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDeal}
                className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-label text-label-lg cursor-pointer hover:bg-flame-yellow"
              >
                {savingDeal ? 'Saving...' : 'Save Deal'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Product/Deal Confirmation Popup */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
        >
          <div className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-lg max-w-sm w-full shadow-lg flex flex-col gap-gutter-md">
            <h2 id="delete-confirm-title" className="font-headline text-headline-md text-secondary uppercase">
              Confirm Delete
            </h2>
            <p className="font-body text-body-md text-secondary">
              Are you sure you want to delete {deleteTarget.name}? It will be removed from the whole
              website.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-5 py-2 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Price Confirmation Popup */}
      {bulkConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-lg max-w-sm w-full shadow-lg flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-secondary uppercase">
              Confirm Price Update
            </h2>
            <p className="font-body text-body-md text-secondary">
              Are you sure you want to {bulkDirection} all prices in{' '}
              <strong>{categoryNameMap[bulkCat] || bulkCat}</strong> by{' '}
              <strong>
                {bulkMode === 'percent' ? `${bulkAmount}%` : `Rs. ${bulkAmount}`}
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkConfirmOpen(false)}
                className="px-4 py-2 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyBulkPricing}
                className="px-5 py-2 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Category Has Products Move/Delete Popup */}
      {deleteCatModal && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-lg max-w-md w-full shadow-lg flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-secondary uppercase">
              Category Has Products
            </h2>
            <p className="font-body text-body-md text-secondary">
              <strong>{deleteCatModal.category.name}</strong> has {deleteCatModal.productCount}{' '}
              product(s). What would you like to do with them?
            </p>

            {categories.filter((c) => c.id !== deleteCatModal.category.id).length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg bg-surface-container p-3">
                <span className="font-label text-label-sm text-secondary uppercase">
                  Option 1: Move products to another category
                </span>
                <select
                  value={deleteCatModal.moveTargetId}
                  onChange={(e) =>
                    setDeleteCatModal({ ...deleteCatModal, moveTargetId: e.target.value })
                  }
                  className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                >
                  {categories
                    .filter((c) => c.id !== deleteCatModal.category.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteCategory('move')}
                  className="bg-primary text-on-primary font-label text-label-sm py-2.5 rounded-full cursor-pointer"
                >
                  Move Products &amp; Delete Category
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleConfirmDeleteCategory('delete')}
              className="bg-fire-red text-on-fire-red font-label text-label-sm py-2.5 rounded-full cursor-pointer"
            >
              Delete Category &amp; All Its Products
            </button>

            <button
              type="button"
              onClick={() => setDeleteCatModal(null)}
              className="px-4 py-2 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Delete Order Confirmation Popup */}
      {deleteOrderTarget && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-order-confirm-title"
        >
          <div className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-lg max-w-sm w-full shadow-lg flex flex-col gap-gutter-md">
            <h2
              id="delete-order-confirm-title"
              className="font-headline text-headline-md text-secondary uppercase"
            >
              Delete Order
            </h2>
            <p className="font-body text-body-md text-secondary">
              Are you sure you want to delete order <strong>#FLV-{deleteOrderTarget.id}</strong> (
              {deleteOrderTarget.customerName})?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteOrderTarget(null)}
                className="px-4 py-2 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteOrder}
                className="px-5 py-2 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
