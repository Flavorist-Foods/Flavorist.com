import React, { useState } from 'react';
import { CartItem } from '../types';
import { FoodImage } from './FoodImage';

interface CartPageProps {
  cart: CartItem[];
  promoApplied: boolean;
  freeDelivery: boolean;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onApplyPromo: (code: string) => boolean;
  onBrowseMenu: () => void;
  onCheckout: () => void;
}

export const CartPage: React.FC<CartPageProps> = ({
  cart,
  promoApplied,
  freeDelivery,
  onUpdateQty,
  onRemoveItem,
  onApplyPromo,
  onBrowseMenu,
  onCheckout,
}) => {
  const [promoCode, setPromoCode] = useState('');
  const [promoStatus, setPromoStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(
    promoApplied ? { type: 'success', text: 'Promo FLAVOR10 applied (10% off)!' } : null
  );

  const subtotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);
  const discount = promoApplied ? Math.round(subtotal * 0.1) : 0;
  const total = subtotal - discount;

  const handlePromoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = onApplyPromo(promoCode.trim());
    if (ok) {
      setPromoStatus({ type: 'success', text: 'Promo FLAVOR10 applied (10% off)!' });
    } else {
      setPromoStatus({ type: 'error', text: 'Invalid code. Try FLAVOR10 for 10% off.' });
    }
  };

  return (
    <div className="page-enter py-gutter-md lg:py-section-sm">
      <div className="max-w-6xl mx-auto px-page-margin lg:px-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg lg:gap-gutter-xl items-start">
        <div className="lg:col-span-8 bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md flex flex-col gap-gutter-md">
          <h1 className="font-headline text-headline-xl-mobile lg:text-headline-xl text-secondary uppercase">
            Your Cart
          </h1>

          {cart.length === 0 ? (
            <div className="py-8 text-center flex flex-col items-center gap-gutter-md">
              <p className="font-body text-body-lg text-outline">Your cart is currently empty.</p>
              <button
                type="button"
                onClick={onBrowseMenu}
                className="btn-proto bg-primary text-on-primary font-label text-label-lg px-gutter-xl py-3 rounded-full shadow-md cursor-pointer"
              >
                Browse Menu
              </button>
            </div>
          ) : (
            <>
              <div className="divide-y divide-outline-subtle">
                {cart.map((item) => {
                  const sizeLabel = item.size ? ` (${item.size})` : '';
                  return (
                    <div
                      key={item.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-16 rounded-lg overflow-hidden img-skeleton shrink-0">
                          <FoodImage
                            src={item.img}
                            alt={item.name}
                            width={64}
                            height={64}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <p className="font-title text-title-md text-secondary">
                            {item.name}
                            {sizeLabel}
                          </p>
                          <p className="font-body text-body-md text-outline">
                            {item.extras.length > 0 ? item.extras.join(', ') : 'Standard'} · Rs.{' '}
                            {item.price.toLocaleString()} × {item.qty} ={' '}
                            <strong className="text-secondary tabular-nums">
                              Rs. {(item.price * item.qty).toLocaleString()}
                            </strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        <div className="inline-flex items-center gap-2 bg-surface-container rounded-full px-2 py-1">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, -1)}
                            aria-label={`Decrease ${item.name} quantity`}
                            className="w-7 h-7 rounded-full bg-surface text-secondary font-title cursor-pointer hover:bg-cream-gold"
                          >
                            -
                          </button>
                          <span className="font-title text-secondary tabular-nums min-w-5 text-center">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, 1)}
                            aria-label={`Increase ${item.name} quantity`}
                            className="w-7 h-7 rounded-full bg-surface text-secondary font-title cursor-pointer hover:bg-cream-gold"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          className="text-fire-red font-label text-label-sm hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handlePromoSubmit} className="flex items-center gap-gutter-sm pt-gutter-sm">
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Promo code (try FLAVOR10)"
                  className="flex-1 rounded-full border border-outline-subtle bg-surface-container/60 text-on-surface px-4 py-2.5 font-body text-body-md focus:outline-2 focus:outline-primary"
                />
                <button
                  type="submit"
                  className="btn-proto bg-secondary text-on-secondary font-label text-label-lg px-6 py-2.5 rounded-full cursor-pointer whitespace-nowrap"
                >
                  Apply
                </button>
              </form>
              {promoStatus && (
                <p
                  className={`font-label text-label-sm ${
                    promoStatus.type === 'success' ? 'text-success' : 'text-error'
                  }`}
                >
                  {promoStatus.text}
                </p>
              )}
            </>
          )}
        </div>

        <aside className="lg:col-span-4 bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md border-2 border-primary flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-secondary uppercase">
            Order Summary
          </h2>
          <div className="flex flex-col gap-2 font-body text-body-md">
            <div className="flex justify-between">
              <span className="text-outline">Subtotal</span>
              <span className="tabular-nums">Rs. {subtotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-outline">
                {freeDelivery ? 'Free Home Delivery' : 'Home Delivery'}
              </span>
              <span className="text-success font-label shrink-0">
                {freeDelivery ? 'FREE' : 'Standard'}
              </span>
            </div>
            {promoApplied && (
              <div className="flex justify-between text-success">
                <span>Promo (10%)</span>
                <span className="tabular-nums">-Rs. {discount.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-outline-subtle pt-2 font-title text-title-lg text-secondary">
              <span>Total</span>
              <span className="tabular-nums">Rs. {total.toLocaleString()}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={onCheckout}
            className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3.5 rounded-full shadow-md hover:bg-flame-yellow disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            Proceed to Checkout →
          </button>
        </aside>
      </div>
    </div>
  );
};
