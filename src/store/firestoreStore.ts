import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  CatalogItem,
  CategoryRecord,
  ProductPrices,
  ProductStatus,
  SiteSettings,
} from '../types';
import { DEFAULT_SETTINGS, INITIAL_CATALOG, INITIAL_CATEGORIES } from './catalog';

export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'microsoftreward74025@gmail.com',
  'basitraaja52@gmail.com',
  'flavorist.pk@gmail.com',
];

export const BOOTSTRAPPED_ADMIN_UIDS = [
  'PXXNlytYEMYMJDwxjYfs0R0PqWu2',
];

export function normalizeStoreImageUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return './assets/opt/brand_logo.webp';
  if (trimmed.startsWith('/assets/opt/')) {
    return `.${trimmed}`;
  }
  return trimmed;
}

function slugifyId(raw: string, prefix: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = Math.random().toString(36).slice(2, 6);
  return cleaned ? `${cleaned}-${suffix}` : `${prefix}-${Date.now()}`;
}

function sanitizePrices(raw: ProductPrices): ProductPrices {
  const out: ProductPrices = {};
  if (typeof raw.base === 'number' && Number.isFinite(raw.base) && raw.base >= 0) {
    out.base = Math.min(1000000, Math.round(raw.base));
  }
  if (typeof raw.S === 'number' && Number.isFinite(raw.S) && raw.S >= 0) {
    out.S = Math.min(1000000, Math.round(raw.S));
  }
  if (typeof raw.M === 'number' && Number.isFinite(raw.M) && raw.M >= 0) {
    out.M = Math.min(1000000, Math.round(raw.M));
  }
  if (typeof raw.L === 'number' && Number.isFinite(raw.L) && raw.L >= 0) {
    out.L = Math.min(1000000, Math.round(raw.L));
  }
  if (Object.keys(out).length === 0) {
    out.base = 0;
  }
  return out;
}

function sanitizeProductFields(input: {
  name: string;
  cat: string;
  img: string;
  prices: ProductPrices;
  desc: string;
  status: ProductStatus;
  isDeal?: boolean;
  included?: string[];
  startDate?: string;
  endDate?: string;
  sortOrder?: number;
}) {
  const status: ProductStatus =
    input.status === 'out_of_stock' || input.status === 'hidden' ? input.status : 'available';
  const included = (input.included || [])
    .map((item) => item.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 20);

  return {
    name: input.name.trim().slice(0, 120),
    cat: input.cat.trim().slice(0, 64),
    img: normalizeStoreImageUrl(input.img).slice(0, 450000),
    prices: sanitizePrices(input.prices),
    desc: input.desc.trim().slice(0, 500),
    status,
    available: status === 'available',
    isDeal: Boolean(input.isDeal),
    included,
    startDate: (input.startDate || '').trim().slice(0, 32),
    endDate: (input.endDate || '').trim().slice(0, 32),
    sortOrder: Math.max(0, Math.min(100000, Math.round(input.sortOrder ?? 0))),
  };
}

function sanitizeSettingsFields(input: SiteSettings) {
  return {
    phone1: input.phone1.trim().slice(0, 40),
    phone2: input.phone2.trim().slice(0, 40),
    whatsapp: input.whatsapp.trim().slice(0, 40),
    address: input.address.trim().slice(0, 200),
    openingHours: input.openingHours.trim().slice(0, 100),
    logoUrl: normalizeStoreImageUrl(input.logoUrl).slice(0, 450000),
    heroBannerUrl: normalizeStoreImageUrl(input.heroBannerUrl).slice(0, 450000),
    freeDelivery: Boolean(input.freeDelivery),
  };
}

