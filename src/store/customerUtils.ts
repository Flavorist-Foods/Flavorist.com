import type { OrderStatus, SavedAddress } from '../types';

export const GUEST_STORAGE_KEY = 'flavorist_guest_checkout_v1';
export const SYNTHETIC_PHONE_DOMAIN = 'phone.flavorist.pk';

export const VALID_ORDER_STATUSES: OrderStatus[] = [
  'New',
  'Preparing',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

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

export function sanitizeArea(raw: string): 'Canal Gardens' | 'Other Area' {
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
