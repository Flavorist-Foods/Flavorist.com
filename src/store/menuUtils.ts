import type { CartItem, CatalogItem } from '../types';

export const PLACEHOLDER_IMAGE_TOKEN = 'placeholder';

export const DEFAULT_FOOD_IMAGE = 'images/zinger-burger.webp';

export const FOOD_IMAGE_FILES = {
  zingerBurger: 'images/zinger-burger.webp',
  beefBurger: 'images/beef-burger.webp',
  chickenShawarma: 'images/chicken-shawarma.webp',
  chickenWrap: 'images/chicken-wrap.webp',
  loadedFries: 'images/loaded-fries.webp',
  chickenNuggets: 'images/chicken-nuggets.webp',
  friedWings: 'images/fried-wings.webp',
  chickenTikkaPizza: 'images/chicken-tikka-pizza.webp',
  cheeseStuffedCrustPizza: 'images/cheese-stuffed-crust-pizza.webp',
} as const;

export const CANONICAL_IMAGE_BY_ID: Record<string, string> = {
  // Pizzas (classic & regular -> chicken-tikka-pizza.webp; crust pizzas -> cheese-stuffed-crust-pizza.webp)
  'chicken-tikka': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'chicken-fajita': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'chicken-supreme': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'veggie-lover': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'cheese-lover': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'malai-boti': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'seekh-killer-kabab': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'flavorist-special': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'crown-crust': FOOD_IMAGE_FILES.cheeseStuffedCrustPizza,
  'cheese-stuffed-crust': FOOD_IMAGE_FILES.cheeseStuffedCrustPizza,
  'kabab-stuffed-crust': FOOD_IMAGE_FILES.cheeseStuffedCrustPizza,
  // Burgers & Deals
  'zinger-burger': FOOD_IMAGE_FILES.zingerBurger,
  'zinger-cheese-burger': FOOD_IMAGE_FILES.zingerBurger,
  'zinger-deal-1': FOOD_IMAGE_FILES.zingerBurger,
  'patty-burger': FOOD_IMAGE_FILES.beefBurger,
  'beef-burger': FOOD_IMAGE_FILES.beefBurger,
  'shami-burger': FOOD_IMAGE_FILES.beefBurger,
  // Shawarma / Rolls / Wraps / Sandwich
  'chicken-shawarma': FOOD_IMAGE_FILES.chickenShawarma,
  'chicken-cheese-shawarma': FOOD_IMAGE_FILES.chickenShawarma,
  'zinger-shawarma': FOOD_IMAGE_FILES.chickenShawarma,
  'shawarma-platter': FOOD_IMAGE_FILES.chickenShawarma,
  'chicken-paratha-roll': FOOD_IMAGE_FILES.chickenWrap,
  'chicken-wrap': FOOD_IMAGE_FILES.chickenWrap,
  'chicken-cheese-wrap': FOOD_IMAGE_FILES.chickenWrap,
  'chicken-tikka-sandwich': FOOD_IMAGE_FILES.chickenWrap,
  // Fried Items & Dips
  'plain-masala-fries': FOOD_IMAGE_FILES.loadedFries,
  'loaded-fries': FOOD_IMAGE_FILES.loadedFries,
  'nuggets-5pcs': FOOD_IMAGE_FILES.chickenNuggets,
  'thousand-island-dip': FOOD_IMAGE_FILES.chickenNuggets,
  'fried-wings-5pcs': FOOD_IMAGE_FILES.friedWings,
  'fried-chicken-2pcs': FOOD_IMAGE_FILES.friedWings,
  'garlic-mayo-dip': FOOD_IMAGE_FILES.friedWings,
};

