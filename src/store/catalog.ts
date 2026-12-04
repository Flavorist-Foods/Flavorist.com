import { CatalogItem, CartItem, CategoryRecord, CustomerRecord, OrderRecord } from '../types';
import { SEED_CATALOG, SEED_CATEGORIES, SEED_IMAGES, SEED_SETTINGS } from './seed';

const BASE_URL = import.meta.env?.BASE_URL ?? './';
const optAsset = (file: string) => `${BASE_URL}assets/opt/${file}`;

export const IMAGES = {
  brandLogo: optAsset('brand_logo.webp'),
  heroFeast: SEED_IMAGES.heroFeast,
  dealZingerCombo: SEED_IMAGES.dealZingerCombo,
  zingerBurger: SEED_IMAGES.zingerBurger,
  zingerCheeseBurger: SEED_IMAGES.zingerCheeseBurger,
  chickenCheeseShawarma: SEED_IMAGES.chickenCheeseShawarma,
  loadedFries: SEED_IMAGES.loadedFries,
  malaiBotiPizza: SEED_IMAGES.malaiBotiPizza,
  chickenTikkaPizza: SEED_IMAGES.chickenTikkaPizza,
  stuffedCrustPizza: SEED_IMAGES.stuffedCrustPizza,
  shopFront: optAsset('shop_front.webp'),
  deliveryRider: optAsset('delivery_rider.webp'),
  dishesCollage: optAsset('dishes_collage.webp'),
  menuFlyer: optAsset('menu_flyer.webp'),
  pizzaFlyer: optAsset('pizza_flyer.webp'),
  parathaRoll: optAsset('item_paratha_roll.webp'),
  friedWings: optAsset('item_fried_wings.webp'),
};

export const DEFAULT_SETTINGS = {
  ...SEED_SETTINGS,
  logoUrl: IMAGES.brandLogo,
  heroBannerUrl: IMAGES.heroFeast,
};

export const INITIAL_CATEGORIES: CategoryRecord[] = SEED_CATEGORIES;

export const HERO_SLIDES = [
  { src: IMAGES.heroFeast, alt: 'Zinger Burger and Pizza Feast', itemName: 'Zinger Burger' },
  {
    src: IMAGES.deliveryRider,
    alt: 'Flavorist Free Home Delivery Rider at Shop 09, Canal Gardens',
    itemName: 'Zinger Deal No:1',
    keepOwnImage: true,
  },
  { src: IMAGES.malaiBotiPizza, alt: 'Malai Boti Pizza', itemName: 'Malai Boti' },
  { src: IMAGES.dealZingerCombo, alt: 'Zinger Deal No:1', itemName: 'Zinger Deal No:1' },
];

export const PIZZA_THUMBS = [
  { src: IMAGES.malaiBotiPizza, alt: 'Malai Boti Pizza' },
  { src: IMAGES.chickenTikkaPizza, alt: 'Chicken Tikka Pizza' },
  { src: IMAGES.stuffedCrustPizza, alt: 'Stuffed Crust Pizza' },
  { src: IMAGES.heroFeast, alt: 'Flavorist Pizza Feast' },
];

export const POPULAR_ITEM_NAMES = [
  'Zinger Burger',
  'Zinger Cheese Burger',
  'Chicken Cheese Shawarma',
  'Loaded Fries',
  'Malai Boti',
];

export const INITIAL_CATALOG: CatalogItem[] = SEED_CATALOG.map((item) => ({
  ...item,
  img: item.img.startsWith('./assets/opt/')
    ? optAsset(item.img.replace('./assets/opt/', ''))
    : item.img,
}));

export const INITIAL_CART: CartItem[] = [];

export const CUSTOMER_REVIEWS = [
  {
    quote:
      '"Zinger Deal No:1 is unbeatable for Rs. 550. Crispy chicken and hot fries arrived right on time in AA Block."',
    author: 'Hamza Tariq · Canal Gardens',
  },
  {
    quote:
      '"The Kabab Stuffed Crust is loaded with cheese and flavor. Our go-to family dinner spot every weekend."',
    author: 'Ayesha Siddiqui · Bahria Town',
  },
  {
    quote:
      '"Chicken Cheese Shawarma and Loaded Fries never miss. Super friendly staff and Free Home Delivery."',
    author: 'Bilal Mahmood · AA Block',
  },
];

export const INITIAL_ORDERS: OrderRecord[] = [];

export const INITIAL_CUSTOMERS: CustomerRecord[] = [];

export function getDisplayPrice(item: CatalogItem): string {
  if (item.prices.base !== undefined) {
    return `Rs. ${item.prices.base}`;
  }
  const first = item.prices.S ?? item.prices.M ?? item.prices.L ?? 0;
  return `From Rs. ${first}`;
}

export function getAdminPriceSummary(item: CatalogItem): string {
  if (item.prices.base !== undefined) {
    return `Rs. ${item.prices.base}`;
  }
  const parts: string[] = [];
  if (item.prices.S !== undefined) parts.push(`S Rs. ${item.prices.S}`);
  if (item.prices.M !== undefined) parts.push(`M Rs. ${item.prices.M}`);
  if (item.prices.L !== undefined) parts.push(`L Rs. ${item.prices.L}`);
  return parts.join(' / ');
}

export function sanitizePhoneHref(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

export function formatWhatsAppUrl(whatsapp: string, customText = 'Hi! Flavorist'): string {
  const digits = whatsapp.replace(/\D/g, '');
  const normalized = digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(customText)}`;
}

export function getTodayLocalYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isDealWithinSchedule(item: CatalogItem, todayYmd = getTodayLocalYmd()): boolean {
  if (!item.isDeal) return true;
  if (item.startDate && todayYmd < item.startDate) return false;
  if (item.endDate && todayYmd > item.endDate) return false;
  return true;
}

export function isItemVisibleToCustomers(item: CatalogItem): boolean {
  return item.status !== 'hidden' && isDealWithinSchedule(item);
}

export function isDealActiveNow(item: CatalogItem): boolean {
  return Boolean(item.isDeal) && item.status === 'available' && isDealWithinSchedule(item);
}
