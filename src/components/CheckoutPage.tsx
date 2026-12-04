import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  isSyntheticPhoneEmail,
  isValidPhoneNumber,
  loginCustomerWithGoogle,
  loginCustomerWithIdentifier,
  readGuestCheckoutDetails,
  saveCustomerProfileInFirestore,
  signUpCustomerWithEmail,
  signUpCustomerWithPhone,
} from '../store/customerStore';
import type { CartItem, CustomerProfile, OrderRecord, SavedAddress } from '../types';

interface CheckoutPageProps {
  cart: CartItem[];
  freeDelivery: boolean;
  storeAddress: string;
  customerUser: User | null;
  customerProfile: CustomerProfile | null;
  onProfileUpdated: (profile: CustomerProfile) => void;
  onBrowseMenu: () => void;
  onPlaceOrder: (
    orderInput: Omit<OrderRecord, 'id' | 'status' | 'createdAt' | 'createdAtMs'>,
    detailsUsed: { name: string; phone: string; address: string; area: 'Canal Gardens' | 'Other Area' }
  ) => void;
  onToast: (msg: string) => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  cart,
  freeDelivery,
  storeAddress,
  customerUser,
  customerProfile,
  onProfileUpdated,
  onBrowseMenu,
  onPlaceOrder,
  onToast,
}) => {
  const [mode, setMode] = useState<'delivery' | 'pickup'>('delivery');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState<'Canal Gardens' | 'Other Area'>('Canal Gardens');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Logged-in one-click edit / multiple-address picker state
  const [editingSaved, setEditingSaved] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [newAddressLabel, setNewAddressLabel] = useState('');
  const [saveAsAdditionalAddress, setSaveAsAdditionalAddress] = useState(false);

  // Guest vs inline Login/Sign-Up state when logged out
  const [guestAuthTab, setGuestAuthTab] = useState<'guest' | 'login' | 'signup'>('guest');
  const [rememberMe, setRememberMe] = useState(true);
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [signupMethod, setSignupMethod] = useState<'phone' | 'email'>('phone');
  const [signupEmail, setSignupEmail] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const hasSavedDeliveryDetails = Boolean(
    customerUser &&
      customerProfile &&
      customerProfile.name.trim() &&
      customerProfile.phone.trim() &&
      customerProfile.address.trim()
  );

  // Sync form fields from Firestore customer profile (or guest localStorage)
  useEffect(() => {
    if (customerUser && customerProfile) {
      setCustomerName(customerProfile.name || '');
      setPhone(customerProfile.phone || '');
      setAddress(customerProfile.address || '');
      setArea(customerProfile.area || 'Canal Gardens');
      setEditingSaved(false);
    } else {
      const guest = readGuestCheckoutDetails();
      setCustomerName((prev) => prev || guest.name);
      setPhone((prev) => prev || guest.phone);
      setAddress((prev) => prev || guest.address);
      setArea(guest.area);
    }
  }, [customerUser, customerProfile]);

  const subtotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);
  const total = subtotal;

  const handleSelectSavedAddress = async (addr: SavedAddress) => {
    setAddress(addr.address);
    setArea(addr.area);
    if (customerUser && customerProfile && !addr.isDefault) {
      const nextAddresses = customerProfile.addresses.map((a) => ({
        ...a,
        isDefault: a.id === addr.id,
      }));
      try {
        const updated = await saveCustomerProfileInFirestore(customerUser.uid, customerProfile, {
          name: customerProfile.name,
          phone: customerProfile.phone,
          email: customerProfile.email,
          address: addr.address,
          area: addr.area,
          addresses: nextAddresses,
        });
        onProfileUpdated(updated);
      } catch {
        // Non-fatal; local selection still applies for this order
      }
    }
  };

  const handleSaveEditedProfile = async () => {
    if (!customerUser || !customerProfile) return;
    if (!customerName.trim() || !isValidPhoneNumber(phone)) {
      setFormError('Please enter your name and a valid phone number.');
      return;
    }
    if (!address.trim()) {
      setFormError('Please enter your delivery address.');
      return;
    }
    setFormError('');
    setSavingDetails(true);
    try {
      let nextAddresses = [...(customerProfile.addresses || [])];
      if (saveAsAdditionalAddress) {
        const created: SavedAddress = {
          id: `addr-${Date.now().toString(36)}`,
          label: newAddressLabel.trim() || `Address ${nextAddresses.length + 1}`,
          address: address.trim(),
          area,
          isDefault: true,
        };
        nextAddresses = nextAddresses.map((a) => ({ ...a, isDefault: false }));
        nextAddresses.push(created);
      } else if (nextAddresses.length > 0) {
        const defIdx = nextAddresses.findIndex((a) => a.isDefault);
        const targetIdx = defIdx >= 0 ? defIdx : 0;
        nextAddresses = nextAddresses.map((a, idx) =>
          idx === targetIdx ? { ...a, address: address.trim(), area, isDefault: true } : a
        );
      } else {
        nextAddresses = [
          {
            id: 'addr-home',
            label: 'Home',
            address: address.trim(),
            area,
            isDefault: true,
          },
        ];
      }

      const updated = await saveCustomerProfileInFirestore(customerUser.uid, customerProfile, {
        name: customerName.trim(),
        phone: phone.trim(),
        email: customerProfile.email,
        address: address.trim(),
        area,
        addresses: nextAddresses,
      });
      onProfileUpdated(updated);
      setEditingSaved(false);
      setSaveAsAdditionalAddress(false);
      setNewAddressLabel('');
      onToast('Saved your updated delivery details!');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update saved details.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleInlineLogin = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const profile = await loginCustomerWithIdentifier({
        identifier: authIdentifier,
        password: authPassword,
        rememberMe,
      });
      onProfileUpdated(profile);
      setAuthPassword('');
      onToast(`Signed in as ${profile.name}. Your details are filled in!`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleInlineSignup = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const profile =
        signupMethod === 'phone'
          ? await signUpCustomerWithPhone({
              name: customerName,
              phone,
              email: signupEmail,
              address,
              area,
              password: authPassword,
              rememberMe,
            })
          : await signUpCustomerWithEmail({
              name: customerName,
              phone,
              email: signupEmail,
              address,
              area,
              password: authPassword,
              rememberMe,
            });
      onProfileUpdated(profile);
      setAuthPassword('');
      onToast('Account created & details saved for 1-click checkout!');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleInlineGoogle = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const profile = await loginCustomerWithGoogle(rememberMe);
      onProfileUpdated(profile);
      onToast(`Signed in as ${profile.name}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      setFormError('Your cart is empty. Please add items before placing an order.');
      return;
    }
    if (!customerName.trim() || !phone.trim()) {
      setFormError('Please enter your name and phone number.');
      return;
    }
    if (!isValidPhoneNumber(phone)) {
      setFormError('Please enter a valid phone number (e.g. 0300 1234567).');
      return;
    }
    if (mode === 'delivery' && !address.trim()) {
      setFormError('Please enter your delivery address.');
      return;
    }
    setFormError('');
    const itemsSummary = cart
      .map(
        (c) =>
          `${c.qty}× ${c.name}${c.size ? ` (${c.size})` : ''}${
            c.extras.length > 0 ? ` + ${c.extras.join(', ')}` : ''
          }`
      )
      .join(', ');

    const resolvedEmail =
      customerProfile?.email ||
      (isSyntheticPhoneEmail(customerUser?.email) ? '' : customerUser?.email || '');

    onPlaceOrder(
      {
        customerId: customerUser?.uid || '',
        customerEmail: resolvedEmail,
        customerName: customerName.trim(),
        phone: phone.trim(),
        address:
          mode === 'pickup'
            ? `Pickup at ${storeAddress}`
            : `${address.trim()}${notes.trim() ? ` (${notes.trim()})` : ''}`,
        area,
        mode,
        paymentMethod: 'Cash on Delivery',
        itemsSummary,
        total,
      },
      {
        name: customerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        area,
      }
    );
  };

  if (cart.length === 0) {
    return (
      <div className="page-enter py-gutter-md lg:py-section-sm">
        <div className="max-w-3xl mx-auto px-page-margin lg:px-gutter-xl">
          <div className="bg-surface text-on-surface rounded-xl p-gutter-lg lg:p-gutter-xl shadow-md text-center flex flex-col items-center gap-gutter-md">
            <h1 className="font-headline text-headline-xl-mobile lg:text-headline-xl text-secondary uppercase">
              Checkout
            </h1>
            <p className="font-body text-body-lg text-outline">
              Your cart is empty. Add items from the menu to place an order.
            </p>
            <button
              type="button"
              onClick={onBrowseMenu}
              className="btn-proto bg-primary text-on-primary font-label text-label-lg px-gutter-xl py-3 rounded-full shadow-md hover:bg-flame-yellow cursor-pointer"
            >
              Browse Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter py-gutter-md lg:py-section-sm">
      <form
        onSubmit={handleSubmit}
        className="max-w-6xl mx-auto px-page-margin lg:px-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg lg:gap-gutter-xl items-start"
      >
        <div className="lg:col-span-7 bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md flex flex-col gap-gutter-md">
          <h1 className="font-headline text-headline-xl-mobile lg:text-headline-xl text-secondary uppercase">
            Checkout
          </h1>

          {/* Delivery / Pickup Switch */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-surface-container">
            <button
              type="button"
              onClick={() => setMode('delivery')}
              className={`py-2 rounded-full font-label text-label-lg transition-colors cursor-pointer ${
                mode === 'delivery' ? 'bg-primary text-on-primary' : 'text-secondary hover:bg-surface'
              }`}
            >
              Delivery
            </button>
            <button
              type="button"
              onClick={() => setMode('pickup')}
              className={`py-2 rounded-full font-label text-label-lg transition-colors cursor-pointer ${
                mode === 'pickup' ? 'bg-primary text-on-primary' : 'text-secondary hover:bg-surface'
              }`}
            >
              Pickup (Shop 09)
            </button>
          </div>

          {/* Guest Account Prompt if NOT logged in */}
          {!customerUser && (
            <div className="rounded-xl border border-outline-subtle bg-surface-container/40 p-3 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-sm text-secondary uppercase">
                  Faster Checkout Option
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setGuestAuthTab('guest');
                      setAuthError('');
                    }}
                    className={`px-3 py-1 rounded-full font-label text-label-sm cursor-pointer ${
                      guestAuthTab === 'guest'
                        ? 'bg-secondary text-cream-gold'
                        : 'bg-surface text-secondary'
                    }`}
                  >
                    Guest
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGuestAuthTab('login');
                      setAuthError('');
                    }}
                    className={`px-3 py-1 rounded-full font-label text-label-sm cursor-pointer ${
                      guestAuthTab === 'login'
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface text-secondary'
                    }`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGuestAuthTab('signup');
                      setAuthError('');
                    }}
                    className={`px-3 py-1 rounded-full font-label text-label-sm cursor-pointer ${
                      guestAuthTab === 'signup'
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface text-secondary'
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              </div>

              {guestAuthTab === 'guest' && (
                <p className="font-body text-label-sm text-outline">
                  Continuing as guest (saved on this device only). Log in or Sign Up to save your
                  address across all devices for 1-click checkout.
                </p>
              )}

              {guestAuthTab === 'login' && (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={authIdentifier}
                      onChange={(e) => setAuthIdentifier(e.target.value)}
                      placeholder="Email or Phone (e.g. 0300 1234567)"
                      className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                    />
                    <input
                      type="password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="Password"
                      className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 font-body text-label-sm text-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                      <span>Keep me logged in</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={handleInlineLogin}
                        className="px-4 py-1.5 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                      >
                        {authBusy ? 'Signing in...' : 'Sign In & Auto-Fill'}
                      </button>
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={handleInlineGoogle}
                        className="px-4 py-1.5 rounded-full bg-surface border border-outline-subtle text-secondary font-label text-label-sm cursor-pointer hover:bg-cream-gold"
                      >
                        Google Sign-In
                      </button>
                    </div>
                  </div>
                  {authError && (
                    <p className="font-label text-label-sm text-error">{authError}</p>
                  )}
                </div>
              )}

              {guestAuthTab === 'signup' && (
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSignupMethod('phone')}
                      className={`px-3 py-1 rounded-full font-label text-label-sm cursor-pointer ${
                        signupMethod === 'phone'
                          ? 'bg-secondary text-cream-gold'
                          : 'bg-surface text-secondary'
                      }`}
                    >
                      Phone + Password
                    </button>
                    <button
                      type="button"
                      onClick={() => setSignupMethod('email')}
                      className={`px-3 py-1 rounded-full font-label text-label-sm cursor-pointer ${
                        signupMethod === 'email'
                          ? 'bg-secondary text-cream-gold'
                          : 'bg-surface text-secondary'
                      }`}
                    >
                      Email + Password
                    </button>
                  </div>
                  <p className="font-body text-label-sm text-outline">
                    Fill your Name, Phone &amp; Address below, add a password here, and save your
                    account in one step:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="email"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder={
                        signupMethod === 'phone' ? 'Email (optional)' : 'Email Address'
                      }
                      className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                    />
                    <input
                      type="password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="Create Password (min 6 chars)"
                      className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                    />
                  </div>
                  {mode === 'pickup' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Saved Delivery Address (for future orders)"
                        className="sm:col-span-2 rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                      />
                      <select
                        value={area}
                        onChange={(e) => setArea(e.target.value as 'Canal Gardens' | 'Other Area')}
                        aria-label="Saved Address Area"
                        className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                      >
                        <option value="Canal Gardens">Canal Gardens</option>
                        <option value="Other Area">Other Area</option>
                      </select>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 font-body text-label-sm text-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                      <span>Keep me logged in</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={handleInlineSignup}
                        className="px-4 py-1.5 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                      >
                        {authBusy ? 'Saving...' : 'Create Account & Save'}
                      </button>
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={handleInlineGoogle}
                        className="px-4 py-1.5 rounded-full bg-surface border border-outline-subtle text-secondary font-label text-label-sm cursor-pointer hover:bg-cream-gold"
                      >
                        Google Sign-In
                      </button>
                    </div>
                  </div>
                  {authError && (
                    <p className="font-label text-label-sm text-error">{authError}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* One-Click Saved Details Card for Logged-In Returning Customers */}
          {hasSavedDeliveryDetails && !editingSaved ? (
            <div className="rounded-xl border-2 border-success/50 bg-surface-container/50 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-label text-label-sm text-success uppercase">
                    Saved Details Ready · 1-Click Checkout
                  </span>
                  <p className="font-title text-title-md text-secondary">
                    {customerName} · {phone}
                  </p>
                  {mode === 'delivery' && (
                    <p className="font-body text-body-md text-outline">
                      {address} · {area}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingSaved(true)}
                  className="px-3.5 py-1.5 rounded-full bg-surface border border-outline-subtle text-secondary font-label text-label-sm hover:bg-cream-gold cursor-pointer"
                >
                  Edit details / Change address
                </button>
              </div>

              {/* Saved Address Selector Pills when customer has multiple addresses */}
              {mode === 'delivery' &&
                customerProfile &&
                customerProfile.addresses.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="font-label text-label-sm text-outline">Saved:</span>
                    {customerProfile.addresses.map((addr) => {
                      const selected = addr.address === address && addr.area === area;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => handleSelectSavedAddress(addr)}
                          className={`px-3 py-1 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                            selected
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface text-secondary border border-outline-subtle hover:bg-cream-gold'
                          }`}
                        >
                          {addr.label}
                        </button>
                      );
                    })}
                  </div>
                )}

              {mode === 'delivery' && (
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery Note (optional — e.g. Ring bell twice)"
                  className="rounded-lg border border-outline-subtle bg-surface px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                />
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone / WhatsApp (e.g. 0300 1234567)"
                  className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                />
              </div>

              {mode === 'delivery' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Delivery Address"
                    className="md:col-span-2 rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  />
                  <select
                    value={area}
                    onChange={(e) => setArea(e.target.value as 'Canal Gardens' | 'Other Area')}
                    aria-label="Area"
                    className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  >
                    <option value="Canal Gardens">Canal Gardens</option>
                    <option value="Other Area">Other Area (Lahore)</option>
                  </select>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Delivery Note (optional)"
                    className="md:col-span-3 rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
                  />
                </div>
              )}

              {customerUser && editingSaved && (
                <div className="rounded-xl bg-surface-container/50 p-3 flex flex-col gap-2 border border-outline-subtle">
                  <label className="flex items-center gap-2 font-body text-body-md text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveAsAdditionalAddress}
                      onChange={(e) => setSaveAsAdditionalAddress(e.target.checked)}
                      className="w-4 h-4 accent-primary"
                    />
                    <span>Save as a new address in my profile</span>
                  </label>
                  {saveAsAdditionalAddress && (
                    <input
                      type="text"
                      value={newAddressLabel}
                      onChange={(e) => setNewAddressLabel(e.target.value)}
                      placeholder="Address label (e.g. Home, Office, Hostel)"
                      className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingDetails}
                      onClick={handleSaveEditedProfile}
                      className="px-4 py-1.5 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                    >
                      {savingDetails ? 'Saving...' : 'Save Updated Details'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingSaved(false)}
                      className="px-4 py-1.5 rounded-full bg-surface text-secondary font-label text-label-sm cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Cash on Delivery Only */}
          <div className="flex flex-col gap-2 pt-2">
            <span className="font-label text-label-sm text-secondary uppercase">Payment Method</span>
            <div className="p-3 rounded-xl border-2 border-primary bg-surface-container flex items-center justify-between">
              <span className="font-label text-label-lg text-secondary">Cash on Delivery</span>
              <span className="px-2.5 py-0.5 rounded-full bg-success text-on-success font-label text-label-sm">
                Selected
              </span>
            </div>
          </div>

          {formError && <p className="font-label text-label-sm text-error">{formError}</p>}
        </div>

        <aside className="lg:col-span-5 bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md border-2 border-primary flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-secondary uppercase">
            Order Summary
          </h2>

          {cart.length > 0 && (
            <div className="flex flex-col gap-1.5 border-b border-outline-subtle pb-3">
              {cart.map((item) => (
                <div key={item.id} className="flex justify-between gap-2 font-body text-body-md text-secondary">
                  <span>
                    {item.qty}× {item.name}
                    {item.size ? ` (${item.size})` : ''}
                    {item.extras.length > 0 ? ` · + ${item.extras.join(', ')}` : ''}
                  </span>
                  <span className="tabular-nums shrink-0">Rs. {(item.price * item.qty).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-1.5 font-body text-body-md">
            <div className="flex justify-between">
              <span className="text-outline">Subtotal</span>
              <span className="tabular-nums text-secondary">Rs. {subtotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-outline">
                {freeDelivery ? 'Delivery Fee (Free Home Delivery)' : 'Delivery Fee'}
              </span>
              <strong className="text-success font-label">
                {freeDelivery ? 'FREE' : 'Standard'}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-outline">Payment</span>
              <strong className="text-secondary font-label">Cash on Delivery</strong>
            </div>
          </div>

          <p className="font-body text-body-md text-outline border-t border-outline-subtle pt-2 flex justify-between items-center">
            <span>Total Payable:</span>
            <strong className="font-title text-title-lg text-secondary tabular-nums">
              Rs. {total.toLocaleString()}
            </strong>
          </p>

          <button
            type="submit"
            className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3.5 rounded-full shadow-md hover:bg-flame-yellow cursor-pointer"
          >
            {hasSavedDeliveryDetails && !editingSaved
              ? 'Place Order (1-Click COD) →'
              : 'Place Order (Cash on Delivery) →'}
          </button>
        </aside>
      </form>
    </div>
  );
};