const LEGACY_OPT_TO_IMAGE: Record<string, string> = {
  'zinger_burger.webp': FOOD_IMAGE_FILES.zingerBurger,
  'zinger_cheese_burger.webp': FOOD_IMAGE_FILES.zingerBurger,
  'deal_zinger_combo.webp': FOOD_IMAGE_FILES.zingerBurger,
  'item_beef_burger.webp': FOOD_IMAGE_FILES.beefBurger,
  'item_shami_burger.webp': FOOD_IMAGE_FILES.beefBurger,
  'item_chicken_shawarma.webp': FOOD_IMAGE_FILES.chickenShawarma,
  'chicken_cheese_shawarma.webp': FOOD_IMAGE_FILES.chickenShawarma,
  'item_shawarma_platter.webp': FOOD_IMAGE_FILES.chickenShawarma,
  'item_paratha_roll.webp': FOOD_IMAGE_FILES.chickenWrap,
  'item_chicken_wrap.webp': FOOD_IMAGE_FILES.chickenWrap,
  'item_chicken_tikka_sandwich.webp': FOOD_IMAGE_FILES.chickenWrap,
  'item_masala_fries.webp': FOOD_IMAGE_FILES.loadedFries,
  'loaded_fries.webp': FOOD_IMAGE_FILES.loadedFries,
  'item_nuggets.webp': FOOD_IMAGE_FILES.chickenNuggets,
  'item_fried_wings.webp': FOOD_IMAGE_FILES.friedWings,
  'item_fried_chicken_2pcs.webp': FOOD_IMAGE_FILES.friedWings,
  'chicken_tikka_pizza.webp': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'malai_boti_pizza.webp': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'item_veggie_lover_pizza.webp': FOOD_IMAGE_FILES.chickenTikkaPizza,
  'stuffed_crust_pizza.webp': FOOD_IMAGE_FILES.cheeseStuffedCrustPizza,
};

const NON_FOOD_UI_OPT_FILES = new Set([
  'brand_logo.webp',
  'hero_feast.webp',
  'delivery_rider.webp',
  'shop_front.webp',
  'dishes_collage.webp',
  'menu_flyer.webp',
  'pizza_flyer.webp',
]);

const NO_SMALL_PIZZA_IDS = new Set([
  'seekh-killer-kabab',
  'crown-crust',
  'cheese-stuffed-crust',
  'kabab-stuffed-crust',
  'flavorist-special',
]);

export const PRODUCT_ADDONS = [
  { id: 'next-cola', label: 'Next Cola (Regular)', price: 80 },
  { id: 'thousand-island-dip', label: 'Thousand Island Dip', price: 50 },
  { id: 'garlic-mayo-dip', label: 'Garlic Mayo Dip', price: 50 },
] as const;

export type ProductAddonOption = (typeof PRODUCT_ADDONS)[number];

const ADDON_PRICE_BY_LABEL: Record<string, number> = Object.fromEntries(
  PRODUCT_ADDONS.map((opt) => [opt.label, opt.price])
);

export function calculateAddonsTotal(selectedAddons: string[]): number {
  const seen = new Set<string>();
  let total = 0;
  for (const label of selectedAddons) {
    if (seen.has(label)) continue;
    seen.add(label);
    const price = ADDON_PRICE_BY_LABEL[label];
    if (typeof price === 'number') {
      total += price;
    }
  }
  return total;
}

export function calculateUnitPriceWithAddons(
  basePrice: number,
  selectedAddons: string[]
): number {
  const safeBase = Number.isFinite(basePrice) && basePrice >= 0 ? basePrice : 0;
  return safeBase + calculateAddonsTotal(selectedAddons);
}

export function calculateCartLineTotal(item: Pick<CartItem, 'price' | 'qty'>): number {
  const safePrice = Number.isFinite(item.price) && item.price >= 0 ? item.price : 0;
  const safeQty = Number.isFinite(item.qty) && item.qty > 0 ? Math.round(item.qty) : 0;
  return safePrice * safeQty;
}

export function calculateCartTotal(cart: CartItem[]): number {
  return cart.reduce((acc, item) => acc + calculateCartLineTotal(item), 0);
}

export function buildOrderItemsSummary(cart: CartItem[]): string {
  return cart
    .map(
      (c) =>
        `${c.qty}× ${c.name}${c.size ? ` (${c.size})` : ''}${
          c.extras.length > 0 ? ` + ${c.extras.join(', ')}` : ''
        }`
    )
    .join(', ');
}

export function isPlaceholderImage(src?: string | null): boolean {
  const trimmed = (src || '').trim();
  return !trimmed || trimmed === PLACEHOLDER_IMAGE_TOKEN;
}

