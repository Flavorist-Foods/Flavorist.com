import React, { useState } from 'react';
import { CartItem, OrderRecord } from '../types';

interface CheckoutPageProps {
  cart: CartItem[];
  promoApplied: boolean;
  freeDelivery: boolean;
  storeAddress: string;
  onBrowseMenu: () => void;
  onPlaceOrder: (orderInput: Omit<OrderRecord, 'id' | 'status' | 'createdAt'>) => void;
}

const PAYMENT_OPTIONS = ['Cash on Delivery', 'Credit / Debit Card', 'Online Payment'];

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  cart,
  promoApplied,
  freeDelivery,
  storeAddress,
  onBrowseMenu,
  onPlaceOrder,
}) => {
  const [mode, setMode] = useState<'delivery' | 'pickup'>('delivery');
  const [customerName, setCustomerName] = useState('Usman Raza');
  const [phone, setPhone] = useState('0301 4455667');
  const [address, setAddress] = useState('House 42, Street 4, AA Block, Canal Gardens');
  const [area, setArea] = useState<'Canal Gardens' | 'Other Area'>('Canal Gardens');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash on Delivery');
  const [formError, setFormError] = useState('');

  const subtotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);
  const discount = promoApplied ? Math.round(subtotal * 0.1) : 0;
  const total = subtotal - discount;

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

    onPlaceOrder({
      customerName: customerName.trim(),
      phone: phone.trim(),
      address:
        mode === 'pickup'
          ? `Pickup at ${storeAddress}`
          : `${address.trim()}${notes.trim() ? ` (${notes.trim()})` : ''}`,
      area,
      mode,
      paymentMethod,
      itemsSummary,
      total,
    });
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
              placeholder="Phone / WhatsApp"
              className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
            />
          </div>

          {mode === 'delivery' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Address"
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
                placeholder="Delivery Notes"
                className="md:col-span-3 rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
              />
            </div>
          )}

          <div className="flex flex-col gap-2 pt-2">
            <span className="font-label text-label-sm text-secondary uppercase">Payment Method</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              {PAYMENT_OPTIONS.map((option) => {
                const selected = paymentMethod === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setPaymentMethod(option)}
                    className={`p-3 rounded-xl font-label text-label-sm text-secondary cursor-pointer transition-colors ${
                      selected
                        ? 'border-2 border-primary bg-surface-container'
                        : 'border border-outline-subtle bg-surface hover:bg-surface-container/40'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          {formError && (
            <p className="font-label text-label-sm text-error">{formError}</p>
          )}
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
            {promoApplied && (
              <div className="flex justify-between text-success">
                <span>Promo (10%)</span>
                <span className="tabular-nums">-Rs. {discount.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-outline">
                {freeDelivery ? 'Delivery Fee (Free Home Delivery)' : 'Delivery Fee'}
              </span>
              <strong className="text-success font-label">
                {freeDelivery ? 'FREE' : 'Standard'}
              </strong>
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
            Place Order →
          </button>
        </aside>
      </form>
    </div>
  );
};
