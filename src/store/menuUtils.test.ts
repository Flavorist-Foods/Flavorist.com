import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildOrderItemsSummary,
  calculateCartLineTotal,
  calculateCartTotal,
  calculateUnitPriceWithAddons,
  isPlaceholderImage,
  PRODUCT_ADDONS,
  reconcileCatalogWithMenuUpdates,
  resolveCatalogAssetUrl,
} from './menuUtils';
import { SEED_CATALOG } from './seed';
import type { CartItem, CatalogItem } from '../types';

test('all printed menu item prices and pizza sizes match the printed menu exactly', () => {
  const byName = new Map(SEED_CATALOG.map((item) => [item.name, item]));

  const expectedBase: Record<string, number> = {
    // BURGERS & DEALS
    'Zinger Burger': 370,
    'Zinger Cheese Burger': 450,
    'Patty Burger': 300,
    'Beef Burger': 500,
    'Shami Burger': 250,
    'Zinger Deal No:1': 550,
    // SHAWARMA
    'Chicken Shawarma': 270,
    'Chicken Cheese Shawarma': 350,
    'Chicken Paratha Roll': 350,
    'Zinger Shawarma': 350,
    'Shawarma Platter': 550,
    'Chicken Wrap': 400,
    'Chicken Cheese Wrap': 470,
    'Chicken Tikka Sandwich': 450,
    // FRIED ITEMS
    'Plain/Masala Fries': 150,
    'Nuggets 5pcs with Dip': 300,
    'Fried Wings 5pcs with Dip': 400,
    'Fried Chicken 2pcs with Dip': 450,
    'Thousand Island Dip': 50,
    'Garlic Mayo Dip': 50,
  };

  for (const [name, price] of Object.entries(expectedBase)) {
    const item = byName.get(name);
    assert.ok(item, `Missing menu item: ${name}`);
    assert.equal(item.prices.base, price, `Wrong base price for ${name}`);
  }

  // Loaded Fries (Small / Large)
  const loadedFries = byName.get('Loaded Fries');
  assert.ok(loadedFries);
  assert.deepEqual(loadedFries.prices, { S: 400, L: 550 });

  // PIZZA (Small / Medium / Large, no Small where menu shows "-")
  const expectedPizza: Record<string, { S?: number; M: number; L: number }> = {
    'Chicken Tikka': { S: 500, M: 1000, L: 1400 },
    'Chicken Fajita': { S: 500, M: 1000, L: 1400 },
    'Chicken Supreme': { S: 500, M: 1000, L: 1400 },
    'Veggie Lover': { S: 500, M: 1000, L: 1400 },
    'Cheese Lover': { S: 500, M: 1000, L: 1400 },
    'Malai Boti': { S: 600, M: 1100, L: 1500 },
    'Seekh Killer Kabab': { M: 1100, L: 1500 },
    'Crown Crust': { M: 1200, L: 1600 },
    'Cheese Stuffed Crust': { M: 1200, L: 1600 },
    'Kabab Stuffed Crust': { M: 1200, L: 1600 },
    'Flavorist Special': { M: 1200, L: 1600 },
  };

  for (const [name, prices] of Object.entries(expectedPizza)) {
    const item = byName.get(name);
    assert.ok(item, `Missing pizza: ${name}`);
    assert.deepEqual(item.prices, prices, `Wrong sizes/prices for ${name}`);
    if (prices.S === undefined) {
      assert.equal(item.prices.S, undefined, `${name} must not have Small size`);
    }
  }

  assert.equal(byName.has('Garlic Mayo / Thousand Dip'), false);
  assert.equal(SEED_CATALOG.length, 32);
});

