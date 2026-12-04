import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdminTab,
  CatalogItem,
  CategoryRecord,
  ProductPrices,
  ProductStatus,
  SiteSettings,
} from '../types';
import { getAdminPriceSummary } from '../store/catalog';
import { processImageToWebpDataUrl, uploadProcessedImage } from '../utils/imageUpload';

interface AdminPortalProps {
  onRefreshStore: () => Promise<void>;
  onExitToStorefront: () => void;
  onToast: (msg: string) => void;
}

const ADMIN_TABS: { id: AdminTab; label: string }[] = [
  { id: 'products', label: 'Products' },
  { id: 'categories', label: 'Categories' },
  { id: 'deals', label: 'Deals' },
  { id: 'settings', label: 'Basic Settings' },
  { id: 'security', label: 'Password' },
];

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
  const [token, setToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [envManaged, setEnvManaged] = useState(false);
  const [authInitialized, setAuthInitialized] = useState<boolean | null>(null);

  // Auth form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmSetupPassword, setConfirmSetupPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [forgotHintOpen, setForgotHintOpen] = useState(false);

  // Admin workspace data
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [products, setProducts] = useState<CatalogItem[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

  // Check if first-run admin setup is needed
  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data: { initialized?: boolean; envManaged?: boolean }) => {
        if (!active) return;
        setAuthInitialized(Boolean(data.initialized));
        setEnvManaged(Boolean(data.envManaged));
      })
      .catch(() => {
        if (!active) return;
        setAuthInitialized(true);
        setAuthError('Server is unavailable. Start the app server to use the Admin Panel.');
      });
    return () => {
      active = false;
    };
  }, []);

  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setToken(null);
        setAuthError((data as { error?: string }).error || 'Session expired. Please log in again.');
        throw new Error('Session expired. Please log in again.');
      }
      if (!res.ok) {
        const msg = (data as { error?: string }).error || 'Action failed.';
        throw new Error(msg);
      }
      return data;
    },
    [token]
  );

  const loadAdminData = useCallback(async () => {
    if (!token) return;
    setLoadingData(true);
    try {
      const data = (await authFetch('/api/admin/data')) as {
        categories: CategoryRecord[];
        products: CatalogItem[];
        settings: SiteSettings;
      };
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
  }, [authFetch, showBanner, token]);

  useEffect(() => {
    if (token) {
      loadAdminData();
    }
  }, [token, loadAdminData]);

  const handleLoginOrSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const trimmedEmail = loginEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAuthError('Please enter a valid email address.');
      return;
    }

    if (authInitialized === false) {
      if (loginPassword.length < 8) {
        setAuthError('Password must be at least 8 characters long.');
        return;
      }
      if (loginPassword !== confirmSetupPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    } else if (!loginPassword) {
      setAuthError('Please enter your password.');
      return;
    }

    setAuthBusy(true);
    try {
      const endpoint = authInitialized === false ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password: loginPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        email?: string;
        envManaged?: boolean;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setToken(data.token);
      setAdminEmail(data.email || trimmedEmail);
      setEnvManaged(Boolean(data.envManaged));
      setAuthInitialized(true);
      setLoginPassword('');
      setConfirmSetupPassword('');
      setActiveTab('products');
      setBanner(null);
    } catch {
      setAuthError('Network error. Could not reach the server.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (token) {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // ignore network error on logout
    }
    setToken(null);
    setAdminEmail('');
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

  // Quick-Edit Price Save
  const handleQuickPriceSave = async (item: CatalogItem) => {
    const edited = quickPrices[item.id];
    if (!edited) return;
    setSavingQuickId(item.id);
    try {
      await authFetch(`/api/admin/products/${item.id}/price`, {
        method: 'PATCH',
        body: JSON.stringify({ prices: edited }),
      });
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
      const data = (await authFetch('/api/admin/pricing/bulk', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: bulkCat,
          mode: bulkMode,
          direction: bulkDirection,
          amount: num,
        }),
      })) as { updatedCount: number };
      await loadAdminData();
      await onRefreshStore();
      showBanner(
        'success',
        `Updated prices on ${data.updatedCount} items in ${categoryNameMap[bulkCat] || bulkCat}.`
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
    setProdImgPreview(products[0]?.img || './assets/opt/brand_logo.webp');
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
      if (prodPendingDataUrl && token) {
        imgUrl = await uploadProcessedImage(prodPendingDataUrl, token);
      }

      const payload = {
        name: prodName.trim(),
        cat: prodCat,
        desc: prodDesc.trim(),
        img: imgUrl,
        prices,
        status: prodStatus,
      };

      if (editingProductId) {
        await authFetch(`/api/admin/products/${editingProductId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showBanner('success', `Saved changes to ${payload.name}.`);
      } else {
        await authFetch('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showBanner('success', `Added ${payload.name} to the menu.`);
      }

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
      const endpoint = target.isDeal
        ? `/api/admin/deals/${target.id}`
        : `/api/admin/products/${target.id}`;
      await authFetch(endpoint, { method: 'DELETE' });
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
      await authFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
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
      await authFetch(`/api/admin/categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: renameValue.trim() }),
      });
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
      await authFetch('/api/admin/categories/reorder', {
        method: 'PUT',
        body: JSON.stringify({ orderedIds: reordered.map((c) => c.id) }),
      });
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
      await authFetch(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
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
      await authFetch(`/api/admin/categories/${deleteCatModal.category.id}`, {
        method: 'DELETE',
        body: JSON.stringify({
          action,
          targetCategoryId: action === 'move' ? deleteCatModal.moveTargetId : undefined,
        }),
      });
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
    setDealImgPreview(dealItems[0]?.img || products[0]?.img || './assets/opt/brand_logo.webp');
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
      if (dealPendingDataUrl && token) {
        imgUrl = await uploadProcessedImage(dealPendingDataUrl, token);
      }

      const payload = {
        name: dealName.trim(),
        included,
        price: Math.round(priceNum),
        img: imgUrl,
        active: dealActive,
        startDate: dealStartDate || null,
        endDate: dealEndDate || null,
      };

      if (editingDealId) {
        await authFetch(`/api/admin/deals/${editingDealId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showBanner('success', `Updated deal "${payload.name}".`);
      } else {
        await authFetch('/api/admin/deals', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showBanner('success', `Created deal "${payload.name}".`);
      }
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
      await authFetch(`/api/admin/deals/${deal.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: deal.name,
          included: deal.included || [],
          price: deal.prices.base ?? 550,
          img: deal.img,
          active: nextActive,
          startDate: deal.startDate || null,
          endDate: deal.endDate || null,
        }),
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
      if (logoPendingDataUrl && token) {
        logoUrl = await uploadProcessedImage(logoPendingDataUrl, token);
      }
      if (heroPendingDataUrl && token) {
        heroBannerUrl = await uploadProcessedImage(heroPendingDataUrl, token);
      }

      const data = (await authFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settingsForm,
          logoUrl,
          heroBannerUrl,
        }),
      })) as { settings: SiteSettings };

      setSettings(data.settings);
      setSettingsForm(data.settings);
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

  // Password Change
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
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
      const data = (await authFetch('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currentPwd, newPassword: newPwd }),
      })) as { token?: string };
      if (data.token) setToken(data.token);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmNewPwd('');
      showBanner('success', 'Password changed successfully.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setSavingPwd(false);
    }
  };

  // Unauthenticated Screen: Login or First-Run Setup
  if (!token) {
    const isSetupMode = authInitialized === false;
    return (
      <section className="flex-1 flex items-center justify-center py-section px-page-margin lg:px-gutter-xl bg-secondary">
        <form
          onSubmit={handleLoginOrSetup}
          className="max-w-md w-full bg-surface text-on-surface rounded-xl p-gutter-lg lg:p-gutter-xl shadow-lg flex flex-col gap-gutter-md page-enter"
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <img
              src={settings?.logoUrl || './assets/opt/brand_logo.webp'}
              width={56}
              height={56}
              alt="Flavorist Logo"
              className="w-14 h-14 object-contain"
            />
            <h1 className="font-headline text-headline-lg text-secondary uppercase">
              {isSetupMode ? 'Create Admin Account' : 'Flavorist Admin Login'}
            </h1>
            {isSetupMode && (
              <p className="font-body text-body-md text-outline">
                Set up your owner email and password to protect the Admin Panel.
              </p>
            )}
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
              placeholder="owner@flavorist.pk"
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
              placeholder={isSetupMode ? 'Minimum 8 characters' : 'Enter password'}
              autoComplete={isSetupMode ? 'new-password' : 'current-password'}
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-3 text-on-surface focus:outline-2 focus:outline-primary"
            />
          </label>

          {isSetupMode && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-secondary uppercase">
                Confirm Password
              </span>
              <input
                type="password"
                value={confirmSetupPassword}
                onChange={(e) => {
                  setConfirmSetupPassword(e.target.value);
                  if (authError) setAuthError('');
                }}
                placeholder="Re-enter password"
                autoComplete="new-password"
                required
                className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-3 text-on-surface focus:outline-2 focus:outline-primary"
              />
            </label>
          )}

          {authError && (
            <p
              role="alert"
              className="rounded-lg bg-error/10 border border-error px-3 py-2 font-label text-label-sm text-error text-center"
            >
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy || authInitialized === null}
            className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3.5 rounded-full cursor-pointer hover:bg-flame-yellow disabled:opacity-60"
          >
            {authBusy
              ? 'Please wait...'
              : isSetupMode
              ? 'Create Admin Account'
              : 'Login'}
          </button>

          {!isSetupMode && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setForgotHintOpen((v) => !v)}
                className="font-label text-label-sm text-outline hover:text-primary underline cursor-pointer"
              >
                Forgot password?
              </button>
              {forgotHintOpen && (
                <p className="mt-2 rounded-lg bg-surface-container p-3 font-body text-label-sm text-secondary text-left">
                  {envManaged
                    ? 'Your admin login is managed by ADMIN_EMAIL and ADMIN_PASSWORD in server environment secrets. Update those values there to reset.'
                    : 'To reset a forgotten admin password on the server, clear the admin_users table (or delete data/flavorist.db) and reload /admin to set a new password.'}
                </p>
              )}
            </div>
          )}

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
                src={settings?.logoUrl || './assets/opt/brand_logo.webp'}
                width={44}
                height={44}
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
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setBanner(null);
                  }}
                  className={`text-left px-4 py-2.5 lg:py-3 rounded-full font-label text-label-sm lg:text-label-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'text-on-chocolate-dark hover:bg-secondary'
                  }`}
                >
                  {tab.label}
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
                              <img
                                src={item.img}
                                alt={item.name}
                                className="w-16 h-16 rounded-lg object-cover bg-surface-container shrink-0"
                              />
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
                          <img
                            src={deal.img}
                            alt={deal.name}
                            className="w-20 h-16 rounded-lg object-cover bg-surface-container shrink-0"
                          />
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

            {/* 5. PASSWORD */}
            {activeTab === 'security' && (
              <div className="page-enter flex flex-col gap-gutter-lg">
                <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-cream-gold uppercase">
                  Change Password
                </h1>

                <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md max-w-lg">
                  {envManaged ? (
                    <p className="font-body text-body-md text-outline">
                      Admin credentials are configured via server environment variables
                      (ADMIN_EMAIL / ADMIN_PASSWORD). Update them in your hosting Secrets panel.
                    </p>
                  ) : (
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
              {prodImgPreview && (
                <img
                  src={prodImgPreview}
                  alt="Preview"
                  className="w-36 h-28 rounded-lg object-cover bg-surface-container"
                />
              )}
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
              {dealImgPreview && (
                <img
                  src={dealImgPreview}
                  alt="Deal preview"
                  className="w-36 h-28 rounded-lg object-cover bg-surface-container"
                />
              )}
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
    </section>
  );
};
