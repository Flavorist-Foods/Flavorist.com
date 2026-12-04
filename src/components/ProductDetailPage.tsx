import React, { useEffect, useState } from 'react';
import { CatalogItem, SizeKey } from '../types';
import { PIZZA_THUMBS } from '../store/catalog';
import { FoodImage } from './FoodImage';

interface ProductDetailPageProps {
  product: CatalogItem;
  onBackToMenu: () => void;
  onAddToCart: (item: CatalogItem, sizeLabel: string, extras: string[], unitPrice: number, qty: number) => void;
}

const SIZE_LABELS: Record<SizeKey, string> = {
  S: 'Small',
  M: 'Medium',
  L: 'Large',
};

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  onBackToMenu,
  onAddToCart,
}) => {
  const hasSizes = product.prices.base === undefined;
  const isPizza = product.cat === 'pizza';
  const isDeal = Boolean(product.isDeal);
  const hideExtras = isDeal || product.name === 'Garlic Mayo / Thousand Dip';

  const getDefaultSize = (): SizeKey => {
    if (product.prices.S !== undefined) return 'S';
    if (product.prices.M !== undefined) return 'M';
    return 'L';
  };

  const [selectedImg, setSelectedImg] = useState(product.img);
  const [size, setSize] = useState<SizeKey>(getDefaultSize);
  const [dipChecked, setDipChecked] = useState(false);
  const [qty, setQty] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  useEffect(() => {
    setSelectedImg(product.img);
    setSize(
      product.prices.S !== undefined ? 'S' : product.prices.M !== undefined ? 'M' : 'L'
    );
    setDipChecked(false);
    setQty(1);
    setAddedFeedback(false);
  }, [product]);

  const basePrice = hasSizes
    ? (product.prices[size] ?? product.prices.M ?? product.prices.L ?? 0)
    : (product.prices.base ?? 0);

  const extraCost = !hideExtras && dipChecked ? 50 : 0;
  const unitPrice = basePrice + extraCost;
  const totalPrice = unitPrice * qty;

  const availableSizes = (['S', 'M', 'L'] as SizeKey[]).filter(
    (k) => product.prices[k] !== undefined
  );

  const handleAdd = () => {
    const sizeLabel = hasSizes ? SIZE_LABELS[size] : '';
    const extras = !hideExtras && dipChecked ? ['Garlic Mayo / Thousand Dip'] : [];
    onAddToCart(product, sizeLabel, extras, unitPrice, qty);
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1100);
  };

  return (
    <div className="page-enter py-gutter-md lg:py-section-sm">
      <div className="max-w-6xl mx-auto px-page-margin lg:px-gutter-xl">
        <button
          type="button"
          onClick={onBackToMenu}
          className="inline-flex items-center gap-1 font-label text-label-lg text-cream-gold hover:text-primary mb-gutter-md cursor-pointer"
        >
          <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
          </svg>
          <span>Back to Menu</span>
        </button>

        <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-xl">
          {/* Left: Gallery + Thumbnails */}
          <div className="lg:col-span-6 flex flex-col gap-gutter-sm">
            <div className="aspect-[4/3] rounded-xl overflow-hidden bg-surface-container img-skeleton">
              <FoodImage
                src={selectedImg}
                alt={product.name}
                width={640}
                height={478}
                eager
                className="w-full h-full object-cover"
              />
            </div>

            {isPizza && (
              <div className="grid grid-cols-4 gap-gutter-sm">
                {[
                  { src: product.img, alt: product.name },
                  ...PIZZA_THUMBS.filter((t) => t.src !== product.img),
                ]
                  .slice(0, 4)
                  .map((thumb) => {
                    const isActive = selectedImg === thumb.src;
                    return (
                      <button
                        key={thumb.src + thumb.alt}
                        type="button"
                        onClick={() => setSelectedImg(thumb.src)}
                        className={`rounded-lg overflow-hidden aspect-[4/3] img-skeleton cursor-pointer transition-all ${
                          isActive
                            ? 'border-2 border-primary'
                            : 'border border-outline-subtle hover:border-primary/60'
                        }`}
                      >
                        <FoodImage
                          src={thumb.src}
                          alt={thumb.alt}
                          width={160}
                          height={120}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Right: Options & Add to Cart */}
          <div className="lg:col-span-6 flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-2">
              <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-secondary uppercase">
                {product.name}
              </h1>
              <span className="font-title text-title-lg text-secondary tabular-nums shrink-0">
                Rs. {unitPrice.toLocaleString()}
              </span>
            </div>

            <p className="font-body text-body-md text-outline">{product.desc}</p>

            {/* What's Included (Shown ONLY for Deals & Combos) */}
            {isDeal && product.included && product.included.length > 0 && (
              <div className="flex flex-col gap-gutter-xs rounded-xl bg-surface-container p-gutter-md">
                <span className="font-label text-label-sm text-secondary uppercase">What’s Included</span>
                <ul className="list-disc list-inside font-body text-body-md text-secondary flex flex-col gap-1">
                  {product.included.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Segmented S / M / L Selector */}
            {hasSizes && (
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-secondary uppercase">Select Size</span>
                <div
                  className="grid gap-gutter-xs p-1 rounded-full bg-surface-container"
                  style={{ gridTemplateColumns: `repeat(${availableSizes.length}, minmax(0, 1fr))` }}
                >
                  {availableSizes.map((k) => {
                    const active = size === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setSize(k)}
                        className={`py-2 rounded-full font-label text-label-sm transition-colors duration-200 cursor-pointer ${
                          active
                            ? 'bg-primary text-on-primary'
                            : 'text-secondary hover:bg-surface'
                        }`}
                      >
                        {SIZE_LABELS[k]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional Add-On */}
            {!hideExtras && (
              <div className="flex flex-col gap-gutter-xs border-t border-outline-subtle pt-gutter-sm">
                <span className="font-label text-label-sm text-secondary uppercase">Add-On</span>
                <label className="flex items-center gap-2 font-body text-body-md text-secondary cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={dipChecked}
                    onChange={(e) => setDipChecked(e.target.checked)}
                    className="rounded text-primary focus:ring-primary w-4 h-4 accent-primary"
                  />
                  <span>Garlic Mayo / Thousand Dip (+Rs. 50)</span>
                </label>
              </div>
            )}

            {/* Qty & Add to Cart */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-md pt-gutter-sm">
              <div className="inline-flex items-center justify-between sm:justify-start gap-3 bg-surface-container rounded-full px-3 py-1.5">
                <span className="sm:hidden font-label text-label-sm text-secondary uppercase pl-1">
                  Quantity
                </span>
                <div className="inline-flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="w-8 h-8 rounded-full bg-surface text-secondary font-title cursor-pointer hover:bg-cream-gold transition-colors"
                  >
                    -
                  </button>
                  <span className="font-title text-title-md text-secondary tabular-nums min-w-5 text-center">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => q + 1)}
                    aria-label="Increase quantity"
                    className="w-8 h-8 rounded-full bg-primary sm:bg-surface text-on-primary sm:text-secondary font-title cursor-pointer hover:bg-flame-yellow transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={product.status !== 'available'}
                onClick={handleAdd}
                className={`btn-proto flex-1 inline-flex items-center justify-center gap-2 font-label text-label-lg py-3.5 rounded-full shadow-md ${
                  product.status !== 'available'
                    ? 'bg-surface-container text-outline cursor-not-allowed opacity-70'
                    : addedFeedback
                    ? 'bg-success text-on-success cursor-pointer'
                    : 'bg-primary text-on-primary hover:bg-flame-yellow cursor-pointer'
                }`}
              >
                <svg className="w-5 h-5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M11 9h2V6h3V4h-3V1h-2v3H8v2h3v3zm-4 9c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zm10 0c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2zm-9.83-3.25.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.86-7.01L19.42 4h-.01l-1.1 2-2.76 5H8.53L8.4 10.73 6.16 6l-.95-2-.94-2H1v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.13 0-.25-.11-.25-.25z" />
                </svg>
                <span>
                  {product.status === 'out_of_stock'
                    ? 'Out of Stock'
                    : product.status !== 'available'
                    ? 'Currently Unavailable'
                    : addedFeedback
                    ? '✓ Added to Cart!'
                    : `Add to Cart · Rs. ${totalPrice.toLocaleString()}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
