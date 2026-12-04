import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { SEED_CATALOG, SEED_CATEGORIES, SEED_SETTINGS } from './src/store/seed.ts';
import type {
  CatalogItem,
  CategoryRecord,
  ProductPrices,
  ProductStatus,
  SiteSettings,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'flavorist.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_STATUSES: ProductStatus[] = ['available', 'out_of_stock', 'hidden'];

// Initialize SQLite database
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    cat TEXT NOT NULL,
    img TEXT NOT NULL,
    price_base INTEGER,
    price_s INTEGER,
    price_m INTEGER,
    price_l INTEGER,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'available',
    is_deal INTEGER NOT NULL DEFAULT 0,
    included_json TEXT,
    start_date TEXT,
    end_date TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    phone1 TEXT NOT NULL,
    phone2 TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    address TEXT NOT NULL,
    opening_hours TEXT NOT NULL,
    logo_url TEXT NOT NULL,
    hero_banner_url TEXT NOT NULL,
    free_delivery INTEGER NOT NULL DEFAULT 1
  );
`);

function normalizeAssetUrl(raw: string): string {
  if (raw.startsWith('./assets/')) {
    return '/' + raw.slice(2);
  }
  return raw;
}

function seedDatabaseIfEmpty(): void {
  const catCountRow = db.prepare('SELECT COUNT(*) as cnt FROM categories').get() as {
    cnt: number;
  };
  if (catCountRow.cnt === 0) {
    const insertCat = db.prepare(
      'INSERT INTO categories (id, name, sort_order) VALUES (?, ?, ?)'
    );
    for (const c of SEED_CATEGORIES) {
      insertCat.run(c.id, c.name, c.sortOrder);
    }
  }

  const prodCountRow = db.prepare('SELECT COUNT(*) as cnt FROM products').get() as {
    cnt: number;
  };
  if (prodCountRow.cnt === 0) {
    const insertProd = db.prepare(`
      INSERT INTO products (
        id, name, cat, img, price_base, price_s, price_m, price_l,
        description, status, is_deal, included_json, start_date, end_date, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    SEED_CATALOG.forEach((p, idx) => {
      insertProd.run(
        p.id,
        p.name,
        p.cat,
        normalizeAssetUrl(p.img),
        p.prices.base ?? null,
        p.prices.S ?? null,
        p.prices.M ?? null,
        p.prices.L ?? null,
        p.desc,
        p.status,
        p.isDeal ? 1 : 0,
        p.included ? JSON.stringify(p.included) : null,
        p.startDate ?? null,
        p.endDate ?? null,
        p.sortOrder ?? idx + 1
      );
    });
  }

  const settingsRow = db.prepare('SELECT COUNT(*) as cnt FROM settings WHERE id = 1').get() as {
    cnt: number;
  };
  if (settingsRow.cnt === 0) {
    db.prepare(`
      INSERT INTO settings (
        id, phone1, phone2, whatsapp, address, opening_hours, logo_url, hero_banner_url, free_delivery
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      SEED_SETTINGS.phone1,
      SEED_SETTINGS.phone2,
      SEED_SETTINGS.whatsapp,
      SEED_SETTINGS.address,
      SEED_SETTINGS.openingHours,
      normalizeAssetUrl(SEED_SETTINGS.logoUrl),
      normalizeAssetUrl(SEED_SETTINGS.heroBannerUrl),
      SEED_SETTINGS.freeDelivery ? 1 : 0
    );
  }

  // Migrate any stale external AIDA image URLs to local WebP assets
  const updateProdImg = db.prepare('UPDATE products SET img = ? WHERE id = ? AND img LIKE ?');
  for (const p of SEED_CATALOG) {
    updateProdImg.run(normalizeAssetUrl(p.img), p.id, 'https://lh3.googleusercontent.com/aida/%');
  }
  db.prepare(
    'UPDATE settings SET hero_banner_url = ? WHERE id = 1 AND hero_banner_url LIKE ?'
  ).run(normalizeAssetUrl(SEED_SETTINGS.heroBannerUrl), 'https://lh3.googleusercontent.com/aida/%');
}

seedDatabaseIfEmpty();

// Password hashing & timing-safe verification
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const expected = Buffer.from(hexKey, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

interface SessionPayload {
  sub: string;
  v: number;
  jti: string;
  exp: number;
}

const revokedTokens = new Set<string>();
let envSessionVersion = 1;

function signSessionToken(email: string, version: number): string {
  const payload: SessionPayload = {
    sub: email,
    v: version,
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.sub || typeof payload.exp !== 'number' || !payload.jti) return null;
    if (Date.now() > payload.exp) return null;
    if (revokedTokens.has(payload.jti)) return null;

    const envCreds = getEnvAdminCreds();
    if (envCreds) {
      if (payload.sub !== envCreds.email || payload.v !== envSessionVersion) return null;
      return payload;
    }

    const row = db
      .prepare('SELECT email, token_version FROM admin_users WHERE lower(email) = lower(?)')
      .get(payload.sub) as { email: string; token_version: number } | undefined;
    if (!row || row.token_version !== payload.v) return null;
    return payload;
  } catch {
    return null;
  }
}

function getEnvAdminCreds(): { email: string; password: string } | null {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (email && password) {
    return { email, password };
  }
  return null;
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/assets/')) return true;
  if (trimmed.startsWith('./assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function deleteUploadIfUnused(imgUrl: string | null | undefined): void {
  if (!imgUrl || !imgUrl.startsWith('/uploads/')) return;
  const fileName = path.basename(imgUrl);
  if (!fileName || fileName === '.' || fileName === '..') return;
  const targetPath = path.resolve(UPLOADS_DIR, fileName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) return;

  const prodRef = db
    .prepare('SELECT COUNT(*) as cnt FROM products WHERE img = ?')
    .get(imgUrl) as { cnt: number };
  const setRef = db
    .prepare('SELECT COUNT(*) as cnt FROM settings WHERE logo_url = ? OR hero_banner_url = ?')
    .get(imgUrl, imgUrl) as { cnt: number };
  if (prodRef.cnt > 0 || setRef.cnt > 0) return;

  try {
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  } catch {
    // ignore unlink failure on missing file
  }
}

function mapProductRow(row: Record<string, unknown>): CatalogItem {
  const prices: ProductPrices = {};
  if (typeof row.price_base === 'number') prices.base = row.price_base;
  if (typeof row.price_s === 'number') prices.S = row.price_s;
  if (typeof row.price_m === 'number') prices.M = row.price_m;
  if (typeof row.price_l === 'number') prices.L = row.price_l;

  let included: string[] | undefined;
  if (typeof row.included_json === 'string' && row.included_json) {
    try {
      const parsed = JSON.parse(row.included_json);
      if (Array.isArray(parsed)) {
        included = parsed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      included = undefined;
    }
  }

  const status = (
    ALLOWED_STATUSES.includes(row.status as ProductStatus) ? row.status : 'available'
  ) as ProductStatus;

  return {
    id: String(row.id),
    name: String(row.name),
    cat: String(row.cat),
    img: String(row.img),
    prices,
    desc: String(row.description),
    status,
    available: status === 'available',
    isDeal: Boolean(row.is_deal),
    included,
    startDate: typeof row.start_date === 'string' && row.start_date ? row.start_date : undefined,
    endDate: typeof row.end_date === 'string' && row.end_date ? row.end_date : undefined,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
  };
}

function getAllCategories(): CategoryRecord[] {
  const rows = db
    .prepare('SELECT id, name, sort_order FROM categories ORDER BY sort_order ASC, name ASC')
    .all() as Array<{ id: string; name: string; sort_order: number }>;
  return rows.map((r) => ({ id: r.id, name: r.name, sortOrder: r.sort_order }));
}

function getAllProducts(): CatalogItem[] {
  const rows = db
    .prepare('SELECT * FROM products ORDER BY sort_order ASC, name ASC')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapProductRow);
}

function getSiteSettings(): SiteSettings {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as {
    phone1: string;
    phone2: string;
    whatsapp: string;
    address: string;
    opening_hours: string;
    logo_url: string;
    hero_banner_url: string;
    free_delivery: number;
  };
  return {
    phone1: row.phone1,
    phone2: row.phone2,
    whatsapp: row.whatsapp,
    address: row.address,
    openingHours: row.opening_hours,
    logoUrl: row.logo_url,
    heroBannerUrl: row.hero_banner_url,
    freeDelivery: Boolean(row.free_delivery),
  };
}

function isDealWithinDates(item: CatalogItem): boolean {
  if (!item.isDeal) return true;
  const today = new Date().toISOString().slice(0, 10);
  if (item.startDate && today < item.startDate) return false;
  if (item.endDate && today > item.endDate) return false;
  return true;
}

function slugifyCategory(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `cat-${Date.now()}`;
}

function parsePositiveInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

interface AuthedRequest extends Request {
  adminSession?: SessionPayload;
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    return;
  }
  req.adminSession = payload;
  next();
}

const app = express();
app.use(express.json({ limit: '8mb' }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '30d' }));

// Public Storefront API
app.get('/api/store', (_req: Request, res: Response) => {
  const categories = getAllCategories();
  const allProducts = getAllProducts();
  const products = allProducts.filter((p) => p.status !== 'hidden' && isDealWithinDates(p));
  const settings = getSiteSettings();
  res.json({ categories, products, settings });
});

// Admin Auth Status (public check if first-run setup needed)
app.get('/api/admin/status', (_req: Request, res: Response) => {
  const envCreds = getEnvAdminCreds();
  if (envCreds) {
    res.json({ initialized: true, envManaged: true });
    return;
  }
  const row = db.prepare('SELECT COUNT(*) as cnt FROM admin_users').get() as { cnt: number };
  res.json({ initialized: row.cnt > 0, envManaged: false });
});

// First-run Admin Setup (locks permanently after first admin is created)
app.post('/api/admin/setup', (req: Request, res: Response) => {
  if (getEnvAdminCreds()) {
    res.status(409).json({ error: 'Admin account is managed via server secrets.' });
    return;
  }
  const row = db.prepare('SELECT COUNT(*) as cnt FROM admin_users').get() as { cnt: number };
  if (row.cnt > 0) {
    res.status(409).json({ error: 'Admin account already exists. Please log in.' });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !email.includes('@') || email.length > 150) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const now = new Date().toISOString();
  const hash = hashPassword(password);
  try {
    db.prepare(
      'INSERT INTO admin_users (email, password_hash, token_version, created_at, updated_at) VALUES (?, ?, 1, ?, ?)'
    ).run(email, hash, now, now);
  } catch {
    res.status(409).json({ error: 'Admin account already initialized.' });
    return;
  }

  const token = signSessionToken(email, 1);
  res.status(201).json({ token, email, envManaged: false });
});

// Admin Login
app.post('/api/admin/login', (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const envCreds = getEnvAdminCreds();
  if (envCreds) {
    const emailOk = timingSafeStringEqual(email, envCreds.email);
    const passOk = timingSafeStringEqual(password, envCreds.password);
    if (!emailOk || !passOk) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signSessionToken(envCreds.email, envSessionVersion);
    res.json({ token, email: envCreds.email, envManaged: true });
    return;
  }

  const user = db
    .prepare('SELECT email, password_hash, token_version FROM admin_users WHERE lower(email) = lower(?)')
    .get(email) as { email: string; password_hash: string; token_version: number } | undefined;

  if (!user || !verifyPasswordHash(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signSessionToken(user.email, user.token_version);
  res.json({ token, email: user.email, envManaged: false });
});

app.get('/api/admin/me', requireAdmin, (req: AuthedRequest, res: Response) => {
  res.json({
    email: req.adminSession!.sub,
    envManaged: Boolean(getEnvAdminCreds()),
  });
});

app.post('/api/admin/logout', requireAdmin, (req: AuthedRequest, res: Response) => {
  if (req.adminSession?.jti) {
    revokedTokens.add(req.adminSession.jti);
  }
  res.json({ ok: true });
});

app.post('/api/admin/change-password', requireAdmin, (req: AuthedRequest, res: Response) => {
  if (getEnvAdminCreds()) {
    res.status(400).json({
      error: 'Admin password is set via environment secrets and must be updated there.',
    });
    return;
  }

  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!currentPassword || newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({
      error: 'Current password is required and new password must be at least 8 characters.',
    });
    return;
  }

  const email = req.adminSession!.sub;
  const user = db
    .prepare('SELECT id, password_hash, token_version FROM admin_users WHERE lower(email) = lower(?)')
    .get(email) as { id: number; password_hash: string; token_version: number } | undefined;

  if (!user || !verifyPasswordHash(currentPassword, user.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  const nextHash = hashPassword(newPassword);
  const nextVersion = user.token_version + 1;
  db.prepare(
    'UPDATE admin_users SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?'
  ).run(nextHash, nextVersion, new Date().toISOString(), user.id);

  if (req.adminSession?.jti) {
    revokedTokens.add(req.adminSession.jti);
  }
  const token = signSessionToken(email, nextVersion);
  res.json({ ok: true, token });
});

// Protected Admin Data Fetch
app.get('/api/admin/data', requireAdmin, (_req: AuthedRequest, res: Response) => {
  res.json({
    categories: getAllCategories(),
    products: getAllProducts(),
    settings: getSiteSettings(),
  });
});

// Protected Image Upload (JPG, PNG, WebP only, max 5 MB)
app.post('/api/admin/upload', requireAdmin, (req: AuthedRequest, res: Response) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Only JPG, PNG, and WebP images are allowed.' });
    return;
  }

  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    res.status(400).json({ error: 'Image must be smaller than 5 MB.' });
    return;
  }

  // Verify magic bytes
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isJpeg =
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;

  if (
    (mime === 'image/webp' && !isWebp) ||
    (mime === 'image/jpeg' && !isJpeg) ||
    (mime === 'image/png' && !isPng)
  ) {
    res.status(400).json({ error: 'Invalid image file signature.' });
    return;
  }

  const ext = mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg';
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, fileName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid file destination.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  res.status(201).json({ url: `/uploads/${fileName}` });
});

// Products CRUD
app.post('/api/admin/products', requireAdmin, (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const cat = typeof req.body?.cat === 'string' ? req.body.cat.trim() : '';
  const desc = typeof req.body?.desc === 'string' ? req.body.desc.trim() : '';
  const img = typeof req.body?.img === 'string' ? req.body.img.trim() : '';
  const status = (req.body?.status || 'available') as ProductStatus;

  if (!name || name.length > 120) {
    res.status(400).json({ error: 'Product name is required (max 120 chars).' });
    return;
  }
  const catExists = db.prepare('SELECT id FROM categories WHERE id = ?').get(cat);
  if (!catExists) {
    res.status(400).json({ error: 'Please select a valid category.' });
    return;
  }
  if (!ALLOWED_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Invalid product status.' });
    return;
  }
  if (!isSafeImageUrl(img)) {
    res.status(400).json({ error: 'Please provide or upload a valid product image.' });
    return;
  }

  const prices = req.body?.prices || {};
  const priceBase = parsePositiveInt(prices.base);
  const priceS = parsePositiveInt(prices.S);
  const priceM = parsePositiveInt(prices.M);
  const priceL = parsePositiveInt(prices.L);

  if (priceBase === null && priceS === null && priceM === null && priceL === null) {
    res.status(400).json({ error: 'Please enter a valid price.' });
    return;
  }

  const maxSortRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM products')
    .get() as { m: number };
  const id = `${slugifyCategory(name)}-${crypto.randomUUID().slice(0, 6)}`;

  db.prepare(`
    INSERT INTO products (
      id, name, cat, img, price_base, price_s, price_m, price_l,
      description, status, is_deal, included_json, start_date, end_date, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL, ?)
  `).run(
    id,
    name,
    cat,
    img,
    priceBase,
    priceS,
    priceM,
    priceL,
    desc || 'Freshly prepared at Flavorist.',
    status,
    maxSortRow.m + 1
  );

  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.status(201).json({ product: mapProductRow(created) });
});

app.put('/api/admin/products/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const cat = typeof req.body?.cat === 'string' ? req.body.cat.trim() : '';
  const desc = typeof req.body?.desc === 'string' ? req.body.desc.trim() : '';
  const img = typeof req.body?.img === 'string' ? req.body.img.trim() : '';
  const status = (req.body?.status || 'available') as ProductStatus;

  if (!name || name.length > 120) {
    res.status(400).json({ error: 'Product name is required (max 120 chars).' });
    return;
  }
  const catExists = db.prepare('SELECT id FROM categories WHERE id = ?').get(cat);
  if (!catExists) {
    res.status(400).json({ error: 'Please select a valid category.' });
    return;
  }
  if (!ALLOWED_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Invalid product status.' });
    return;
  }
  if (!isSafeImageUrl(img)) {
    res.status(400).json({ error: 'Invalid product image.' });
    return;
  }

  const prices = req.body?.prices || {};
  const priceBase = parsePositiveInt(prices.base);
  const priceS = parsePositiveInt(prices.S);
  const priceM = parsePositiveInt(prices.M);
  const priceL = parsePositiveInt(prices.L);

  if (priceBase === null && priceS === null && priceM === null && priceL === null) {
    res.status(400).json({ error: 'Please enter a valid price.' });
    return;
  }

  const oldImg = typeof existing.img === 'string' ? existing.img : '';

  db.prepare(`
    UPDATE products
    SET name = ?, cat = ?, img = ?, price_base = ?, price_s = ?, price_m = ?, price_l = ?,
        description = ?, status = ?
    WHERE id = ?
  `).run(
    name,
    cat,
    img,
    priceBase,
    priceS,
    priceM,
    priceL,
    desc || 'Freshly prepared at Flavorist.',
    status,
    id
  );

  if (oldImg && oldImg !== img) {
    deleteUploadIfUnused(oldImg);
  }

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.json({ product: mapProductRow(updated) });
});

app.patch('/api/admin/products/:id/price', requireAdmin, (req: AuthedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const prices = req.body?.prices || {};
  const priceBase = parsePositiveInt(prices.base);
  const priceS = parsePositiveInt(prices.S);
  const priceM = parsePositiveInt(prices.M);
  const priceL = parsePositiveInt(prices.L);

  if (priceBase === null && priceS === null && priceM === null && priceL === null) {
    res.status(400).json({ error: 'Please provide valid prices.' });
    return;
  }

  db.prepare(
    'UPDATE products SET price_base = ?, price_s = ?, price_m = ?, price_l = ? WHERE id = ?'
  ).run(priceBase, priceS, priceM, priceL, id);

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.json({ product: mapProductRow(updated) });
});

app.delete('/api/admin/products/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT img FROM products WHERE id = ?').get(id) as
    | { img: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  deleteUploadIfUnused(existing.img);
  res.json({ ok: true });
});

// Bulk Category Price Adjustment (% or Rs.)
app.post('/api/admin/pricing/bulk', requireAdmin, (req: AuthedRequest, res: Response) => {
  const categoryId = typeof req.body?.categoryId === 'string' ? req.body.categoryId.trim() : '';
  const mode = req.body?.mode === 'percent' ? 'percent' : req.body?.mode === 'fixed' ? 'fixed' : '';
  const direction =
    req.body?.direction === 'increase'
      ? 'increase'
      : req.body?.direction === 'decrease'
      ? 'decrease'
      : '';
  const amount = Number(req.body?.amount);

  if (!categoryId || !mode || !direction || !Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Invalid bulk price update parameters.' });
    return;
  }

  const rows = db
    .prepare('SELECT id, price_base, price_s, price_m, price_l FROM products WHERE cat = ?')
    .all(categoryId) as Array<{
    id: string;
    price_base: number | null;
    price_s: number | null;
    price_m: number | null;
    price_l: number | null;
  }>;

  if (rows.length === 0) {
    res.status(400).json({ error: 'No products found in that category.' });
    return;
  }

  const adjust = (val: number | null): number | null => {
    if (val === null) return null;
    const delta = mode === 'percent' ? (val * amount) / 100 : amount;
    const next = direction === 'increase' ? val + delta : val - delta;
    return Math.max(1, Math.round(next));
  };

  const updateStmt = db.prepare(
    'UPDATE products SET price_base = ?, price_s = ?, price_m = ?, price_l = ? WHERE id = ?'
  );

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      updateStmt.run(
        adjust(r.price_base),
        adjust(r.price_s),
        adjust(r.price_m),
        adjust(r.price_l),
        r.id
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ updatedCount: rows.length, products: getAllProducts() });
});

// Categories CRUD & Reorder
app.post('/api/admin/categories', requireAdmin, (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 60) {
    res.status(400).json({ error: 'Category name is required (max 60 chars).' });
    return;
  }

  let id = slugifyCategory(name);
  const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(id);
  if (existing) {
    id = `${id}-${crypto.randomUUID().slice(0, 4)}`;
  }

  const maxSortRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM categories')
    .get() as { m: number };
  db.prepare('INSERT INTO categories (id, name, sort_order) VALUES (?, ?, ?)').run(
    id,
    name,
    maxSortRow.m + 1
  );

  res.status(201).json({ categories: getAllCategories() });
});

app.put('/api/admin/categories/reorder', requireAdmin, (req: AuthedRequest, res: Response) => {
  const orderedIds = Array.isArray(req.body?.orderedIds)
    ? req.body.orderedIds.filter((x: unknown): x is string => typeof x === 'string')
    : [];
  if (orderedIds.length === 0) {
    res.status(400).json({ error: 'Invalid category order.' });
    return;
  }

  const stmt = db.prepare('UPDATE categories SET sort_order = ? WHERE id = ?');
  db.exec('BEGIN');
  try {
    orderedIds.forEach((catId: string, idx: number) => {
      stmt.run(idx + 1, catId);
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ categories: getAllCategories() });
});

app.put('/api/admin/categories/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const { id } = req.params;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 60) {
    res.status(400).json({ error: 'Category name is required (max 60 chars).' });
    return;
  }
  const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id);
  res.json({ categories: getAllCategories() });
});

app.delete('/api/admin/categories/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }

  const prodRows = db
    .prepare('SELECT id, img FROM products WHERE cat = ?')
    .all(id) as Array<{ id: string; img: string }>;

  if (prodRows.length > 0) {
    const action = req.body?.action;
    if (action === 'move') {
      const targetCategoryId =
        typeof req.body?.targetCategoryId === 'string' ? req.body.targetCategoryId.trim() : '';
      if (!targetCategoryId || targetCategoryId === id) {
        res.status(400).json({ error: 'Please select a different target category.' });
        return;
      }
      const targetExists = db
        .prepare('SELECT id FROM categories WHERE id = ?')
        .get(targetCategoryId);
      if (!targetExists) {
        res.status(400).json({ error: 'Target category does not exist.' });
        return;
      }
      db.prepare('UPDATE products SET cat = ? WHERE cat = ?').run(targetCategoryId, id);
    } else if (action === 'delete') {
      db.prepare('DELETE FROM products WHERE cat = ?').run(id);
      for (const p of prodRows) {
        deleteUploadIfUnused(p.img);
      }
    } else {
      res.status(409).json({
        error: 'Category has products.',
        count: prodRows.length,
      });
      return;
    }
  }

  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ categories: getAllCategories(), products: getAllProducts() });
});

// Deals CRUD (stored as is_deal = 1 in products table)
app.post('/api/admin/deals', requireAdmin, (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const img = typeof req.body?.img === 'string' ? req.body.img.trim() : '';
  const price = parsePositiveInt(req.body?.price);
  const included = Array.isArray(req.body?.included)
    ? req.body.included
        .filter((x: unknown): x is string => typeof x === 'string')
        .map((x: string) => x.trim())
        .filter(Boolean)
    : [];
  const active = req.body?.active !== false;
  const startDate =
    typeof req.body?.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.startDate)
      ? req.body.startDate
      : null;
  const endDate =
    typeof req.body?.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.endDate)
      ? req.body.endDate
      : null;

  if (!name || name.length > 120) {
    res.status(400).json({ error: 'Deal name is required.' });
    return;
  }
  if (price === null || price <= 0) {
    res.status(400).json({ error: 'Please enter a valid deal price.' });
    return;
  }
  if (!isSafeImageUrl(img)) {
    res.status(400).json({ error: 'Please provide or upload a valid deal image.' });
    return;
  }

  const dealsCat = db.prepare('SELECT id FROM categories WHERE id = ?').get('deals') as
    | { id: string }
    | undefined;
  const firstCat = db
    .prepare('SELECT id FROM categories ORDER BY sort_order ASC LIMIT 1')
    .get() as { id: string } | undefined;
  const catId = dealsCat?.id || firstCat?.id || 'deals';

  const maxSortRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM products')
    .get() as { m: number };
  const id = `deal-${slugifyCategory(name)}-${crypto.randomUUID().slice(0, 5)}`;
  const desc = included.length > 0 ? `${included.join(' + ')}.` : 'Special Flavorist Deal.';
  const status: ProductStatus = active ? 'available' : 'hidden';

  db.prepare(`
    INSERT INTO products (
      id, name, cat, img, price_base, price_s, price_m, price_l,
      description, status, is_deal, included_json, start_date, end_date, sort_order
    ) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, 1, ?, ?, ?, ?)
  `).run(
    id,
    name,
    catId,
    img,
    price,
    desc,
    status,
    JSON.stringify(included),
    startDate,
    endDate,
    maxSortRow.m + 1
  );

  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.status(201).json({ deal: mapProductRow(created) });
});

app.put('/api/admin/deals/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM products WHERE id = ? AND is_deal = 1').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Deal not found.' });
    return;
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const img = typeof req.body?.img === 'string' ? req.body.img.trim() : '';
  const price = parsePositiveInt(req.body?.price);
  const included = Array.isArray(req.body?.included)
    ? req.body.included
        .filter((x: unknown): x is string => typeof x === 'string')
        .map((x: string) => x.trim())
        .filter(Boolean)
    : [];
  const active = req.body?.active !== false;
  const startDate =
    typeof req.body?.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.startDate)
      ? req.body.startDate
      : null;
  const endDate =
    typeof req.body?.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.endDate)
      ? req.body.endDate
      : null;

  if (!name || name.length > 120) {
    res.status(400).json({ error: 'Deal name is required.' });
    return;
  }
  if (price === null || price <= 0) {
    res.status(400).json({ error: 'Please enter a valid deal price.' });
    return;
  }
  if (!isSafeImageUrl(img)) {
    res.status(400).json({ error: 'Invalid deal image.' });
    return;
  }

  const desc = included.length > 0 ? `${included.join(' + ')}.` : 'Special Flavorist Deal.';
  const status: ProductStatus = active ? 'available' : 'hidden';
  const oldImg = typeof existing.img === 'string' ? existing.img : '';

  db.prepare(`
    UPDATE products
    SET name = ?, img = ?, price_base = ?, description = ?, status = ?,
        included_json = ?, start_date = ?, end_date = ?
    WHERE id = ? AND is_deal = 1
  `).run(name, img, price, desc, status, JSON.stringify(included), startDate, endDate, id);

  if (oldImg && oldImg !== img) {
    deleteUploadIfUnused(oldImg);
  }

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.json({ deal: mapProductRow(updated) });
});

app.delete('/api/admin/deals/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT img FROM products WHERE id = ? AND is_deal = 1').get(id) as
    | { img: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Deal not found.' });
    return;
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  deleteUploadIfUnused(existing.img);
  res.json({ ok: true });
});

// Basic Settings Update
app.put('/api/admin/settings', requireAdmin, (req: AuthedRequest, res: Response) => {
  const current = getSiteSettings();
  const phone1 = typeof req.body?.phone1 === 'string' ? req.body.phone1.trim() : '';
  const phone2 = typeof req.body?.phone2 === 'string' ? req.body.phone2.trim() : '';
  const whatsapp = typeof req.body?.whatsapp === 'string' ? req.body.whatsapp.trim() : '';
  const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
  const openingHours =
    typeof req.body?.openingHours === 'string' ? req.body.openingHours.trim() : '';
  const logoUrl = typeof req.body?.logoUrl === 'string' ? req.body.logoUrl.trim() : '';
  const heroBannerUrl =
    typeof req.body?.heroBannerUrl === 'string' ? req.body.heroBannerUrl.trim() : '';
  const freeDelivery = Boolean(req.body?.freeDelivery);

  if (!phone1 || !whatsapp || !address || !openingHours) {
    res.status(400).json({ error: 'Phone, WhatsApp, address, and opening hours are required.' });
    return;
  }
  if (!isSafeImageUrl(logoUrl) || !isSafeImageUrl(heroBannerUrl)) {
    res.status(400).json({ error: 'Invalid logo or hero banner image URL.' });
    return;
  }

  db.prepare(`
    UPDATE settings
    SET phone1 = ?, phone2 = ?, whatsapp = ?, address = ?, opening_hours = ?,
        logo_url = ?, hero_banner_url = ?, free_delivery = ?
    WHERE id = 1
  `).run(
    phone1,
    phone2,
    whatsapp,
    address,
    openingHours,
    logoUrl,
    heroBannerUrl,
    freeDelivery ? 1 : 0
  );

  if (current.logoUrl !== logoUrl) deleteUploadIfUnused(current.logoUrl);
  if (current.heroBannerUrl !== heroBannerUrl) deleteUploadIfUnused(current.heroBannerUrl);

  res.json({ settings: getSiteSettings() });
});

// Reject unknown /api/* routes cleanly
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer(): Promise<void> {
  app.use((req: Request, res: Response, next: NextFunction) => {
    const qIdx = req.url.indexOf('?');
    const rawPath = qIdx === -1 ? req.url : req.url.slice(0, qIdx);
    if (rawPath === '/admin/') {
      const qs = qIdx === -1 ? '' : req.url.slice(qIdx);
      res.redirect(301, `/admin${qs}`);
      return;
    }
    next();
  });

  if (IS_PROD) {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Flavorist server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
