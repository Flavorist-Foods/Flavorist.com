import React from 'react';
import { CustomerPage, FilterCategory, SiteSettings } from '../types';
import { IMAGES } from '../store/catalog';
import { PWAInstallButton } from './PWAPrompt';

interface CustomerHeaderProps {
  activeNav: string;
  cartCount: number;
  badgeBounceKey: number;
  mobileMenuOpen: boolean;
  settings: SiteSettings;
  customerName?: string | null;
  onToggleMobileMenu: () => void;
  onNavigate: (page: CustomerPage, subcat?: FilterCategory) => void;
  onOpenDeal: () => void;
}

export const CustomerHeader: React.FC<CustomerHeaderProps> = ({
  activeNav,
  cartCount,
  badgeBounceKey,
  mobileMenuOpen,
  settings,
  customerName,
  onToggleMobileMenu,
  onNavigate,
  onOpenDeal,
}) => {
  const navItemClass = (key: string) =>
    `nav-link-underline font-label text-label-lg whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-primary rounded-sm ${
      activeNav === key ? 'active-nav text-cream-gold' : 'text-on-secondary hover:text-primary'
    }`;

  const trimmedCustomerName = (customerName || '').trim();
  const accountLabel = trimmedCustomerName
    ? trimmedCustomerName.split(/\s+/)[0].slice(0, 14)
    : 'Login / Sign Up';

  return (
    <header className="sticky top-0 z-40 bg-chocolate-dark border-b border-outline/30">
      <div className="max-w-7xl mx-auto px-page-margin lg:px-gutter-xl py-2.5 lg:py-3 flex items-center justify-between gap-4 lg:gap-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => {
            onNavigate('home');
            if (mobileMenuOpen) onToggleMobileMenu();
          }}
          className="flex items-center gap-2 lg:gap-gutter-sm shrink-0 text-left focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
        >
          <img
            src={settings.logoUrl || IMAGES.brandLogo}
            width={48}
            height={48}
            decoding="async"
            referrerPolicy="no-referrer"
            alt="Flavorist Fast Food Logo"
            className="w-11 h-11 lg:w-13 lg:h-13 object-contain shrink-0"
          />
          <span className="font-script text-script-lg-mobile lg:text-script-md text-cream-gold whitespace-nowrap">
            Flavorist
          </span>
        </button>

        {/* Desktop Nav */}
        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-gutter-lg">
          <button type="button" onClick={() => onNavigate('home')} className={navItemClass('home')}>
            Home
          </button>
          <button type="button" onClick={() => onNavigate('menu', 'all')} className={navItemClass('menu')}>
            Menu
          </button>
          <button type="button" onClick={() => onNavigate('menu', 'pizza')} className={navItemClass('pizza')}>
            Pizza
          </button>
          <button type="button" onClick={onOpenDeal} className={navItemClass('deals')}>
            Deals
          </button>
          <button type="button" onClick={() => onNavigate('about')} className={navItemClass('about')}>
            About
          </button>
          <button type="button" onClick={() => onNavigate('contact')} className={navItemClass('contact')}>
            Contact
          </button>
          <button type="button" onClick={() => onNavigate('login')} className={navItemClass('login')}>
            {accountLabel}
          </button>
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2 lg:gap-gutter-md shrink-0">
          <button
            type="button"
            onClick={() => {
              onNavigate('cart');
              if (mobileMenuOpen) onToggleMobileMenu();
            }}
            aria-label="Open Cart"
            className="btn-proto relative inline-flex items-center justify-center w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-secondary text-cream-gold hover:bg-primary hover:text-on-primary cursor-pointer"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zm10 0c-1.1 0-1.99.9-1.99 2S15.9 22 17 22s2-.9 2-2-.9-2-2-2zM7.17 14.75l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 20 4H5.21l-.94-2H1v2h2l3.6 7.59-1.35 2.44C4.52 15.37 5.48 17 7 17h12v-2H7.42c-.14 0-.25-.11-.25-.25z" />
            </svg>
            <span
              key={badgeBounceKey}
              className={`absolute -top-1 -right-1 inline-flex items-center justify-center min-w-5 lg:min-w-6 h-5 lg:h-6 px-1 rounded-full bg-fire-red text-on-fire-red font-label text-label-sm tabular-nums ${
                badgeBounceKey > 0 ? 'badge-bounce' : ''
              }`}
            >
              {cartCount}
            </span>
          </button>

          {/* Desktop Order Now */}
          <button
            type="button"
            onClick={() => onNavigate('menu', 'all')}
            className="hidden lg:inline-flex btn-proto items-center justify-center gap-gutter-xs bg-primary text-on-primary font-label text-label-lg px-gutter-lg py-2.5 rounded-full shadow-md hover:bg-flame-yellow whitespace-nowrap shrink-0 cursor-pointer"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z" />
            </svg>
            <span>Order Now</span>
          </button>

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden btn-proto w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center cursor-pointer"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              {mobileMenuOpen ? (
                <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              ) : (
                <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Nav */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden px-page-margin pb-3 pt-1 border-t border-outline/30 flex flex-col gap-1 bg-chocolate-dark page-enter"
        >
          <button
            type="button"
            onClick={() => {
              onNavigate('home');
              onToggleMobileMenu();
            }}
            className={`text-left py-2 font-label text-label-lg ${
              activeNav === 'home' ? 'text-cream-gold' : 'text-on-secondary'
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('menu', 'all');
              onToggleMobileMenu();
            }}
            className={`text-left py-2 font-label text-label-lg cursor-pointer ${
              activeNav === 'menu' ? 'text-cream-gold' : 'text-on-secondary'
            }`}
          >
            Menu
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('menu', 'pizza');
              onToggleMobileMenu();
            }}
            className={`text-left py-2 font-label text-label-lg cursor-pointer ${
              activeNav === 'pizza' ? 'text-cream-gold' : 'text-on-secondary'
            }`}
          >
            Pizza
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenDeal();
              onToggleMobileMenu();
            }}
            className={`text-left py-2 font-label text-label-lg cursor-pointer ${
              activeNav === 'deals' ? 'text-cream-gold' : 'text-on-secondary'
            }`}
          >
            Deals
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('cart');
              onToggleMobileMenu();
            }}
            className={`text-left py-2 font-label text-label-lg ${
              activeNav === 'cart' ? 'text-cream-gold' : 'text-on-secondary'
            }`}
          >
            Cart ({cartCount})
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('about');
              onToggleMobileMenu();
            }}
            className={`text-left py-2 font-label text-label-lg ${
              activeNav === 'about' ? 'text-cream-gold' : 'text-on-secondary'
            }`}
          >
            About
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('contact');
              onToggleMobileMenu();
            }}
            className={`text-left py-2 font-label text-label-lg ${
              activeNav === 'contact' ? 'text-cream-gold' : 'text-on-secondary'
            }`}
          >
            Contact
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('login');
              onToggleMobileMenu();
            }}
            className="text-left py-2 font-label text-label-lg text-primary"
          >
            {accountLabel}
          </button>
          <div className="pt-1 pb-2">
            <PWAInstallButton compact />
          </div>
        </nav>
      )}
    </header>
  );
};