export function getMappedFoodImage(itemId?: string, itemName?: string): string {
  if (itemId && CANONICAL_IMAGE_BY_ID[itemId]) {
    return CANONICAL_IMAGE_BY_ID[itemId];
  }
  const lower = (itemName || itemId || '').toLowerCase();
  if (lower.includes('crust')) return FOOD_IMAGE_FILES.cheeseStuffedCrustPizza;
  if (
    lower.includes('pizza') ||
    lower.includes('tikka') ||
    lower.includes('fajita') ||
    lower.includes('supreme') ||
    lower.includes('veggie') ||
    lower.includes('malai') ||
    lower.includes('kabab') ||
    lower.includes('flavorist special') ||
    lower.includes('cheese lover')
  ) {
    if (lower.includes('sandwich')) return FOOD_IMAGE_FILES.chickenWrap;
    return FOOD_IMAGE_FILES.chickenTikkaPizza;
  }
  if (lower.includes('zinger') && !lower.includes('shawarma')) {
    return FOOD_IMAGE_FILES.zingerBurger;
  }
  if (lower.includes('beef') || lower.includes('patty') || lower.includes('shami')) {
    return FOOD_IMAGE_FILES.beefBurger;
  }
  if (lower.includes('shawarma')) return FOOD_IMAGE_FILES.chickenShawarma;
  if (lower.includes('wrap') || lower.includes('paratha') || lower.includes('sandwich')) {
    return FOOD_IMAGE_FILES.chickenWrap;
  }
  if (lower.includes('fries')) return FOOD_IMAGE_FILES.loadedFries;
  if (lower.includes('nugget') || lower.includes('thousand')) {
    return FOOD_IMAGE_FILES.chickenNuggets;
  }
  if (lower.includes('wing') || lower.includes('fried chicken') || lower.includes('garlic')) {
    return FOOD_IMAGE_FILES.friedWings;
  }
  return DEFAULT_FOOD_IMAGE;
}

