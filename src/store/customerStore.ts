import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  OperationType,
  applyAuthPersistence,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import type {
  CustomerProfile,
  CustomerRecord,
  OrderRecord,
  OrderStatus,
  SavedAddress,
} from '../types';

const GUEST_STORAGE_KEY = 'flavorist_guest_checkout_v1';
const SYNTHETIC_PHONE_DOMAIN = 'phone.flavorist.pk';

export function normalizePhoneDigits(raw: string): string {
  let digits = (raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length >= 10) {
    digits = `92${digits.slice(1)}`;
  }
  return digits;
}

export function isValidPhoneNumber(raw: string): boolean {
  const digits = normalizePhoneDigits(raw);
  return digits.length >= 10 && digits.length <= 15;
}

export function phoneToAuthEmail(rawPhone: string): string {
  return `${normalizePhoneDigits(rawPhone)}@${SYNTHETIC_PHONE_DOMAIN}`;
}

export function isSyntheticPhoneEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${SYNTHETIC_PHONE_DOMAIN}`));
}

export function formatCustomerAuthError(
  err: unknown,
  mode: 'email' | 'phone' | 'google' = 'email'
): string {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : '';
  if (code === 'auth/email-already-in-use') {
    return mode === 'phone'
      ? 'An account with this phone number already exists. Please log in instead.'
      : 'An account with this email already exists. Please log in instead.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Incorrect email/phone or password. Please check your details and try again.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled in Firebase Console yet. Please use Continue with Google (Gmail) or enable Email/Password in Firebase Auth.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in was cancelled. Please try again.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the Google sign-in popup. Please allow popups and try again.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  return msg || 'Authentication failed. Please try again.';
}

function sanitizeArea(raw: string): 'Canal Gardens' | 'Other Area' {
  return raw === 'Other Area' ? 'Other Area' : 'Canal Gardens';
}

export function sanitizeAddresses(
  rawAddresses: SavedAddress[],
  fallbackAddress: string,
  fallbackArea: 'Canal Gardens' | 'Other Area'
): { addresses: SavedAddress[]; defaultAddress: string; defaultArea: 'Canal Gardens' | 'Other Area' } {
  const cleaned = (rawAddresses || [])
    .filter((a) => a && typeof a.address === 'string' && a.address.trim().length > 0)
    .slice(0, 10)
    .map((a, idx) => {
      const cleanedId = (a.id || `addr-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      const cleanedLabel = (typeof a.label === 'string' ? a.label.trim() : '').slice(0, 40);
      return {
        id: cleanedId || `addr-${idx + 1}`,
        label: cleanedLabel || (idx === 0 ? 'Home' : `Address ${idx + 1}`),
        address: a.address.trim().slice(0, 300),
        area: sanitizeArea(a.area),
        isDefault: Boolean(a.isDefault),
      };
    });

  if (cleaned.length === 0 && fallbackAddress.trim()) {
    cleaned.push({
      id: 'addr-home',
      label: 'Home',
      address: fallbackAddress.trim().slice(0, 300),
      area: sanitizeArea(fallbackArea),
      isDefault: true,
    });
  }

  if (cleaned.length > 0) {
    let defaultIdx = cleaned.findIndex((a) => a.isDefault);
    if (defaultIdx === -1) defaultIdx = 0;
    const normalized = cleaned.map((a, idx) => ({ ...a, isDefault: idx === defaultIdx }));
    return {
      addresses: normalized,
      defaultAddress: normalized[defaultIdx].address,
      defaultArea: normalized[defaultIdx].area,
    };
  }

  return {
    addresses: [],
    defaultAddress: '',
    defaultArea: sanitizeArea(fallbackArea),
  };
}

function mapCustomerProfileDoc(uid: string, data: Record<string, unknown>): CustomerProfile {
  const rawAddresses = Array.isArray(data.addresses) ? (data.addresses as SavedAddress[]) : [];
  const rawAddress = typeof data.address === 'string' ? data.address : '';
  const rawArea = sanitizeArea(typeof data.area === 'string' ? data.area : 'Canal Gardens');
  const { addresses, defaultAddress, defaultArea } = sanitizeAddresses(
    rawAddresses,
    rawAddress,
    rawArea
  );
  const rawMethod = data.authMethod;
  const authMethod: 'email' | 'phone' | 'google' =
    rawMethod === 'phone' || rawMethod === 'google' ? rawMethod : 'email';

  return {
    uid: String(data.uid || uid),
    name: String(data.name || 'Customer'),
    phone: String(data.phone || ''),
    email: String(data.email || ''),
    address: defaultAddress || rawAddress,
    area: defaultArea,
    addresses,
    authMethod,
    ordersCount: Math.max(0, Number(data.ordersCount ?? 0)),
  };
}

