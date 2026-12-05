import React, { useState } from 'react';
import { SiteSettings } from '../types';
import { IMAGES } from '../store/catalog';
import { FoodImage } from './FoodImage';

interface AboutPageProps {
  settings: SiteSettings;
  onExploreMenu: () => void;
  onContactUs: () => void;
}

interface GalleryPhoto {
  src: string;
  title: string;
  caption: string;
}

const SHOP_GALLERY: GalleryPhoto[] = [
  {
    src: IMAGES.deliveryRider,
    title: 'Fast Home Delivery',
    caption: 'Free Home Delivery from Shop 09, AA Block Mkt, Canal Gardens, Lahore',
  },
  {
    src: IMAGES.dishesCollage,
    title: 'Signature Dishes',
    caption: 'Zinger Burgers, Beef Burgers, Shawarma, Loaded Fries & Stuffed Crust Pizzas',
  },
  {
    src: IMAGES.menuFlyer,
    title: 'Burgers, Shawarma & Fried Menu',
    caption: 'Official shop menu card with transparent pricing',
  },
  {
    src: IMAGES.pizzaFlyer,
    title: 'Pizza Menu',
    caption: 'Classic, Regular & Stuffed Crust pizza flavors',
  },
];

export const AboutPage: React.FC<AboutPageProps> = ({ settings, onExploreMenu, onContactUs }) => {
  const [lightbox, setLightbox] = useState<GalleryPhoto | null>(null);

  return (
    <div className="page-enter py-gutter-md lg:py-section-sm">
      <div className="max-w-6xl mx-auto px-page-margin lg:px-gutter-xl flex flex-col gap-gutter-xl lg:gap-section-sm">
        {/* Top Shop Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg lg:gap-gutter-xl items-center">
          <div className="lg:col-span-6 rounded-xl overflow-hidden shadow-md border-2 border-primary/30 bg-chocolate-dark aspect-[4/3]">
            <FoodImage
              src={IMAGES.shopFront}
              alt={`Flavorist ${settings.address}`}
              width={600}
              height={450}
              loading="lazy"
              darkSkeleton
              className="w-full h-72 sm:h-[420px] object-cover"
            />
          </div>

          <div className="lg:col-span-6 flex flex-col items-start gap-gutter-md">
            <span className="font-script text-script-md text-cream-gold">
              Fast, Fresh &amp; Delicious...
            </span>
            <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-on-secondary uppercase">
              {settings.address}
            </h1>
            <p className="font-body text-body-lg text-surface-container-high">
              Born at {settings.address}, Flavorist Fast Food serves fresh pizzas, burgers,
              shawarma, and fried items{settings.freeDelivery ? ' with Free Home Delivery' : ''}.
              Open {settings.openingHours}. Order Now: {settings.phone1}
              {settings.phone2 ? ` · ${settings.phone2}` : ''}.
            </p>
            <div className="flex flex-wrap gap-gutter-sm pt-1">
              <button
                type="button"
                onClick={onExploreMenu}
                className="btn-proto bg-primary text-on-primary font-label text-label-lg px-gutter-lg py-3 rounded-full shadow-md hover:bg-flame-yellow cursor-pointer"
              >
                Explore Full Menu
              </button>
              <button
                type="button"
                onClick={onContactUs}
                className="btn-proto bg-surface text-on-surface font-label text-label-lg px-gutter-lg py-3 rounded-full shadow-md hover:bg-cream-gold cursor-pointer"
              >
                Visit &amp; Contact
              </button>
            </div>
          </div>
        </div>

        {/* Shop, Delivery & Official Menu Showcase */}
        <section className="flex flex-col gap-gutter-md">
          <div>
            <span className="font-script text-script-md text-cream-gold">Our Kitchen &amp; Rider</span>
            <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-on-secondary uppercase">
              Shop Gallery &amp; Official Menu
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            {SHOP_GALLERY.map((item) => (
              <article
                key={item.title}
                onClick={() => setLightbox(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setLightbox(item);
                  }
                }}
                className="card-proto cursor-pointer bg-surface text-on-surface rounded-xl overflow-hidden shadow-md flex flex-col focus-visible:outline-2 focus-visible:outline-primary"
              >
                <div className="aspect-[4/3] overflow-hidden img-skeleton bg-chocolate-dark">
                  <FoodImage
                    src={item.src}
                    alt={item.title}
                    width={480}
                    height={360}
                    loading="lazy"
                    className="card-zoom w-full h-full object-cover"
                  />
                </div>
                <div className="p-gutter-md flex flex-col gap-1">
                  <h3 className="font-headline text-headline-md text-secondary uppercase">
                    {item.title}
                  </h3>
                  <p className="font-body text-body-md text-outline">{item.caption}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>

      {/* Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-chocolate-dark/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
          onClick={() => setLightbox(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-pop bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-lg max-w-3xl w-full shadow-md flex flex-col gap-gutter-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-headline-md text-secondary uppercase">
                {lightbox.title}
              </h3>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="px-4 py-1.5 rounded-full bg-secondary text-on-secondary font-label text-label-sm cursor-pointer hover:bg-primary hover:text-on-primary"
              >
                Close
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto rounded-lg bg-chocolate-dark flex items-center justify-center">
              <FoodImage
                src={lightbox.src}
                alt={lightbox.title}
                width={600}
                height={800}
                loading="lazy"
                className="w-full h-auto max-h-[72vh] object-contain"
              />
            </div>
            <p className="font-body text-body-md text-outline">{lightbox.caption}</p>
          </div>
        </div>
      )}
    </div>
  );
};