export async function checkAdminAccess(user: User): Promise<boolean> {
  const email = (user.email || '').trim().toLowerCase();
  if (
    user.emailVerified &&
    (BOOTSTRAPPED_ADMIN_EMAILS.includes(email) || BOOTSTRAPPED_ADMIN_UIDS.includes(user.uid))
  ) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureSelfAdminRecordInFirestore(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const email = (user.email || '').trim().toLowerCase();
  if (!BOOTSTRAPPED_ADMIN_EMAILS.includes(email) && !BOOTSTRAPPED_ADMIN_UIDS.includes(user.uid)) {
    return;
  }
  const ref = doc(db, 'admins', user.uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: (user.email || 'admin@flavorist.pk').trim().slice(0, 160),
        role: 'admin',
        addedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal if already authorized via rules or if permissions differ
  }
}

export interface StoreSnapshotPayload {
  categories: CategoryRecord[];
  products: CatalogItem[];
  settings: SiteSettings;
  hasSeededSettings: boolean;
}

export function subscribeStorefront(
  onUpdate: (partial: Partial<StoreSnapshotPayload>) => void,
  onPermissionOrFetchError?: (err: unknown) => void
): Unsubscribe {
  const unsubCats = onSnapshot(
    query(collection(db, 'categories'), orderBy('sortOrder', 'asc')),
    (snap) => {
      const cats: CategoryRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          name: String(data.name || ''),
          sortOrder: Number(data.sortOrder ?? 0),
        };
      });
      onUpdate({ categories: cats });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'categories');
      } catch (wrapped) {
        onPermissionOrFetchError?.(wrapped);
      }
    }
  );

  const unsubProds = onSnapshot(
    query(collection(db, 'products'), orderBy('sortOrder', 'asc')),
    (snap) => {
      const prods: CatalogItem[] = snap.docs.map((d) => {
        const data = d.data();
        const status = (data.status || 'available') as ProductStatus;
        return {
          id: String(data.id || d.id),
          name: String(data.name || ''),
          cat: String(data.cat || ''),
          img: normalizeStoreImageUrl(String(data.img || '')),
          prices: (data.prices || { base: 0 }) as ProductPrices,
          desc: String(data.desc || ''),
          status,
          available: status === 'available',
          isDeal: Boolean(data.isDeal),
          included: Array.isArray(data.included) ? data.included.map(String) : [],
          startDate: data.startDate ? String(data.startDate) : undefined,
          endDate: data.endDate ? String(data.endDate) : undefined,
          sortOrder: Number(data.sortOrder ?? 0),
        };
      });
      onUpdate({ products: prods });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'products');
      } catch (wrapped) {
        onPermissionOrFetchError?.(wrapped);
      }
    }
  );

  const unsubSettings = onSnapshot(
    doc(db, 'settings', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ hasSeededSettings: false });
        return;
      }
      const data = snap.data();
      onUpdate({
        hasSeededSettings: true,
        settings: {
          phone1: String(data.phone1 ?? DEFAULT_SETTINGS.phone1),
          phone2: String(data.phone2 ?? DEFAULT_SETTINGS.phone2),
          whatsapp: String(data.whatsapp ?? DEFAULT_SETTINGS.whatsapp),
          address: String(data.address ?? DEFAULT_SETTINGS.address),
          openingHours: String(data.openingHours ?? DEFAULT_SETTINGS.openingHours),
          logoUrl: normalizeStoreImageUrl(String(data.logoUrl ?? DEFAULT_SETTINGS.logoUrl)),
          heroBannerUrl: normalizeStoreImageUrl(
            String(data.heroBannerUrl ?? DEFAULT_SETTINGS.heroBannerUrl)
          ),
          freeDelivery: Boolean(data.freeDelivery ?? DEFAULT_SETTINGS.freeDelivery),
        },
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'settings/main');
      } catch (wrapped) {
        onPermissionOrFetchError?.(wrapped);
      }
    }
  );

  return () => {
    unsubCats();
    unsubProds();
    unsubSettings();
  };
}