test('every catalog item maps to a lowercase WebP file in images/ under 40KB with zero placeholders or leading slashes', () => {
  const imagesDir = path.resolve(process.cwd(), 'images');
  const expectedMapping: Record<string, string> = {
    'zinger-burger': 'images/zinger-burger.webp',
    'zinger-cheese-burger': 'images/zinger-burger.webp',
    'zinger-deal-1': 'images/zinger-burger.webp',
    'beef-burger': 'images/beef-burger.webp',
    'patty-burger': 'images/beef-burger.webp',
    'shami-burger': 'images/beef-burger.webp',
    'chicken-shawarma': 'images/chicken-shawarma.webp',
    'chicken-cheese-shawarma': 'images/chicken-shawarma.webp',
    'zinger-shawarma': 'images/chicken-shawarma.webp',
    'shawarma-platter': 'images/chicken-shawarma.webp',
    'chicken-wrap': 'images/chicken-wrap.webp',
    'chicken-cheese-wrap': 'images/chicken-wrap.webp',
    'chicken-paratha-roll': 'images/chicken-wrap.webp',
    'chicken-tikka-sandwich': 'images/chicken-wrap.webp',
    'plain-masala-fries': 'images/loaded-fries.webp',
    'loaded-fries': 'images/loaded-fries.webp',
    'nuggets-5pcs': 'images/chicken-nuggets.webp',
    'thousand-island-dip': 'images/chicken-nuggets.webp',
    'fried-wings-5pcs': 'images/fried-wings.webp',
    'fried-chicken-2pcs': 'images/fried-wings.webp',
    'garlic-mayo-dip': 'images/fried-wings.webp',
    'chicken-tikka': 'images/chicken-tikka-pizza.webp',
    'chicken-fajita': 'images/chicken-tikka-pizza.webp',
    'chicken-supreme': 'images/chicken-tikka-pizza.webp',
    'veggie-lover': 'images/chicken-tikka-pizza.webp',
    'cheese-lover': 'images/chicken-tikka-pizza.webp',
    'malai-boti': 'images/chicken-tikka-pizza.webp',
    'seekh-killer-kabab': 'images/chicken-tikka-pizza.webp',
    'flavorist-special': 'images/chicken-tikka-pizza.webp',
    'crown-crust': 'images/cheese-stuffed-crust-pizza.webp',
    'cheese-stuffed-crust': 'images/cheese-stuffed-crust-pizza.webp',
    'kabab-stuffed-crust': 'images/cheese-stuffed-crust-pizza.webp',
  };

  for (const item of SEED_CATALOG) {
    assert.equal(isPlaceholderImage(item.img), false, `${item.name} must not use placeholder`);
    assert.equal(item.img.startsWith('/'), false, `${item.name} image must use relative path`);
    assert.equal(item.img, item.img.toLowerCase(), `${item.name} image must be lowercase`);
    assert.equal(/\s/.test(item.img), false, `${item.name} image must have no spaces`);
    assert.equal(item.img, expectedMapping[item.id], `Unexpected image mapping for ${item.id}`);

    const filename = item.img.replace(/^images\//, '');
    const filePath = path.join(imagesDir, filename);
    assert.ok(fs.existsSync(filePath), `Missing image file: ${filePath}`);
    const size = fs.statSync(filePath).size;
    assert.ok(size < 40960, `Image ${filename} exceeds 40KB (${size} bytes)`);
  }
});

test('three add-ons, cart totals, quantity math, and order summary format accurately', () => {
  assert.deepEqual(
    PRODUCT_ADDONS.map((a) => ({ label: a.label, price: a.price })),
    [
      { label: 'Next Cola (Regular)', price: 80 },
      { label: 'Thousand Island Dip', price: 50 },
      { label: 'Garlic Mayo Dip', price: 50 },
    ]
  );

  assert.equal(calculateUnitPriceWithAddons(370, []), 370);
  assert.equal(calculateUnitPriceWithAddons(370, ['Next Cola (Regular)']), 450);
  assert.equal(
    calculateUnitPriceWithAddons(370, [
      'Next Cola (Regular)',
      'Thousand Island Dip',
      'Garlic Mayo Dip',
    ]),
    550
  );
  // Ignores duplicates cleanly
  assert.equal(
    calculateUnitPriceWithAddons(370, ['Garlic Mayo Dip', 'Garlic Mayo Dip']),
    420
  );

  const sampleCart: CartItem[] = [
    {
      id: 'c1',
      name: 'Zinger Burger',
      size: '',
      extras: ['Next Cola (Regular)', 'Garlic Mayo Dip'],
      price: calculateUnitPriceWithAddons(370, ['Next Cola (Regular)', 'Garlic Mayo Dip']), // 500
      qty: 2,
      img: 'images/zinger-burger.webp',
    },
    {
      id: 'c2',
      name: 'Cheese Stuffed Crust',
      size: 'Medium',
      extras: ['Thousand Island Dip'],
      price: calculateUnitPriceWithAddons(1200, ['Thousand Island Dip']), // 1250
      qty: 1,
      img: 'images/cheese-stuffed-crust-pizza.webp',
    },
  ];

  assert.equal(calculateCartLineTotal(sampleCart[0]), 1000);
  assert.equal(calculateCartLineTotal(sampleCart[1]), 1250);
  assert.equal(calculateCartTotal(sampleCart), 2250);
  assert.equal(
    buildOrderItemsSummary(sampleCart),
    '2× Zinger Burger + Next Cola (Regular), Garlic Mayo Dip, 1× Cheese Stuffed Crust (Medium) + Thousand Island Dip'
  );
});

test('resolveCatalogAssetUrl and reconcileCatalogWithMenuUpdates fix broken/placeholder/slash/legacy paths while keeping custom uploads & edits', () => {
  assert.equal(
    resolveCatalogAssetUrl('/Images/Zinger Burger.WEBP'),
    'images/zinger-burger.webp'
  );
  assert.equal(
    resolveCatalogAssetUrl('placeholder', 'shami-burger', 'Shami Burger'),
    'images/beef-burger.webp'
  );
  assert.equal(
    resolveCatalogAssetUrl('./assets/opt/item_paratha_roll.webp', 'chicken-paratha-roll'),
    'images/chicken-wrap.webp'
  );
  assert.equal(
    resolveCatalogAssetUrl('assets/opt/brand_logo.webp'),
    'assets/opt/brand_logo.webp'
  );

  const legacySnapshot: CatalogItem[] = [
    {
      id: 'shami-burger',
      name: 'Shami Burger',
      cat: 'burgers',
      img: './assets/opt/zinger_burger.webp',
      prices: { base: 240 },
      desc: 'Old desc',
      status: 'available',
      available: true,
      sortOrder: 16,
    },
    {
      id: 'patty-burger',
      name: 'Patty Burger',
      cat: 'burgers',
      img: 'data:image/webp;base64,CUSTOM_ADMIN_UPLOAD',
      prices: { base: 290 },
      desc: 'Old desc',
      status: 'available',
      available: true,
      sortOrder: 14,
    },
    {
      id: 'seekh-killer-kabab',
      name: 'Seekh Killer Kabab',
      cat: 'pizza',
      img: 'placeholder',
      prices: { S: 600, M: 1100, L: 1500 },
      desc: 'Seekh kabab',
      status: 'available',
      available: true,
      sortOrder: 7,
    },
    {
      id: 'garlic-mayo-dip',
      name: 'Garlic Mayo / Thousand Dip',
      cat: 'fried',
      img: '/assets/opt/loaded_fries.webp',
      prices: { base: 50 },
      desc: 'Old combined dip',
      status: 'available',
      available: true,
      sortOrder: 31,
    },
  ];

  const reconciled = reconcileCatalogWithMenuUpdates(legacySnapshot, SEED_CATALOG);
  const byId = new Map(reconciled.map((i) => [i.id, i]));

  assert.equal(byId.get('shami-burger')?.img, 'images/beef-burger.webp');
  assert.equal(byId.get('shami-burger')?.prices.base, 250);
  // Preserves custom admin uploaded data URL even during migration
  assert.equal(byId.get('patty-burger')?.img, 'data:image/webp;base64,CUSTOM_ADMIN_UPLOAD');
  assert.equal(byId.get('seekh-killer-kabab')?.img, 'images/chicken-tikka-pizza.webp');
  assert.equal(byId.get('seekh-killer-kabab')?.prices.S, undefined);
  assert.ok(byId.has('thousand-island-dip'));
  assert.equal(byId.get('thousand-island-dip')?.img, 'images/chicken-nuggets.webp');
  assert.equal(byId.get('garlic-mayo-dip')?.img, 'images/fried-wings.webp');

  // Post-migration snapshot respects custom admin price edit AND fixes placeholder/legacy images
  const postMigration: CatalogItem[] = [
    {
      id: 'shami-burger',
      name: 'Shami Burger',
      cat: 'burgers',
      img: './assets/opt/item_shami_burger.webp',
      prices: { base: 280 },
      desc: 'Custom price by admin',
      status: 'available',
      available: true,
      sortOrder: 16,
    },
    {
      id: 'thousand-island-dip',
      name: 'Thousand Island Dip',
      cat: 'fried',
      img: 'placeholder',
      prices: { base: 50 },
      desc: 'Thousand',
      status: 'available',
      available: true,
      sortOrder: 31,
    },
    {
      id: 'garlic-mayo-dip',
      name: 'Garlic Mayo Dip',
      cat: 'fried',
      img: '/images/fried-wings.webp',
      prices: { base: 50 },
      desc: 'Garlic',
      status: 'available',
      available: true,
      sortOrder: 32,
    },
  ];

  const afterAdminEdit = reconcileCatalogWithMenuUpdates(postMigration, SEED_CATALOG);
  const editedMap = new Map(afterAdminEdit.map((i) => [i.id, i]));
  assert.equal(editedMap.get('shami-burger')?.prices.base, 280);
  assert.equal(editedMap.get('shami-burger')?.img, 'images/beef-burger.webp');
  assert.equal(editedMap.get('thousand-island-dip')?.img, 'images/chicken-nuggets.webp');
  assert.equal(editedMap.get('garlic-mayo-dip')?.img, 'images/fried-wings.webp');
});