export function resolveCatalogAssetUrl(
  img: string,
  fallbackId?: string,
  fallbackName?: string
): string {
  const trimmed = (img || '').trim();
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed;
  }

  const clean = trimmed.replace(/^(?:\.\/|\/)+/, '');
  if (!clean || clean === PLACEHOLDER_IMAGE_TOKEN) {
    return getMappedFoodImage(fallbackId, fallbackName);
  }

  const lower = clean.toLowerCase();
  if (lower.startsWith('images/')) {
    return `images/${lower.slice('images/'.length).replace(/\s+/g, '-')}`;
  }

  if (lower.startsWith('assets/opt/')) {
    const filename = lower.slice('assets/opt/'.length).split(/[?#]/)[0];
    if (LEGACY_OPT_TO_IMAGE[filename]) {
      return LEGACY_OPT_TO_IMAGE[filename];
    }
    if (NON_FOOD_UI_OPT_FILES.has(filename)) {
      return `assets/opt/${filename}`;
    }
    return getMappedFoodImage(fallbackId, fallbackName);
  }

  if (lower.startsWith('assets/') || lower.startsWith('src/assets/')) {
    return getMappedFoodImage(fallbackId, fallbackName);
  }

  return clean;
}

export function isLegacyWrongSeedImage(itemId: string, currentImg: string): boolean {
  const trimmed = (currentImg || '').trim();
  if (!trimmed || trimmed === PLACEHOLDER_IMAGE_TOKEN) return true;
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return false;
  }
  if (trimmed.startsWith('/')) return true;

  const clean = trimmed.replace(/^(?:\.\/|\/)+/, '');
  const lower = clean.toLowerCase();

  // Any uppercase or space in image path is invalid for case-sensitive GitHub Pages
  if (clean !== lower || /\s/.test(clean)) return true;

  // Legacy food assets from assets/opt/ or src/assets/ must upgrade to images/*.webp
  if (lower.startsWith('assets/opt/')) {
    const file = lower.slice('assets/opt/'.length).split(/[?#]/)[0];
    if (!NON_FOOD_UI_OPT_FILES.has(file)) return true;
  }
  if (lower.startsWith('src/assets/')) return true;

  // Check if canonical mapping expects a specific image
  const expected = CANONICAL_IMAGE_BY_ID[itemId];
  if (expected && lower !== expected) {
    return true;
  }

  return false;
}

export function needsMenuV2Migration(products: CatalogItem[]): boolean {
  if (products.length === 0) return false;
  const hasThousandIsland = products.some((p) => p.id === 'thousand-island-dip');
  const legacyCombinedDip = products.find(
    (p) =>
      p.id === 'garlic-mayo-dip' &&
      p.name.toLowerCase().includes('thousand')
  );
  const hasLegacyWrongImage = products.some((p) =>
    isLegacyWrongSeedImage(p.id, p.img)
  );
  const hasInvalidSmallPizza = products.some(
    (p) => NO_SMALL_PIZZA_IDS.has(p.id) && p.prices?.S !== undefined
  );
  return (
    !hasThousandIsland ||
    Boolean(legacyCombinedDip) ||
    hasLegacyWrongImage ||
    hasInvalidSmallPizza
  );
}

export function reconcileCatalogWithMenuUpdates(
  products: CatalogItem[],
  seedCatalog: CatalogItem[],
  _baseUrl = ''
): CatalogItem[] {
  const seedById = new Map<string, CatalogItem>(
    seedCatalog.map((s) => [s.id, s])
  );
  const hasDipSplitMigration =
    !products.some((p) => p.id === 'thousand-island-dip') ||
    products.some(
      (p) =>
        p.id === 'garlic-mayo-dip' && p.name.toLowerCase().includes('thousand')
    );

  const mapped: CatalogItem[] = [];
  let hasThousandIsland = products.some((p) => p.id === 'thousand-island-dip');

  for (const item of products) {
    const seedMatch = seedById.get(item.id);
    const shouldReplaceImg = isLegacyWrongSeedImage(item.id, item.img);
    const nextImg = shouldReplaceImg
      ? resolveCatalogAssetUrl(seedMatch?.img || '', item.id, item.name)
      : resolveCatalogAssetUrl(item.img, item.id, item.name);

    const nextPrices =
      NO_SMALL_PIZZA_IDS.has(item.id) && item.prices?.S !== undefined && seedMatch
        ? { ...seedMatch.prices }
        : item.prices;

    if (
      item.id === 'garlic-mayo-dip' &&
      item.name.toLowerCase().includes('thousand')
    ) {
      if (!hasThousandIsland) {
        const thousandSeed = seedById.get('thousand-island-dip');
        if (thousandSeed) {
          mapped.push({
            ...thousandSeed,
            img: resolveCatalogAssetUrl(thousandSeed.img, thousandSeed.id, thousandSeed.name),
          });
          hasThousandIsland = true;
        }
      }
      const garlicSeed = seedById.get('garlic-mayo-dip');
      mapped.push({
        ...item,
        name: garlicSeed?.name ?? 'Garlic Mayo Dip',
        desc: garlicSeed?.desc ?? 'Creamy roasted garlic mayo dipping sauce.',
        prices: garlicSeed?.prices ?? { base: 50 },
        img: resolveCatalogAssetUrl(
          garlicSeed?.img ?? FOOD_IMAGE_FILES.friedWings,
          'garlic-mayo-dip',
          'Garlic Mayo Dip'
        ),
        sortOrder: garlicSeed?.sortOrder ?? item.sortOrder,
      });
      continue;
    }

    if (hasDipSplitMigration && seedMatch) {
      mapped.push({
        ...item,
        name: seedMatch.name,
        prices: { ...seedMatch.prices },
        desc: seedMatch.desc,
        included: seedMatch.included ? [...seedMatch.included] : item.included,
        img: nextImg,
        sortOrder: seedMatch.sortOrder ?? item.sortOrder,
      });
      continue;
    }

    if (nextImg !== item.img || nextPrices !== item.prices) {
      mapped.push({
        ...item,
        img: nextImg,
        prices: nextPrices,
      });
      continue;
    }

    mapped.push(item);
  }

  return mapped.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}
