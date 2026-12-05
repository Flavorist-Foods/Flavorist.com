import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  HERO_SLIDES,
  IMAGES,
  INITIAL_CATALOG,
  INITIAL_CATEGORIES,
  POPULAR_ITEM_NAMES,
  formatWhatsAppUrl,
  getAdminPriceSummary,
  getDisplayPrice,
  isDealActiveNow,
  isDealWithinSchedule,
  isItemVisibleToCustomers,
  sanitizePhoneHref,
} from './catalog';
import {
  formatCustomerAuthError,
  isSyntheticPhoneEmail,
  isValidPhoneNumber,
  normalizePhoneDigits,
  phoneToAuthEmail,
  sanitizeAddresses,
} from './customerUtils';
import type { CatalogItem } from '../types';

test('customer phone normalization, validation, synthetic email mapping, and error formatting', () => {
  assert.equal(normalizePhoneDigits('0302 0207999'), '923020207999');
  assert.equal(normalizePhoneDigits('+92 300-2027026'), '923002027026');
  assert.equal(normalizePhoneDigits('00923001234567'), '923001234567');

  assert.equal(isValidPhoneNumber('0300 1234567'), true);
  assert.equal(isValidPhoneNumber('12345'), false);
  assert.equal(isValidPhoneNumber('123456789012345678'), false);

  assert.equal(phoneToAuthEmail('0300 1234567'), '923001234567@phone.flavorist.pk');
  assert.equal(isSyntheticPhoneEmail('923001234567@phone.flavorist.pk'), true);
  assert.equal(isSyntheticPhoneEmail('customer@gmail.com'), false);

  assert.match(
    formatCustomerAuthError({ code: 'auth/email-already-in-use' }, 'phone'),
    /phone number already exists/i
  );
  assert.match(
    formatCustomerAuthError({ code: 'auth/email-already-in-use' }, 'email'),
    /email already exists/i
  );
  assert.match(
    formatCustomerAuthError({ code: 'auth/wrong-password' }),
    /Incorrect email\/phone or password/i
  );
});

test('sanitizeAddresses enforces caps, strips invalid IDs, and keeps exactly one default address', () => {
  const { addresses, defaultAddress, defaultArea } = sanitizeAddresses(
    [
      { id: 'home!@#', label: '  Home  ', address: ' House 9, AA Block ', area: 'Canal Gardens', isDefault: false },
      { id: 'office', label: '', address: 'Gulberg III', area: 'Other Area', isDefault: false },
      { id: 'blank', label: 'Empty', address: '   ', area: 'Canal Gardens', isDefault: true },
    ],
    'Fallback',
    'Canal Gardens'
  );

  assert.equal(addresses.length, 2);
  assert.equal(addresses[0].id, 'home');
  assert.equal(addresses[0].label, 'Home');
  assert.equal(addresses[0].isDefault, true);
  assert.equal(addresses[1].label, 'Address 2');
  assert.equal(addresses[1].isDefault, false);
  assert.equal(defaultAddress, 'House 9, AA Block');
  assert.equal(defaultArea, 'Canal Gardens');

  const fallbackResult = sanitizeAddresses([], 'Shop 09 Canal Gardens', 'Canal Gardens');
  assert.equal(fallbackResult.addresses.length, 1);
  assert.equal(fallbackResult.addresses[0].id, 'addr-home');
  assert.equal(fallbackResult.defaultAddress, 'Shop 09 Canal Gardens');
});

test('catalog display pricing, deal scheduling, hero slides, and popular items integrity', () => {
  const byName = new Map(INITIAL_CATALOG.map((item) => [item.name, item]));

  assert.equal(getDisplayPrice(byName.get('Zinger Burger')!), 'Rs. 370');
  assert.equal(getDisplayPrice(byName.get('Chicken Tikka')!), 'From Rs. 500');
  assert.equal(getDisplayPrice(byName.get('Seekh Killer Kabab')!), 'From Rs. 1100');
  assert.equal(getAdminPriceSummary(byName.get('Seekh Killer Kabab')!), 'M Rs. 1100 / L Rs. 1500');
  assert.equal(getAdminPriceSummary(byName.get('Loaded Fries')!), 'S Rs. 400 / L Rs. 550');

  assert.equal(sanitizePhoneHref('0302 0207999'), '03020207999');
  assert.equal(
    formatWhatsAppUrl('0302 0207999', 'Test Order'),
    'https://wa.me/923020207999?text=Test%20Order'
  );

  for (const name of POPULAR_ITEM_NAMES) {
    assert.ok(byName.has(name), `Popular item missing from catalog: ${name}`);
  }
  for (const slide of HERO_SLIDES) {
    assert.ok(byName.has(slide.itemName), `Hero slide item missing: ${slide.itemName}`);
    assert.equal(slide.src.startsWith('/'), false, `Hero slide must use relative path: ${slide.src}`);
  }

  const scheduledDeal: CatalogItem = {
    ...byName.get('Zinger Deal No:1')!,
    startDate: '2026-12-01',
    endDate: '2026-12-10',
  };
  assert.equal(isDealWithinSchedule(scheduledDeal, '2026-12-05'), true);
  assert.equal(isDealWithinSchedule(scheduledDeal, '2026-11-30'), false);
  assert.equal(isDealWithinSchedule(scheduledDeal, '2026-12-11'), false);
  const expiredDeal: CatalogItem = {
    ...byName.get('Zinger Deal No:1')!,
    startDate: '2024-01-01',
    endDate: '2024-01-10',
  };
  const openActiveDeal: CatalogItem = {
    ...byName.get('Zinger Deal No:1')!,
    status: 'available',
    startDate: undefined,
    endDate: undefined,
  };
  assert.equal(isDealActiveNow(expiredDeal), false);
  assert.equal(isDealActiveNow({ ...openActiveDeal, status: 'hidden' }), false);
  assert.equal(isDealActiveNow(openActiveDeal), true);

  const hiddenItem: CatalogItem = { ...byName.get('Zinger Burger')!, status: 'hidden', available: false };
  assert.equal(isItemVisibleToCustomers(hiddenItem), false);
  assert.equal(INITIAL_CATEGORIES.length, 5);
});

test('all PWA, manifest, icons, service worker, and UI static assets use relative paths and exist cleanly', () => {
  const root = process.cwd();
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const serviceWorker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

  assert.match(indexHtml, /href="manifest\.json"/);
  assert.match(indexHtml, /href="icons\/icon-192\.png"/);
  assert.match(indexHtml, /navigator\.serviceWorker\.register\('service-worker\.js'\)/);
  assert.equal(/<(?:link|script|img)[^>]+(?:src|href)="\/[^"]*"/i.test(indexHtml), false);

  assert.match(serviceWorker, /flavorist-pwa-v2/);
  for (const icon of manifest.icons as Array<{ src: string }>) {
    assert.equal(icon.src.startsWith('/'), false);
    assert.ok(fs.existsSync(path.join(root, icon.src)), `Missing icon: ${icon.src}`);
  }

  for (const [key, assetPath] of Object.entries(IMAGES)) {
    assert.equal(assetPath.startsWith('/'), false, `Asset ${key} must be relative: ${assetPath}`);
    const fullPath = assetPath.startsWith('assets/')
      ? path.join(root, 'public', assetPath)
      : path.join(root, assetPath);
    assert.ok(fs.existsSync(fullPath), `Missing image asset for ${key}: ${fullPath}`);
  }
});