export async function fetchCustomerProfile(uid: string): Promise<CustomerProfile | null> {
  const ref = doc(db, 'customers', uid);
  try {
    let snap;
    try {
      snap = await getDocFromServer(ref);
    } catch {
      snap = await getDoc(ref);
    }
    if (!snap.exists()) return null;
    return mapCustomerProfileDoc(uid, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `customers/${uid}`);
  }
}

export async function createCustomerProfileInFirestore(
  uid: string,
  input: {
    name: string;
    phone: string;
    email: string;
    address: string;
    area: 'Canal Gardens' | 'Other Area';
    authMethod: 'email' | 'phone' | 'google';
  }
): Promise<CustomerProfile> {
  const name = input.name.trim().slice(0, 120) || 'Customer';
  const phone = input.phone.trim().slice(0, 40);
  const email = input.email.trim().slice(0, 160);
  const { addresses, defaultAddress, defaultArea } = sanitizeAddresses(
    [],
    input.address,
    input.area
  );

  try {
    await setDoc(doc(db, 'customers', uid), {
      uid,
      name,
      phone,
      email,
      address: defaultAddress,
      area: defaultArea,
      addresses,
      authMethod: input.authMethod,
      ordersCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      uid,
      name,
      phone,
      email,
      address: defaultAddress,
      area: defaultArea,
      addresses,
      authMethod: input.authMethod,
      ordersCount: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `customers/${uid}`);
  }
}

export async function saveCustomerProfileInFirestore(
  uid: string,
  currentProfile: CustomerProfile | null,
  updates: {
    name: string;
    phone: string;
    email?: string;
    address: string;
    area: 'Canal Gardens' | 'Other Area';
    addresses?: SavedAddress[];
    ordersCount?: number;
  }
): Promise<CustomerProfile> {
  const name = updates.name.trim().slice(0, 120) || currentProfile?.name || 'Customer';
  const phone = updates.phone.trim().slice(0, 40);
  const email = (updates.email ?? currentProfile?.email ?? '').trim().slice(0, 160);
  const { addresses, defaultAddress, defaultArea } = sanitizeAddresses(
    updates.addresses ?? currentProfile?.addresses ?? [],
    updates.address,
    updates.area
  );
  const ordersCount = Math.max(
    0,
    Math.min(100000, Math.round(updates.ordersCount ?? currentProfile?.ordersCount ?? 0))
  );
  const authMethod = currentProfile?.authMethod ?? 'email';

  const ref = doc(db, 'customers', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        name,
        phone,
        email,
        address: defaultAddress,
        area: defaultArea,
        addresses,
        authMethod,
        ordersCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name,
        phone,
        email,
        address: defaultAddress,
        area: defaultArea,
        addresses,
        ordersCount,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      uid,
      name,
      phone,
      email,
      address: defaultAddress,
      area: defaultArea,
      addresses,
      authMethod,
      ordersCount,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${uid}`);
  }
}

const inFlightProfileEnsures = new Map<string, Promise<CustomerProfile>>();

export async function ensureCustomerProfileForUser(user: User): Promise<CustomerProfile> {
  const inflight = inFlightProfileEnsures.get(user.uid);
  if (inflight) return inflight;

  const task = (async () => {
    const existing = await fetchCustomerProfile(user.uid);
    if (existing) return existing;

    const isPhoneUser = isSyntheticPhoneEmail(user.email);
    const isGoogle = user.providerData?.some((p) => p.providerId === 'google.com');
    const fallbackName =
      user.displayName?.trim() ||
      (user.email && !isPhoneUser ? user.email.split('@')[0] : 'Flavorist Customer');

    try {
      return await createCustomerProfileInFirestore(user.uid, {
        name: fallbackName,
        phone: user.phoneNumber || '',
        email: isPhoneUser ? '' : user.email || '',
        address: '',
        area: 'Canal Gardens',
        authMethod: isGoogle ? 'google' : isPhoneUser ? 'phone' : 'email',
      });
    } catch (err) {
      // Handle cross-tab concurrent creation cleanly
      const retryExisting = await fetchCustomerProfile(user.uid).catch(() => null);
      if (retryExisting) return retryExisting;
      throw err;
    }
  })().finally(() => {
    inFlightProfileEnsures.delete(user.uid);
  });

  inFlightProfileEnsures.set(user.uid, task);
  return task;
}

export async function signUpCustomerWithEmail(params: {
  name: string;
  phone: string;
  email: string;
  address: string;
  area: 'Canal Gardens' | 'Other Area';
  password: string;
  rememberMe: boolean;
}): Promise<CustomerProfile> {
  if (params.name.trim().length < 2) {
    throw new Error('Please enter your full name.');
  }
  if (!isValidPhoneNumber(params.phone)) {
    throw new Error('Please enter a valid phone number (e.g. 0300 1234567).');
  }
  const email = params.email.trim().toLowerCase();
  if (!email || !email.includes('@') || !email.includes('.')) {
    throw new Error('Please enter a valid email address.');
  }
  if (params.address.trim().length < 4) {
    throw new Error('Please enter your delivery address.');
  }
  if (params.password.length < 6 || params.password.length > 128) {
    throw new Error('Password must be at least 6 characters long.');
  }

  await applyAuthPersistence(params.rememberMe);
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, params.password);
    await updateProfile(cred.user, { displayName: params.name.trim() }).catch(() => {});
    return await createCustomerProfileInFirestore(cred.user.uid, {
      name: params.name,
      phone: params.phone,
      email,
      address: params.address,
      area: params.area,
      authMethod: 'email',
    });
  } catch (err) {
    throw new Error(formatCustomerAuthError(err, 'email'));
  }
}

export async function signUpCustomerWithPhone(params: {
  name: string;
  phone: string;
  email?: string;
  address: string;
  area: 'Canal Gardens' | 'Other Area';
  password: string;
  rememberMe: boolean;
}): Promise<CustomerProfile> {
  if (params.name.trim().length < 2) {
    throw new Error('Please enter your full name.');
  }
  if (!isValidPhoneNumber(params.phone)) {
    throw new Error('Please enter a valid phone number (e.g. 0300 1234567).');
  }
  const optionalEmail = (params.email || '').trim().toLowerCase();
  if (optionalEmail && (!optionalEmail.includes('@') || !optionalEmail.includes('.'))) {
    throw new Error('Please enter a valid optional email or leave it blank.');
  }
  if (params.address.trim().length < 4) {
    throw new Error('Please enter your delivery address.');
  }
  if (params.password.length < 6 || params.password.length > 128) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const authEmail = phoneToAuthEmail(params.phone);
  await applyAuthPersistence(params.rememberMe);
  try {
    const cred = await createUserWithEmailAndPassword(auth, authEmail, params.password);
    await updateProfile(cred.user, { displayName: params.name.trim() }).catch(() => {});
    return await createCustomerProfileInFirestore(cred.user.uid, {
      name: params.name,
      phone: params.phone,
      email: optionalEmail,
      address: params.address,
      area: params.area,
      authMethod: 'phone',
    });
  } catch (err) {
    throw new Error(formatCustomerAuthError(err, 'phone'));
  }
}

export async function loginCustomerWithIdentifier(params: {
  identifier: string;
  password: string;
  rememberMe: boolean;
}): Promise<CustomerProfile> {
  const rawId = params.identifier.trim();
  if (!rawId) {
    throw new Error('Please enter your email or phone number.');
  }
  if (!params.password) {
    throw new Error('Please enter your password.');
  }

  const isEmail = rawId.includes('@');
  if (!isEmail && !isValidPhoneNumber(rawId)) {
    throw new Error('Please enter a valid email address or phone number.');
  }
  const authEmail = isEmail ? rawId.toLowerCase() : phoneToAuthEmail(rawId);

  await applyAuthPersistence(params.rememberMe);
  try {
    const cred = await signInWithEmailAndPassword(auth, authEmail, params.password);
    return await ensureCustomerProfileForUser(cred.user);
  } catch (err) {
    throw new Error(formatCustomerAuthError(err, isEmail ? 'email' : 'phone'));
  }
}

export async function loginCustomerWithGoogle(rememberMe: boolean): Promise<CustomerProfile> {
  await applyAuthPersistence(rememberMe);
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return await ensureCustomerProfileForUser(cred.user);
  } catch (err) {
    throw new Error(formatCustomerAuthError(err, 'google'));
  }
}

export async function requestCustomerPasswordReset(
  identifier: string
): Promise<{ kind: 'email_sent'; email: string } | { kind: 'phone_alternative' }> {
  const raw = identifier.trim();
  if (!raw) {
    throw new Error('Please enter your email address or phone number first.');
  }
  if (!raw.includes('@') || isSyntheticPhoneEmail(raw)) {
    return { kind: 'phone_alternative' };
  }
  try {
    await sendPasswordResetEmail(auth, raw.toLowerCase());
    return { kind: 'email_sent', email: raw.toLowerCase() };
  } catch (err) {
    throw new Error(formatCustomerAuthError(err, 'email'));
  }
}

export async function updateCustomerPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Password changes are only available for email/phone password accounts.');
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    throw new Error('New password must be at least 6 characters long.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  } catch (err) {
    throw new Error(formatCustomerAuthError(err, 'email'));
  }
}

export async function logoutCustomer(): Promise<void> {
  await signOut(auth);
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'New',
  'Preparing',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

function parseOrderCreatedAt(raw: unknown): { label: string; ms: number } {
  if (
    raw &&
    typeof raw === 'object' &&
    'toDate' in raw &&
    typeof (raw as { toDate: () => Date }).toDate === 'function'
  ) {
    const d = (raw as { toDate: () => Date }).toDate();
    const ms = d.getTime();
    const diffMs = Date.now() - ms;
    if (diffMs >= 0 && diffMs < 60_000) return { label: 'Just now', ms };
    if (diffMs >= 0 && diffMs < 3_600_000) {
      const mins = Math.max(1, Math.floor(diffMs / 60_000));
      return { label: `${mins} min${mins === 1 ? '' : 's'} ago`, ms };
    }
    return {
      label: d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
      ms,
    };
  }
  return { label: 'Just now', ms: Date.now() };
}

export function subscribeMyOrders(
  uid: string,
  onOrders: (orders: OrderRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'orders'), where('customerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: OrderRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          const rawStatus = String(data.status || 'New') as OrderStatus;
          const status: OrderStatus = VALID_ORDER_STATUSES.includes(rawStatus)
            ? rawStatus
            : 'New';
          const parsedTime = parseOrderCreatedAt(data.createdAt);
          const area: OrderRecord['area'] =
            data.area === 'Other Area' ? 'Other Area' : 'Canal Gardens';
          const mode: OrderRecord['mode'] = data.mode === 'pickup' ? 'pickup' : 'delivery';
          return {
            id: String(data.id || d.id),
            customerId: typeof data.customerId === 'string' ? data.customerId : '',
            customerEmail: typeof data.customerEmail === 'string' ? data.customerEmail : '',
            customerName: String(data.customerName || ''),
            phone: String(data.phone || ''),
            address: String(data.address || ''),
            area,
            mode,
            paymentMethod: 'Cash on Delivery' as const,
            itemsSummary: String(data.itemsSummary || ''),
            total: Number(data.total ?? 0),
            status,
            createdAt: parsedTime.label,
            createdAtMs: parsedTime.ms,
          };
        })
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onOrders(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'orders/mine');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export function subscribeAdminCustomers(
  onCustomers: (customers: CustomerRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'customers'),
    (snap) => {
      const rows: CustomerRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          const rawMethod = data.authMethod;
          const authMethod: 'email' | 'phone' | 'google' =
            rawMethod === 'phone' || rawMethod === 'google' ? rawMethod : 'email';
          return {
            id: String(data.uid || d.id),
            name: String(data.name || 'Customer'),
            phone: String(data.phone || ''),
            email: String(data.email || ''),
            address: String(data.address || ''),
            area: String(data.area || 'Canal Gardens'),
            ordersCount: Math.max(0, Number(data.ordersCount ?? 0)),
            authMethod,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      onCustomers(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'customers');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export interface GuestDetails {
  name: string;
  phone: string;
  address: string;
  area: 'Canal Gardens' | 'Other Area';
}

export function readGuestCheckoutDetails(): GuestDetails {
  if (typeof window === 'undefined') {
    return { name: '', phone: '', address: '', area: 'Canal Gardens' };
  }
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return { name: '', phone: '', address: '', area: 'Canal Gardens' };
    const parsed = JSON.parse(raw) as Partial<GuestDetails>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      address: typeof parsed.address === 'string' ? parsed.address : '',
      area: parsed.area === 'Other Area' ? 'Other Area' : 'Canal Gardens',
    };
  } catch {
    return { name: '', phone: '', address: '', area: 'Canal Gardens' };
  }
}

export function writeGuestCheckoutDetails(details: GuestDetails): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(details));
  } catch {
    // Ignore storage restriction
  }
}
