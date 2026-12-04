import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  isSyntheticPhoneEmail,
  isValidPhoneNumber,
  loginCustomerWithGoogle,
  loginCustomerWithIdentifier,
  logoutCustomer,
  requestCustomerPasswordReset,
  saveCustomerProfileInFirestore,
  signUpCustomerWithEmail,
  signUpCustomerWithPhone,
  updateCustomerPassword,
} from '../store/customerStore';
import type { CustomerProfile, OrderRecord, OrderStatus, SavedAddress } from '../types';

interface LoginPageProps {
  customerUser: User | null;
  customerProfile: CustomerProfile | null;
  myOrders: OrderRecord[];
  shopPhone: string;
  onProfileUpdated: (profile: CustomerProfile) => void;
  onEnterAdminLogin: () => void;
  onBrowseMenu: () => void;
  onToast: (msg: string) => void;
}

const ORDER_STATUS_BADGE: Record<OrderStatus, string> = {
  New: 'bg-fire-red text-on-fire-red',
  Preparing: 'bg-flame-yellow text-on-flame-yellow',
  'Out for Delivery': 'bg-primary text-on-primary',
  Delivered: 'bg-success text-on-success',
  Cancelled: 'bg-surface-container text-outline',
};

export const LoginPage: React.FC<LoginPageProps> = ({
  customerUser,
  customerProfile,
  myOrders,
  shopPhone,
  onProfileUpdated,
  onEnterAdminLogin,
  onBrowseMenu,
  onToast,
}) => {
  // Unauthenticated state
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const [signupMethod, setSignupMethod] = useState<'phone' | 'email'>('phone');
  const [rememberMe, setRememberMe] = useState(true);
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Sign-up fields
  const [signupName, setSignupName] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupAddress, setSignupAddress] = useState('');
  const [signupArea, setSignupArea] = useState<'Canal Gardens' | 'Other Area'>('Canal Gardens');
  const [signupPassword, setSignupPassword] = useState('');

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  // Authenticated profile edit state
  const [editingDetails, setEditingDetails] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [detailsError, setDetailsError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Add new saved address state
  const [addingAddr, setAddingAddr] = useState(false);
  const [newAddrLabel, setNewAddrLabel] = useState('Home');
  const [newAddrText, setNewAddrText] = useState('');
  const [newAddrArea, setNewAddrArea] = useState<'Canal Gardens' | 'Other Area'>('Canal Gardens');

  // Password change state
  const [pwdOpen, setPwdOpen] = useState(false);
  const [currPwd, setCurrPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const profile = await loginCustomerWithIdentifier({
        identifier: loginIdentifier,
        password: loginPassword,
        rememberMe,
      });
      onProfileUpdated(profile);
      setLoginPassword('');
      onToast(`Welcome back, ${profile.name}!`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const profile =
        signupMethod === 'phone'
          ? await signUpCustomerWithPhone({
              name: signupName,
              phone: signupPhone,
              email: signupEmail,
              address: signupAddress,
              area: signupArea,
              password: signupPassword,
              rememberMe,
            })
          : await signUpCustomerWithEmail({
              name: signupName,
              phone: signupPhone,
              email: signupEmail,
              address: signupAddress,
              area: signupArea,
              password: signupPassword,
              rememberMe,
            });
      onProfileUpdated(profile);
      setSignupPassword('');
      onToast(`Account created! Welcome, ${profile.name}.`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    setAuthNotice('');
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

  const handleForgotPassword = async () => {
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const res = await requestCustomerPasswordReset(loginIdentifier);
      if (res.kind === 'email_sent') {
        setAuthNotice(
          `Password reset email sent to ${res.email}. Check your inbox or spam folder.`
        );
      } else {
        setAuthNotice(
          `Phone-only accounts do not use SMS OTP reset (to avoid SMS fees). Please sign in with Google if linked, contact Flavorist at ${shopPhone} for assistance, or create a new account with an email address.`
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not process password reset.');
    } finally {
      setAuthBusy(false);
    }
  };

  const startEditingDetails = () => {
    if (!customerProfile) return;
    setEditName(customerProfile.name);
    setEditPhone(customerProfile.phone);
    setEditEmail(customerProfile.email);
    setDetailsError('');
    setEditingDetails(true);
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerUser || !customerProfile) return;
    setDetailsError('');
    if (editName.trim().length < 2) {
      setDetailsError('Please enter your full name.');
      return;
    }
    if (!isValidPhoneNumber(editPhone)) {
      setDetailsError('Please enter a valid phone number (e.g. 0300 1234567).');
      return;
    }
    const cleanEmail = editEmail.trim().toLowerCase();
    if (cleanEmail && (!cleanEmail.includes('@') || !cleanEmail.includes('.'))) {
      setDetailsError('Please enter a valid email address or leave it blank.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await saveCustomerProfileInFirestore(customerUser.uid, customerProfile, {
        name: editName.trim(),
        phone: editPhone.trim(),
        email: cleanEmail,
        address: customerProfile.address,
        area: customerProfile.area,
        addresses: customerProfile.addresses,
      });
      onProfileUpdated(updated);
      setEditingDetails(false);
      onToast('Details updated!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save details.';
      setDetailsError(msg);
      onToast(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerUser || !customerProfile) return;
    if (!newAddrText.trim()) {
      onToast('Please enter a delivery address.');
      return;
    }
    setSavingProfile(true);
    try {
      const makeDefault = customerProfile.addresses.length === 0;
      const newEntry: SavedAddress = {
        id: `addr-${Date.now().toString(36)}`,
        label: newAddrLabel.trim() || 'Address',
        address: newAddrText.trim(),
        area: newAddrArea,
        isDefault: makeDefault,
      };
      const nextAddresses = makeDefault
        ? [newEntry]
        : [...customerProfile.addresses, newEntry];
      const updated = await saveCustomerProfileInFirestore(customerUser.uid, customerProfile, {
        name: customerProfile.name,
        phone: customerProfile.phone,
        email: customerProfile.email,
        address: makeDefault ? newEntry.address : customerProfile.address,
        area: makeDefault ? newEntry.area : customerProfile.area,
        addresses: nextAddresses,
      });
      onProfileUpdated(updated);
      setNewAddrText('');
      setAddingAddr(false);
      onToast('Address saved!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save address.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSetDefaultAddress = async (addrId: string) => {
    if (!customerUser || !customerProfile) return;
    const chosen = customerProfile.addresses.find((a) => a.id === addrId);
    if (!chosen) return;
    setSavingProfile(true);
    try {
      const nextAddresses = customerProfile.addresses.map((a) => ({
        ...a,
        isDefault: a.id === addrId,
      }));
      const updated = await saveCustomerProfileInFirestore(customerUser.uid, customerProfile, {
        name: customerProfile.name,
        phone: customerProfile.phone,
        email: customerProfile.email,
        address: chosen.address,
        area: chosen.area,
        addresses: nextAddresses,
      });
      onProfileUpdated(updated);
      onToast(`Default address set to ${chosen.label}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update default address.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRemoveAddress = async (addrId: string) => {
    if (!customerUser || !customerProfile) return;
    setSavingProfile(true);
    try {
      const remaining = customerProfile.addresses.filter((a) => a.id !== addrId);
      const updated = await saveCustomerProfileInFirestore(customerUser.uid, customerProfile, {
        name: customerProfile.name,
        phone: customerProfile.phone,
        email: customerProfile.email,
        address: remaining[0]?.address || '',
        area: remaining[0]?.area || 'Canal Gardens',
        addresses: remaining,
      });
      onProfileUpdated(updated);
      onToast('Address removed.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove address.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    if (!currPwd) {
      setPwdError('Please enter your current password.');
      return;
    }
    if (nextPwd.length < 6 || nextPwd.length > 128) {
      setPwdError('New password must be at least 6 characters long.');
      return;
    }
    setSavingPwd(true);
    try {
      await updateCustomerPassword(currPwd, nextPwd);
      setCurrPwd('');
      setNextPwd('');
      setPwdError('');
      setPwdOpen(false);
      onToast('Password updated!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update password.';
      setPwdError(msg);
      onToast(msg);
    } finally {
      setSavingPwd(false);
    }
  };

  const handleLogout = async () => {
    await logoutCustomer();
    onToast('Logged out.');
  };

  // Logged-In Customer Account View
  if (customerUser && customerProfile) {
    const hasPasswordProvider = customerUser.providerData?.some(
      (p) => p.providerId === 'password'
    );
    const displayLoginMethod =
      customerProfile.authMethod === 'google'
        ? 'Google'
        : customerProfile.authMethod === 'phone' || isSyntheticPhoneEmail(customerUser.email)
        ? 'Phone + Password'
        : 'Email + Password';

    return (
      <div className="page-enter py-gutter-md lg:py-section-sm">
        <div className="max-w-5xl mx-auto px-page-margin lg:px-gutter-xl flex flex-col gap-gutter-lg">
          {/* Header Card */}
          <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-primary uppercase">
                My Account · {displayLoginMethod}
              </span>
              <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-secondary uppercase">
                {customerProfile.name}
              </h1>
              <p className="font-body text-body-md text-outline">
                {customerProfile.phone || 'No phone saved yet'}
                {customerProfile.email ? ` · ${customerProfile.email}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBrowseMenu}
                className="btn-proto bg-primary text-on-primary font-label text-label-lg px-5 py-2.5 rounded-full cursor-pointer hover:bg-flame-yellow"
              >
                Order Food
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-5 py-2.5 rounded-full bg-fire-red text-on-fire-red font-label text-label-lg cursor-pointer hover:opacity-90"
              >
                Logout
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            {/* Saved Details & Addresses */}
            <div className="lg:col-span-6 flex flex-col gap-gutter-md">
              <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-lg shadow-md flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-md text-secondary uppercase">
                    Saved Contact Details
                  </h2>
                  {!editingDetails && (
                    <button
                      type="button"
                      onClick={startEditingDetails}
                      className="px-3.5 py-1 rounded-full bg-surface-container text-secondary font-label text-label-sm hover:bg-cream-gold cursor-pointer"
                    >
                      Edit Details
                    </button>
                  )}
                </div>

                {editingDetails ? (
                  <form onSubmit={handleSaveDetails} className="flex flex-col gap-2.5">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Full Name"
                      required
                      className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
                    />
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Phone Number (e.g. 0300 1234567)"
                      required
                      className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
                    />
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="Email (optional)"
                      className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
                    />
                    {detailsError && (
                      <p role="alert" className="font-label text-label-sm text-error">
                        {detailsError}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="px-5 py-2 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                      >
                        {savingProfile ? 'Saving...' : 'Save Changes'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDetails(false)}
                        className="px-4 py-2 rounded-full bg-surface-container text-secondary font-label text-label-sm cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="font-body text-body-md text-secondary flex flex-col gap-1">
                    <p>
                      <span className="text-outline">Name:</span> {customerProfile.name}
                    </p>
                    <p>
                      <span className="text-outline">Phone:</span>{' '}
                      {customerProfile.phone || 'Not added yet'}
                    </p>
                    {customerProfile.email && (
                      <p>
                        <span className="text-outline">Email:</span> {customerProfile.email}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Saved Addresses */}
              <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-lg shadow-md flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-md text-secondary uppercase">
                    Saved Delivery Addresses
                  </h2>
                  {customerProfile.addresses.length < 10 && !addingAddr && (
                    <button
                      type="button"
                      onClick={() => setAddingAddr(true)}
                      className="px-3.5 py-1 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer hover:bg-flame-yellow"
                    >
                      + Add Address
                    </button>
                  )}
                </div>

                {customerProfile.addresses.length === 0 ? (
                  <p className="font-body text-body-md text-outline">
                    No saved addresses yet. Add one below for 1-click checkout.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {customerProfile.addresses.map((addr) => (
                      <div
                        key={addr.id}
                        className={`rounded-xl p-3 border flex flex-col gap-1.5 ${
                          addr.isDefault
                            ? 'border-primary bg-surface-container/60'
                            : 'border-outline-subtle bg-surface'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-title text-title-md text-secondary">
                              {addr.label}
                            </span>
                            {addr.isDefault && (
                              <span className="px-2.5 py-0.5 rounded-full bg-success text-on-success font-label text-label-sm">
                                Default
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {!addr.isDefault && (
                              <button
                                type="button"
                                disabled={savingProfile}
                                onClick={() => handleSetDefaultAddress(addr.id)}
                                className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={savingProfile}
                              onClick={() => handleRemoveAddress(addr.id)}
                              className="font-label text-label-sm text-fire-red hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                        <p className="font-body text-body-md text-outline">
                          {addr.address} · {addr.area}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {addingAddr && (
                  <form
                    onSubmit={handleAddAddress}
                    className="rounded-xl bg-surface-container/50 p-3 flex flex-col gap-2 border border-outline-subtle"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newAddrLabel}
                        onChange={(e) => setNewAddrLabel(e.target.value)}
                        placeholder="Label (Home / Work)"
                        required
                        className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                      />
                      <select
                        value={newAddrArea}
                        onChange={(e) =>
                          setNewAddrArea(e.target.value as 'Canal Gardens' | 'Other Area')
                        }
                        aria-label="Address Area"
                        className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                      >
                        <option value="Canal Gardens">Canal Gardens</option>
                        <option value="Other Area">Other Area (Lahore)</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={newAddrText}
                      onChange={(e) => setNewAddrText(e.target.value)}
                      placeholder="Full Street / House / Block Address"
                      required
                      className="rounded-lg border border-outline-subtle bg-surface px-3 py-2 text-on-surface"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="px-4 py-1.5 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                      >
                        Save Address
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingAddr(false)}
                        className="px-4 py-1.5 rounded-full bg-surface text-secondary font-label text-label-sm cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {hasPasswordProvider && (
                <div className="bg-surface text-on-surface rounded-xl p-gutter-md shadow-md flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-title text-title-md text-secondary">Account Password</span>
                    <button
                      type="button"
                      onClick={() => setPwdOpen((v) => !v)}
                      className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                    >
                      {pwdOpen ? 'Close' : 'Change Password'}
                    </button>
                  </div>
                  {pwdOpen && (
                    <form onSubmit={handlePasswordChangeSubmit} className="flex flex-col gap-2 pt-1">
                      <input
                        type="password"
                        value={currPwd}
                        onChange={(e) => setCurrPwd(e.target.value)}
                        placeholder="Current Password"
                        required
                        className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
                      />
                      <input
                        type="password"
                        value={nextPwd}
                        onChange={(e) => setNextPwd(e.target.value)}
                        placeholder="New Password (min 6 chars)"
                        required
                        className="rounded-lg border border-outline-subtle bg-surface-container/40 px-3 py-2 text-on-surface"
                      />
                      {pwdError && (
                        <p role="alert" className="font-label text-label-sm text-error">
                          {pwdError}
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={savingPwd}
                        className="px-5 py-2 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer w-fit"
                      >
                        {savingPwd ? 'Updating...' : 'Update Password'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* Customer's Own Order History */}
            <div className="lg:col-span-6 bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-lg shadow-md flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-secondary uppercase">
                My Orders ({myOrders.length})
              </h2>
              {myOrders.length === 0 ? (
                <p className="font-body text-body-md text-outline">
                  You haven&apos;t placed any orders while signed in yet.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {myOrders.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-xl border border-outline-subtle p-3 flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-headline text-title-md text-secondary uppercase">
                            #FLV-{o.id}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                              ORDER_STATUS_BADGE[o.status]
                            }`}
                          >
                            {o.status}
                          </span>
                        </div>
                        <span className="font-title text-title-md text-secondary tabular-nums">
                          Rs. {o.total.toLocaleString()}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-secondary">{o.itemsSummary}</p>
                      <p className="font-body text-label-sm text-outline">
                        {o.createdAt} · Cash on Delivery · {o.address}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Customer Login / Sign Up View
  return (
    <div className="page-enter py-section-sm lg:py-section px-page-margin">
      <div className="max-w-md mx-auto bg-surface text-on-surface rounded-xl p-gutter-lg lg:p-gutter-xl shadow-md flex flex-col gap-gutter-md">
        <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-surface-container">
          <button
            type="button"
            onClick={() => {
              setAuthTab('login');
              setAuthError('');
              setAuthNotice('');
            }}
            className={`py-2 rounded-full font-label text-label-lg transition-colors cursor-pointer ${
              authTab === 'login' ? 'bg-primary text-on-primary' : 'text-secondary hover:bg-surface'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('signup');
              setAuthError('');
              setAuthNotice('');
            }}
            className={`py-2 rounded-full font-label text-label-lg transition-colors cursor-pointer ${
              authTab === 'signup'
                ? 'bg-primary text-on-primary'
                : 'text-secondary hover:bg-surface'
            }`}
          >
            Sign Up
          </button>
        </div>

        {authTab === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="flex flex-col gap-gutter-sm">
            <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-secondary uppercase text-center">
              Customer Login
            </h1>

            <input
              type="text"
              value={loginIdentifier}
              onChange={(e) => {
                setLoginIdentifier(e.target.value);
                if (authError) setAuthError('');
              }}
              placeholder="Email or Phone (e.g. 0300 1234567)"
              aria-label="Email or Phone"
              autoComplete="username"
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
            />

            <input
              type="password"
              value={loginPassword}
              onChange={(e) => {
                setLoginPassword(e.target.value);
                if (authError) setAuthError('');
              }}
              placeholder="Password"
              autoComplete="current-password"
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
            />

            <label className="flex items-center gap-2 font-body text-body-md text-secondary cursor-pointer py-1">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span>Remember me (Keep me logged in)</span>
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
              className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-flame-yellow disabled:opacity-60"
            >
              {authBusy ? 'Please wait...' : 'Sign In'}
            </button>

            <div className="text-center">
              <button
                type="button"
                disabled={authBusy}
                onClick={handleForgotPassword}
                className="font-label text-label-sm text-outline hover:text-primary underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSignupSubmit} className="flex flex-col gap-gutter-sm">
            <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-secondary uppercase text-center">
              Create Account
            </h1>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-surface-container">
              <button
                type="button"
                onClick={() => setSignupMethod('phone')}
                className={`py-1.5 rounded-full font-label text-label-sm cursor-pointer ${
                  signupMethod === 'phone'
                    ? 'bg-secondary text-cream-gold'
                    : 'text-secondary hover:bg-surface'
                }`}
              >
                Phone + Password
              </button>
              <button
                type="button"
                onClick={() => setSignupMethod('email')}
                className={`py-1.5 rounded-full font-label text-label-sm cursor-pointer ${
                  signupMethod === 'email'
                    ? 'bg-secondary text-cream-gold'
                    : 'text-secondary hover:bg-surface'
                }`}
              >
                Email + Password
              </button>
            </div>

            <input
              type="text"
              value={signupName}
              onChange={(e) => setSignupName(e.target.value)}
              placeholder="Full Name"
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
            />

            <input
              type="tel"
              value={signupPhone}
              onChange={(e) => setSignupPhone(e.target.value)}
              placeholder="Phone Number (e.g. 0300 1234567)"
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
            />

            <input
              type="email"
              value={signupEmail}
              onChange={(e) => setSignupEmail(e.target.value)}
              placeholder={
                signupMethod === 'phone'
                  ? 'Email (optional — for password reset)'
                  : 'Email Address'
              }
              required={signupMethod === 'email'}
              className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={signupAddress}
                onChange={(e) => setSignupAddress(e.target.value)}
                placeholder="Delivery Address"
                required
                className="sm:col-span-2 rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
              />
              <select
                value={signupArea}
                onChange={(e) =>
                  setSignupArea(e.target.value as 'Canal Gardens' | 'Other Area')
                }
                aria-label="Area"
                className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface"
              >
                <option value="Canal Gardens">Canal Gardens</option>
                <option value="Other Area">Other Area</option>
              </select>
            </div>

            <input
              type="password"
              value={signupPassword}
              onChange={(e) => setSignupPassword(e.target.value)}
              placeholder="Create Password (min 6 chars)"
              autoComplete="new-password"
              required
              className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
            />

            <label className="flex items-center gap-2 font-body text-body-md text-secondary cursor-pointer py-1">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span>Remember me (Keep me logged in)</span>
            </label>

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
              disabled={authBusy}
              className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-flame-yellow disabled:opacity-60"
            >
              {authBusy ? 'Creating account...' : 'Create Account'}
            </button>
          </form>
        )}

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

        <div className="border-t border-outline-subtle pt-gutter-sm flex flex-col gap-2 text-center">
          <button
            type="button"
            onClick={onEnterAdminLogin}
            className="btn-proto w-full bg-secondary text-cream-gold font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-chocolate-dark"
          >
            Shop Owner? Open Admin Panel →
          </button>
        </div>
      </div>
    </div>
  );
};
