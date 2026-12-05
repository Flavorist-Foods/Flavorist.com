import React, { useState } from 'react';
import { CatalogItem, CategoryRecord, FilterCategory } from '../types';
import { IMAGES, getDisplayPrice, isItemVisibleToCustomers } from '../store/catalog';
import { FoodImage } from './FoodImage';

interface MenuPageProps {
  catalog: CatalogItem[];
  categories: CategoryRecord[];
  activeCategory: FilterCategory;
  onSelectCategory: (cat: FilterCategory) => void;
  onOpenProduct: (itemName: string) => void;
}

export const MenuPage: React.FC<MenuPageProps> = ({
  catalog,
  categories,
  activeCategory,
  onSelectCategory,
  onOpenProduct,
}) => {
  const [flyersOpen, setFlyersOpen] = useState(false);

  const visibleItems = catalog.filter((item) => isItemVisibleToCustomers(item));
  const filteredItems =
    activeCategory === 'all'
      ? visibleItems
      : activeCategory === 'deals'
      ? visibleItems.filter((item) => item.cat === 'deals' || item.isDeal)
      : visibleItems.filter((item) => item.cat === activeCategory);

  const filterTabs: Array<{ id: string; name: string }> = [
    { id: 'all', name: 'All' },
    ...categories.map((c) => ({ id: c.id, name: c.name })),
  ];

  return (
    <div className="page-enter py-gutter-md lg:py-section-sm">
      <div className="max-w-7xl mx-auto px-page-margin lg:px-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <span className="font-script text-script-md text-cream-gold hidden sm:block">Explore</span>
            <h1 className="font-headline text-headline-xl-mobile lg:text-headline-xl text-cream-gold lg:text-on-secondary uppercase">
              Full Menu
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5 lg:gap-2" role="tablist" aria-label="Menu categories">
              {filterTabs.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onSelectCategory(cat.id)}
                    className={`px-3 lg:px-4 py-1.5 lg:py-2 rounded-full font-label text-label-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-primary text-on-primary'
                        : 'bg-chocolate-dark text-on-secondary hover:bg-primary/20'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setFlyersOpen(true)}
              className="px-3.5 py-1.5 lg:py-2 rounded-full border border-cream-gold/50 text-cream-gold hover:bg-cream-gold hover:text-secondary font-label text-label-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Menu Flyers
            </button>
          </div>
        </div>

        {/* Mobile compact list cards & Desktop 3-column grid */}
        {filteredItems.length === 0 ? (
          <div className="bg-surface text-on-surface rounded-xl p-gutter-xl text-center shadow-md">
            <p className="font-body text-body-lg text-outline">
              No items available in this category right now.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm sm:gap-gutter-lg">
            {filteredItems.map((item) => {
              const priceLabel = getDisplayPrice(item);
              const hasSizes = item.prices.base === undefined;
              const isOutOfStock = item.status === 'out_of_stock';
              const ctaLabel = isOutOfStock
                ? 'Out of Stock'
                : item.isDeal
                ? 'View Deal →'
                : hasSizes
                ? 'Select Size →'
                : 'Select →';
              const mobileCta = isOutOfStock
                ? 'Out'
                : item.isDeal
                ? 'Deal'
                : hasSizes
                ? 'Size'
                : 'Select';

              return (
                <article
                  key={item.id}
                  onClick={() => onOpenProduct(item.name)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenProduct(item.name);
                    }
                  }}
                  className={`card-proto cursor-pointer bg-surface text-on-surface rounded-xl overflow-hidden shadow-md grid grid-cols-12 sm:flex sm:flex-col sm:justify-between focus-visible:outline-2 focus-visible:outline-primary ${
                    isOutOfStock ? 'opacity-80' : ''
                  }`}
                >
                  <div className="col-span-4 h-24 sm:h-auto sm:aspect-[4/3] overflow-hidden img-skeleton">
                    <FoodImage
                      src={item.img}
                      alt={item.name}
                      width={480}
                      height={358}
                      className="card-zoom w-full h-full object-cover"
                    />
                  </div>
                  <div className="col-span-8 p-3 sm:p-gutter-md flex sm:flex-col justify-between items-center sm:items-stretch gap-2 flex-1 min-w-0">
                    <div className="flex flex-col gap-1 min-w-0">
                      <h2 className="font-headline text-headline-md text-secondary uppercase leading-tight">
                        {item.name}
                      </h2>
                      <p className="hidden sm:block font-body text-body-md text-outline">{item.desc}</p>
                      <span className="sm:hidden font-title text-title-md text-outline tabular-nums">
                        {priceLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between sm:pt-2 shrink-0">
                      <span className="hidden sm:inline font-title text-title-lg text-secondary tabular-nums">
                        {priceLabel}
                      </span>
                      <span
                        className={`sm:hidden px-3 py-1 rounded-full font-label text-label-sm whitespace-nowrap ${
                          isOutOfStock
                            ? 'bg-surface-container text-outline'
                            : 'bg-primary text-on-primary'
                        }`}
                      >
                        {mobileCta}
                      </span>
                      <span
                        className={`hidden sm:inline font-label text-label-sm px-4 py-1.5 rounded-full whitespace-nowrap ${
                          isOutOfStock
                            ? 'bg-surface-container text-outline'
                            : 'bg-primary text-on-primary'
                        }`}
                      >
                        {ctaLabel}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Official Printed Menu Flyers Modal */}
      {flyersOpen && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/85 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="flyers-modal-title"
          onClick={() => setFlyersOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl max-w-5xl w-full max-h-[90vh] overflow-y-auto shadow-md flex flex-col gap-gutter-md my-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="flyers-modal-title" className="font-headline text-headline-md lg:text-headline-lg text-secondary uppercase">
                Flavorist Official Menu Flyers
              </h2>
              <button
                type="button"
                onClick={() => setFlyersOpen(false)}
                className="px-4 py-1.5 rounded-full bg-secondary text-on-secondary font-label text-label-sm cursor-pointer hover:bg-primary hover:text-on-primary"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <div className="rounded-xl overflow-hidden border border-outline-subtle bg-surface-container">
                <FoodImage
                  src={IMAGES.menuFlyer}
                  alt="Flavorist Burgers, Shawarma & Fried Items Menu Flyer"
                  width={560}
                  height={804}
                  loading="lazy"
                  className="w-full h-auto object-contain"
                />
              </div>
              <div className="rounded-xl overflow-hidden border border-outline-subtle bg-surface-container">
                <FoodImage
                  src={IMAGES.pizzaFlyer}
                  alt="Flavorist Pizza Flavors Menu Flyer"
                  width={600}
                  height={804}
                  loading="lazy"
                  className="w-full h-auto object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
