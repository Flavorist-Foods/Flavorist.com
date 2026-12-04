import React from 'react';
import { SiteSettings } from '../types';
import { IMAGES, sanitizePhoneHref } from '../store/catalog';
import { SocialLinks } from './SocialLinks';
import { PWAInstallButton } from './PWAPrompt';

interface CustomerFooterProps {
  settings: SiteSettings;
  onToast: (msg: string) => void;
  onOpenAdmin?: () => void;
}

export const CustomerFooter: React.FC<CustomerFooterProps> = ({
  settings,
  onToast,
  onOpenAdmin,
}) => {
  return (
    <footer className="bg-chocolate-dark text-on-chocolate-dark pt-gutter-md lg:pt-gutter-lg pb-24 border-t border-outline/30">
      <div className="max-w-7xl mx-auto px-page-margin lg:px-gutter-xl flex flex-col lg:flex-row flex-wrap items-start lg:items-center justify-between gap-gutter-md">
        <div className="flex items-start lg:items-center gap-gutter-sm">
          <img
            src={settings.logoUrl || IMAGES.brandLogo}
            width={44}
            height={44}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            alt="Flavorist Logo"
            className="w-11 h-11 object-contain shrink-0"
          />
          <div className="flex flex-col">
            <p className="font-body text-body-md text-surface-container-high">
              {settings.address}
              {settings.freeDelivery ? ' · Free Home Delivery' : ''}
            </p>
            <p className="font-body text-label-sm text-surface-container-high/80">
              Fast, Fresh &amp; Delicious... · {settings.openingHours}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="mailto:flavorist.pk@gmail.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-body text-body-md text-cream-gold hover:text-primary transition-colors w-fit"
              >
                flavorist.pk@gmail.com
              </a>
              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="font-label text-label-sm text-surface-container-high/70 hover:text-cream-gold underline cursor-pointer"
                >
                  Admin Panel
                </button>
              )}
              <PWAInstallButton compact />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-md">
          <SocialLinks variant="footer" whatsapp={settings.whatsapp} onToast={onToast} />
          <span className="font-label text-label-sm text-surface-container-high uppercase">
            Order Now:
          </span>
          <a
            href={`tel:${sanitizePhoneHref(settings.phone1)}`}
            className="font-label text-label-lg text-cream-gold tabular-nums hover:text-primary transition-colors"
          >
            {settings.phone1}
          </a>
          {settings.phone2 && (
            <a
              href={`tel:${sanitizePhoneHref(settings.phone2)}`}
              className="font-label text-label-lg text-cream-gold tabular-nums hover:text-primary transition-colors"
            >
              {settings.phone2}
            </a>
          )}
        </div>
      </div>
    </footer>
  );
};
