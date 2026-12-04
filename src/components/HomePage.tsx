import React, { useEffect, useRef, useState } from 'react';
import { CatalogItem, CustomerPage, FilterCategory, SiteSettings } from '../types';
import {
  CUSTOMER_REVIEWS,
  HERO_SLIDES,
  POPULAR_ITEM_NAMES,
  getDisplayPrice,
  isDealActiveNow,
  isItemVisibleToCustomers,
} from '../store/catalog';
import { FoodImage } from './FoodImage';

interface HomePageProps {
  catalog: CatalogItem[];
  settings: SiteSettings;
  onNavigate: (page: CustomerPage, subcat?: FilterCategory) => void;
  onOpenProduct: (itemName: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  catalog,
  settings,
  onNavigate,
  onOpenProduct,
}) => {
  const [heroIdx, setHeroIdx] = useState(0);
  const [deferredSlidesReady, setDeferredSlidesReady] = useState(false);
  const [revIdx, setRevIdx] = useState(0);
  const popularSliderRef = useRef<HTMLDivElement>(null);

  const heroSlides = HERO_SLIDES.map((slide, idx) => {
    const matched = catalog.find((item) => item.name === slide.itemName);
    const src =
      idx === 0 && settings.heroBannerUrl
        ? settings.heroBannerUrl
        : slide.keepOwnImage
        ? slide.src
        : matched?.img || slide.src;
    return { ...slide, src };
  });

  useEffect(() => {
    const heroTimer = window.setInterval(() => {
      setDeferredSlidesReady(true);
      setHeroIdx((prev) => (prev + 1) % heroSlides.length);
    }, 4000);
    return () => window.clearInterval(heroTimer);
  }, [heroSlides.length]);

  useEffect(() => {
    const revTimer = window.setInterval(() => {
      setRevIdx((prev) => (prev + 1) % CUSTOMER_REVIEWS.length);
    }, 4500);
    return () => window.clearInterval(revTimer);
  }, []);

  const dealItems = catalog.filter((item) => isDealActiveNow(item));
  const popularItems = POPULAR_ITEM_NAMES.map((name) =>
    catalog.find((item) => item.name === name && isItemVisibleToCustomers(item))
  ).filter((item): item is CatalogItem => Boolean(item));

  const scrollPopular = (offset: number) => {
    popularSliderRef.current?.scrollBy({ left: offset, behavior: 'smooth' });
  };

  const activeReview = CUSTOMER_REVIEWS[revIdx];

  return (
    <div className="page-enter">
      {/* Hero Banner with Auto-Playing Slider (4s) */}
      <section className="relative bg-secondary text-on-secondary overflow-hidden py-section-sm lg:py-section">
        <div className="max-w-7xl mx-auto px-page-margin lg:px-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg lg:gap-gutter-xl items-center">
          <div className="lg:col-span-6 flex flex-col items-start gap-gutter-md lg:gap-gutter-lg">
            <span className="inline-flex items-center gap-gutter-xs px-3 lg:px-4 py-1 lg:py-1.5 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm uppercase shadow-sm">
              <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 7c0-1.1-.9-2-2-2h-3v2h3v2.65L13.52 14H10V9H6c-2.21 0-4 1.79-4 4v3h2c0 1.66 1.34 3 3 3s3-1.34 3-3h4.48L19 10.35V7zM7 17c-.55 0-1-.45-1-1h2c0 .55-.45 1-1 1zm12-4c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zm0 4c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z" />
              </svg>
              <span>{settings.freeDelivery ? 'Free Home Delivery' : 'Fast Home Delivery'}</span>
            </span>

            <div className="flex flex-col gap-gutter-xs lg:gap-gutter-sm">
              <h1 className="font-script text-script-lg-mobile lg:text-script-lg text-cream-gold">
                Savor the Taste
              </h1>
              <p className="font-headline text-headline-md lg:text-headline-lg text-on-secondary uppercase">
                Fast, Fresh &amp; Delicious...
              </p>
            </div>

            <p className="font-body text-body-md lg:text-body-lg text-surface-container-high max-w-prose">
              Order Now: {settings.phone1}
              {settings.phone2 ? ` · ${settings.phone2}` : ''} · {settings.address} ·{' '}
              {settings.openingHours}.
            </p>

            <div className="w-full lg:w-auto grid grid-cols-2 lg:flex lg:flex-wrap items-center gap-gutter-sm lg:gap-gutter-md">
              <button
                type="button"
                onClick={() => onNavigate('menu', 'all')}
                className="btn-proto inline-flex items-center justify-center gap-gutter-sm bg-primary text-on-primary font-label text-label-lg px-gutter-lg lg:px-gutter-xl py-3 lg:py-3.5 rounded-full shadow-sm hover:bg-flame-yellow cursor-pointer whitespace-nowrap"
              >
                <svg className="w-5 h-5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z" />
                </svg>
                <span>Order Now</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('menu', 'all')}
                className="btn-proto inline-flex items-center justify-center gap-gutter-sm bg-surface text-on-surface font-label text-label-lg px-gutter-lg lg:px-gutter-xl py-3 lg:py-3.5 rounded-full shadow-sm hover:bg-cream-gold cursor-pointer whitespace-nowrap"
              >
                <span>View Menu</span>
              </button>
            </div>
          </div>

          {/* Hero Slider (Slide 1 loads immediately; Slides 2-4 load afterwards) */}
          <div className="lg:col-span-6 relative">
            <div className="relative rounded-xl overflow-hidden shadow-md border-2 border-primary/40 bg-chocolate-dark aspect-[4/3]">
              <div
                className="flex h-full transition-transform duration-500 ease-out"
                style={{ transform: `translateX(-${heroIdx * 100}%)` }}
              >
                {heroSlides.map((slide, idx) => (
                  <button
                    key={slide.alt}
                    type="button"
                    onClick={() => onOpenProduct(slide.itemName)}
                    className="w-full h-full shrink-0 block cursor-pointer focus-visible:outline-none"
                    aria-label={`View ${slide.alt}`}
                  >
                    <FoodImage
                      src={slide.src}
                      alt={slide.alt}
                      width={640}
                      height={478}
                      eager={idx === 0 || deferredSlidesReady}
                      deferred={idx > 0 && !deferredSlidesReady}
                      fetchPriority={idx === 0 ? 'high' : 'low'}
                      darkSkeleton
                      onLoadComplete={idx === 0 ? () => setDeferredSlidesReady(true) : undefined}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setDeferredSlidesReady(true);
                  setHeroIdx((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);
                }}
                aria-label="Previous slide"
                className="btn-proto absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-chocolate-dark/85 text-cream-gold flex items-center justify-center cursor-pointer"
              >
                <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDeferredSlidesReady(true);
                  setHeroIdx((prev) => (prev + 1) % heroSlides.length);
                }}
                aria-label="Next slide"
                className="btn-proto absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-chocolate-dark/85 text-cream-gold flex items-center justify-center cursor-pointer"
              >
                <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
                </svg>
              </button>

              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2">
                {heroSlides.map((slide, idx) => (
                  <button
                    key={slide.alt}
                    type="button"
                    onClick={() => {
                      setDeferredSlidesReady(true);
                      setHeroIdx(idx);
                    }}
                    aria-label={`Slide ${idx + 1}`}
                    className={`w-3 h-3 rounded-full transition-colors cursor-pointer ${
                      idx === heroIdx ? 'bg-primary' : 'bg-surface/60 hover:bg-surface'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Deals Horizontal Carousel (Orange Band) */}
      {dealItems.length > 0 && (
        <section className="bg-primary text-on-primary py-section-sm lg:py-section">
          <div className="max-w-7xl mx-auto px-page-margin lg:px-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-script text-script-md text-secondary">Hot Combo</span>
                <h2 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-on-primary uppercase">
                  Special Deal
                </h2>
              </div>
            </div>

            <div className="flex gap-gutter-md lg:gap-gutter-lg overflow-x-auto pb-2 scroll-smooth">
              {dealItems.map((deal) => (
                <article
                  key={deal.id}
                  onClick={() => onOpenProduct(deal.name)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenProduct(deal.name);
                    }
                  }}
                  className="card-proto cursor-pointer min-w-[280px] max-w-md w-full bg-surface text-on-surface rounded-xl overflow-hidden shadow-md ring-4 ring-flame-yellow focus-visible:outline-2 focus-visible:outline-secondary"
                >
                  <div className="aspect-[4/3] overflow-hidden img-skeleton">
                    <FoodImage
                      src={deal.img}
                      alt={deal.name}
                      width={480}
                      height={358}
                      className="card-zoom w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-gutter-md lg:p-gutter-lg flex flex-col gap-2">
                    <h3 className="font-headline text-headline-md text-secondary uppercase">{deal.name}</h3>
                    <p className="font-body text-body-md text-outline">{deal.desc}</p>
                    <div className="flex items-center justify-between pt-2">
                      <span className="font-title text-title-lg text-secondary tabular-nums">
                        {getDisplayPrice(deal)}
                      </span>
                      <span className="bg-primary text-on-primary font-label text-label-sm px-4 py-1.5 rounded-full whitespace-nowrap">
                        View Deal →
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Popular Items Horizontal Slider (Chocolate Band) */}
      <section className="bg-secondary text-on-secondary py-section-sm lg:py-section">
        <div className="max-w-7xl mx-auto px-page-margin lg:px-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="font-script text-script-md text-cream-gold">Crowd Favorites</span>
              <h2 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-on-secondary uppercase">
                Popular Items
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => scrollPopular(-360)}
                aria-label="Scroll popular left"
                className="btn-proto w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center cursor-pointer"
              >
                <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => scrollPopular(360)}
                aria-label="Scroll popular right"
                className="btn-proto w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center cursor-pointer"
              >
                <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
                </svg>
              </button>
            </div>
          </div>

          <div
            ref={popularSliderRef}
            className="flex gap-gutter-md lg:gap-gutter-lg overflow-x-auto pb-2 scroll-smooth"
          >
            {popularItems.map((item) => (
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
                className="card-proto cursor-pointer min-w-[260px] sm:min-w-[300px] bg-surface text-on-surface rounded-xl overflow-hidden shadow-md focus-visible:outline-2 focus-visible:outline-primary"
              >
                <div className="aspect-[4/3] overflow-hidden img-skeleton">
                  <FoodImage
                    src={item.img}
                    alt={item.name}
                    width={480}
                    height={358}
                    className="card-zoom w-full h-full object-cover"
                  />
                </div>
                <div className="p-gutter-md flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-headline text-headline-md text-secondary uppercase">{item.name}</h3>
                    <span className="font-title text-title-md text-outline tabular-nums">
                      {getDisplayPrice(item)}
                    </span>
                  </div>
                  <span
                    className={`font-label text-label-sm px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 ${
                      item.status === 'out_of_stock'
                        ? 'bg-surface-container text-outline'
                        : 'bg-primary text-on-primary'
                    }`}
                  >
                    {item.status === 'out_of_stock' ? 'Out of Stock' : 'Select'}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Auto-Sliding Customer Reviews Carousel (Orange Band) */}
      <section className="bg-primary text-on-primary py-section-sm lg:py-section">
        <div className="max-w-4xl mx-auto px-page-margin lg:px-gutter-xl text-center flex flex-col items-center gap-gutter-lg">
          <div>
            <span className="font-script text-script-md text-secondary">Local Love</span>
            <h2 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-on-primary uppercase">
              What Lahore Says
            </h2>
          </div>

          <div className="w-full bg-surface text-on-surface rounded-xl p-gutter-lg lg:p-gutter-xl shadow-md min-h-[160px] flex flex-col justify-center gap-gutter-sm">
            <p className="font-body text-body-lg text-on-surface">{activeReview.quote}</p>
            <p className="font-label text-label-sm text-outline uppercase">{activeReview.author}</p>
            <div className="flex items-center justify-center gap-2 pt-2">
              {CUSTOMER_REVIEWS.map((rev, idx) => (
                <button
                  key={rev.author}
                  type="button"
                  onClick={() => setRevIdx(idx)}
                  aria-label={`Review ${idx + 1}`}
                  className={`w-2.5 h-2.5 rounded-full transition-colors cursor-pointer ${
                    idx === revIdx ? 'bg-primary' : 'bg-outline-subtle hover:bg-outline'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
