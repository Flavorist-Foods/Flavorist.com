export type CategoryId = string;

export type FilterCategory = 'all' | string;

export type SizeKey = 'S' | 'M' | 'L';

export type ProductStatus = 'available' | 'out_of_stock' | 'hidden';

export interface CategoryRecord {
  id: string;
  name: string;
  sortOrder: number;
}

export interface ProductPrices {
  base?: number;
  S?: number;
  M?: number;
  L?: number;
}

export interface CatalogItem {
  id: string;
  name: string;
  cat: CategoryId;
  img: string;
  prices: ProductPrices;
  desc: string;
  status: ProductStatus;
  available: boolean;
  isDeal?: boolean;
  included?: string[];
  startDate?: string;
  endDate?: string;
  sortOrder?: number;
}

export interface SiteSettings {
  phone1: string;
  phone2: string;
  whatsapp: string;
  address: string;
  openingHours: string;
  logoUrl: string;
  heroBannerUrl: string;
  freeDelivery: boolean;
}

export interface CartItem {
  id: string;
  name: string;
  size: string;
  extras: string[];
  price: number;
  qty: number;
  img: string;
}

export type OrderStatus = 'New' | 'Preparing' | 'Out for Delivery' | 'Delivered' | 'Cancelled';

export interface OrderRecord {
  id: string;
  customerName: string;
  phone: string;
  address: string;
  area: 'Canal Gardens' | 'Other Area';
  mode: 'delivery' | 'pickup';
  paymentMethod: string;
  itemsSummary: string;
  total: number;
  status: OrderStatus;
  createdAt: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  ordersCount: number;
  area: string;
}

export type CustomerPage =
  | 'home'
  | 'menu'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'confirmation'
  | 'login'
  | 'about'
  | 'contact';

export type AdminTab = 'orders' | 'products' | 'categories' | 'deals' | 'settings' | 'security';