export async function seedFirestoreIfEmpty(): Promise<void> {
  try {
    const [catSnap, prodSnap, settingsSnap] = await Promise.all([
      getDocs(collection(db, 'categories')),
      getDocs(collection(db, 'products')),
      getDoc(doc(db, 'settings', 'main')),
    ]);

    if (!catSnap.empty && !prodSnap.empty && settingsSnap.exists()) {
      return;
    }

    const batch = writeBatch(db);

    if (catSnap.empty) {
      for (const c of INITIAL_CATEGORIES) {
        batch.set(doc(db, 'categories', c.id), {
          id: c.id,
          name: c.name.slice(0, 80),
          sortOrder: c.sortOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (prodSnap.empty) {
      INITIAL_CATALOG.forEach((p, idx) => {
        const clean = sanitizeProductFields({
          name: p.name,
          cat: p.cat,
          img: p.img,
          prices: p.prices,
          desc: p.desc,
          status: p.status,
          isDeal: p.isDeal,
          included: p.included,
          startDate: p.startDate,
          endDate: p.endDate,
          sortOrder: p.sortOrder ?? idx + 1,
        });
        batch.set(doc(db, 'products', p.id), {
          id: p.id,
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    if (!settingsSnap.exists()) {
      batch.set(doc(db, 'settings', 'main'), {
        ...sanitizeSettingsFields(DEFAULT_SETTINGS),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed');
  }
}

export async function fetchAllAdminStoreData(): Promise<{
  categories: CategoryRecord[];
  products: CatalogItem[];
  settings: SiteSettings;
}> {
  try {
    const [catSnap, prodSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'categories'), orderBy('sortOrder', 'asc'))),
      getDocs(query(collection(db, 'products'), orderBy('sortOrder', 'asc'))),
      getDoc(doc(db, 'settings', 'main')),
    ]);

    const categories: CategoryRecord[] = catSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        name: String(data.name || ''),
        sortOrder: Number(data.sortOrder ?? 0),
      };
    });

    const products: CatalogItem[] = prodSnap.docs.map((d) => {
      const data = d.data();
      const status = (data.status || 'available') as ProductStatus;
      return {
        id: String(data.id || d.id),
        name: String(data.name || ''),
        cat: String(data.cat || ''),
        img: normalizeStoreImageUrl(String(data.img || '')),
        prices: (data.prices || { base: 0 }) as ProductPrices,
        desc: String(data.desc || ''),
        status,
        available: status === 'available',
        isDeal: Boolean(data.isDeal),
        included: Array.isArray(data.included) ? data.included.map(String) : [],
        startDate: data.startDate ? String(data.startDate) : undefined,
        endDate: data.endDate ? String(data.endDate) : undefined,
        sortOrder: Number(data.sortOrder ?? 0),
      };
    });

    const sData = settingsSnap.exists() ? settingsSnap.data() : null;
    const settings: SiteSettings = sData
      ? {
          phone1: String(sData.phone1 ?? DEFAULT_SETTINGS.phone1),
          phone2: String(sData.phone2 ?? DEFAULT_SETTINGS.phone2),
          whatsapp: String(sData.whatsapp ?? DEFAULT_SETTINGS.whatsapp),
          address: String(sData.address ?? DEFAULT_SETTINGS.address),
          openingHours: String(sData.openingHours ?? DEFAULT_SETTINGS.openingHours),
          logoUrl: normalizeStoreImageUrl(String(sData.logoUrl ?? DEFAULT_SETTINGS.logoUrl)),
          heroBannerUrl: normalizeStoreImageUrl(
            String(sData.heroBannerUrl ?? DEFAULT_SETTINGS.heroBannerUrl)
          ),
          freeDelivery: Boolean(sData.freeDelivery ?? DEFAULT_SETTINGS.freeDelivery),
        }
      : DEFAULT_SETTINGS;

    return { categories, products, settings };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'admin_data');
  }
}

export async function saveProductInFirestore(
  editingId: string | null,
  input: {
    name: string;
    cat: string;
    img: string;
    prices: ProductPrices;
    desc: string;
    status: ProductStatus;
    isDeal?: boolean;
    included?: string[];
    startDate?: string;
    endDate?: string;
    sortOrder?: number;
  }
): Promise<void> {
  const clean = sanitizeProductFields(input);
  const id = editingId || slugifyId(clean.name, clean.isDeal ? 'deal' : 'item');
  const ref = doc(db, 'products', id);
  try {
    if (editingId) {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, editingId ? OperationType.UPDATE : OperationType.CREATE, `products/${id}`);
  }
}

export async function quickUpdateProductPriceInFirestore(
  productId: string,
  prices: ProductPrices
): Promise<void> {
  const cleanPrices = sanitizePrices(prices);
  try {
    await updateDoc(doc(db, 'products', productId), {
      prices: cleanPrices,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function bulkUpdatePricesInFirestore(
  categoryId: string,
  products: CatalogItem[],
  direction: 'increase' | 'decrease',
  mode: 'percent' | 'fixed',
  amount: number
): Promise<number> {
  const targets = products.filter((p) => p.cat === categoryId);
  if (targets.length === 0) return 0;

  const adjust = (val: number): number => {
    const raw =
      mode === 'percent'
        ? direction === 'increase'
          ? val * (1 + amount / 100)
          : val * (1 - amount / 100)
        : direction === 'increase'
        ? val + amount
        : val - amount;
    return Math.max(0, Math.min(1000000, Math.round(raw)));
  };

  try {
    const batch = writeBatch(db);
    for (const item of targets) {
      const next: ProductPrices = {};
      if (item.prices.base !== undefined) next.base = adjust(item.prices.base);
      if (item.prices.S !== undefined) next.S = adjust(item.prices.S);
      if (item.prices.M !== undefined) next.M = adjust(item.prices.M);
      if (item.prices.L !== undefined) next.L = adjust(item.prices.L);
      batch.update(doc(db, 'products', item.id), {
        prices: sanitizePrices(next),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return targets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'products/bulk');
  }
}

export async function deleteProductInFirestore(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export async function createCategoryInFirestore(
  name: string,
  existingCategories: CategoryRecord[]
): Promise<void> {
  const id = slugifyId(name, 'cat');
  const maxOrder = existingCategories.reduce((m, c) => Math.max(m, c.sortOrder), 0);
  try {
    await setDoc(doc(db, 'categories', id), {
      id,
      name: name.trim().slice(0, 80),
      sortOrder: maxOrder + 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${id}`);
  }
}

export async function renameCategoryInFirestore(
  categoryId: string,
  name: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'categories', categoryId), {
      name: name.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `categories/${categoryId}`);
  }
}

export async function reorderCategoriesInFirestore(
  orderedCategories: CategoryRecord[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    orderedCategories.forEach((cat, idx) => {
      batch.update(doc(db, 'categories', cat.id), {
        sortOrder: idx + 1,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'categories/reorder');
  }
}

export async function deleteCategoryInFirestore(
  categoryId: string,
  action: 'move' | 'delete',
  targetCategoryId: string | undefined,
  products: CatalogItem[]
): Promise<void> {
  const affected = products.filter((p) => p.cat === categoryId);
  try {
    const batch = writeBatch(db);
    for (const prod of affected) {
      const pRef = doc(db, 'products', prod.id);
      if (action === 'move' && targetCategoryId) {
        batch.update(pRef, {
          cat: targetCategoryId.slice(0, 64),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.delete(pRef);
      }
    }
    batch.delete(doc(db, 'categories', categoryId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function saveSettingsInFirestore(settings: SiteSettings): Promise<SiteSettings> {
  const clean = sanitizeSettingsFields(settings);
  const ref = doc(db, 'settings', 'main');
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/main');
  }
}
