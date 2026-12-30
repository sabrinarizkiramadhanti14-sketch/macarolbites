import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DatabaseSchema, ProductRecord, CategoryRecord } from './types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// Exact generated image paths from Phase 1
const IMG_CLASSIC = '/src/assets/images/risol_classic_cut_1798246363878.jpg';
const IMG_CHEESY = '/src/assets/images/risol_cheesy_pull_1798246364296.jpg';
const IMG_MIXBOX = '/src/assets/images/risol_mix_box_1798246364959.jpg';
const IMG_SAUCES = '/src/assets/images/addons_dipping_sauces_1798246365157.jpg';
const IMG_DESSERTS = '/src/assets/images/dessert_box_trio_1798246365934.jpg';

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function buildInitialSeed(): DatabaseSchema {
  const now = new Date().toISOString();

  const categories: CategoryRecord[] = [
    { id: 'cat-risol', slug: 'risol-macalognese', name: 'RISOL MACALOGNESE', sortOrder: 1, createdAt: now },
    { id: 'cat-addons', slug: 'add-ons', name: 'ADD-ONS', sortOrder: 2, createdAt: now },
    { id: 'cat-dessert', slug: 'dessert', name: 'DESSERT', sortOrder: 3, createdAt: now },
  ];

  const makeProduct = (
    id: string,
    categoryId: string,
    slug: string,
    name: string,
    price: number,
    stock: number,
    sortOrder: number,
    imageUrl: string,
    altText: string,
    cropPreset: ProductRecord['images'][number]['cropPreset'],
    isFeatured = false,
  ): ProductRecord => ({
    id,
    categoryId,
    slug,
    name,
    price,
    description: 'Deskripsi produk dapat diperbarui oleh Admin melalui Dashboard MacarolbitesKU.',
    stock,
    isFeatured,
    isActive: true,
    sortOrder,
    images: [
      {
        id: `img-${id}-1`,
        productId: id,
        url: imageUrl,
        altText,
        isPrimary: true,
        sortOrder: 0,
        cropPreset,
        createdAt: now,
      },
    ],
    variants: [],
    createdAt: now,
    updatedAt: now,
  });

  const products: ProductRecord[] = [
    // RISOL MACALOGNESE (Exact names & prices)
    makeProduct('prod-risol-original', 'cat-risol', 'original-10-pcs', 'Original 10 pcs', 45000, 30, 1, IMG_CLASSIC, 'Risol Macalognese Original 10 pcs', 'default', true),
    makeProduct('prod-risol-spicy', 'cat-risol', 'spicy-10-pcs', 'Spicy 10 pcs', 45000, 25, 2, IMG_CLASSIC, 'Risol Macalognese Spicy 10 pcs', 'default', false),
    makeProduct('prod-risol-meat', 'cat-risol', 'meat-10-pcs', 'Meat 10 pcs', 55000, 20, 3, IMG_CLASSIC, 'Risol Macalognese Meat 10 pcs', 'default', false),
    makeProduct('prod-risol-cheesy', 'cat-risol', 'cheesy-10-pcs', 'Cheesy 10 pcs', 75000, 18, 4, IMG_CHEESY, 'Risol Macalognese Cheesy 10 pcs', 'default', true),
    makeProduct('prod-risol-carbonara', 'cat-risol', 'carbonara-10-pcs', 'Carbonara 10 pcs', 75000, 18, 5, IMG_CHEESY, 'Risol Macalognese Carbonara 10 pcs', 'default', true),
    makeProduct('prod-risol-garlic', 'cat-risol', 'creamy-garlic-sauce-10-pcs', 'Creamy Garlic Sauce 10 pcs', 80000, 15, 6, IMG_CHEESY, 'Risol Macalognese Creamy Garlic Sauce 10 pcs', 'default', false),
    makeProduct('prod-risol-mixbox', 'cat-risol', 'mix-box-all-variant-10-pcs', 'Mix Box All Variant 10 pcs', 65000, 24, 7, IMG_MIXBOX, 'Risol Macalognese Mix Box All Variant 10 pcs', 'default', true),

    // ADD-ONS (Exact names & prices)
    makeProduct('prod-addon-cheese', 'cat-addons', 'extra-cheese-sauce', 'Extra Cheese Sauce', 5000, 60, 8, IMG_SAUCES, 'Extra Cheese Sauce', 'tl', false),
    makeProduct('prod-addon-spicy-mayo', 'cat-addons', 'spicy-mayo', 'Spicy Mayo', 5000, 60, 9, IMG_SAUCES, 'Spicy Mayo', 'tr', false),
    makeProduct('prod-addon-bolognese', 'cat-addons', 'extra-bolognese-sauce', 'Extra Bolognese Sauce', 7000, 50, 10, IMG_SAUCES, 'Extra Bolognese Sauce', 'bl', false),
    makeProduct('prod-addon-chili-oil', 'cat-addons', 'chili-oil', 'Chili Oil', 4000, 70, 11, IMG_SAUCES, 'Chili Oil', 'br', false),

    // DESSERT (Exact names & prices)
    makeProduct('prod-dessert-strawberry', 'cat-dessert', 'strawberry-cheesecake', 'Strawberry Cheesecake', 25000, 20, 12, IMG_DESSERTS, 'Strawberry Cheesecake', 'left', true),
    makeProduct('prod-dessert-chocolate', 'cat-dessert', 'chocolate-dessert-box', 'Chocolate Dessert Box', 23000, 20, 13, IMG_DESSERTS, 'Chocolate Dessert Box', 'center', false),
    makeProduct('prod-dessert-tiramisu', 'cat-dessert', 'tiramisu-dessert-box', 'Tiramisu Dessert Box', 20000, 20, 14, IMG_DESSERTS, 'Tiramisu Dessert Box', 'right', true),
  ];

  return {
    version: 1,
    adminSetupClaimed: false,
    users: [],
    addresses: [],
    categories,
    products,
    wishlists: [],
    cartItems: [],
    orders: [],
    notifications: [],
    bankAccount: {
      bankName: 'Bank Transfer (Atur di Dashboard Admin)',
      accountNumber: 'Belum dikonfigurasi',
      accountHolder: 'MacarolbitesKU',
    },
  };
}

let cachedDb: DatabaseSchema | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();

export function loadDatabase(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    cachedDb = buildInitialSeed();
    persistSync(cachedDb);
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as DatabaseSchema;
    if (!parsed || !Array.isArray(parsed.products)) {
      cachedDb = buildInitialSeed();
      persistSync(cachedDb);
      return cachedDb;
    }
    cachedDb = parsed;
    return cachedDb;
  } catch (err) {
    console.error('[store] Gagal membaca database, membuat salinan baru:', err);
    cachedDb = buildInitialSeed();
    persistSync(cachedDb);
    return cachedDb;
  }
}

function persistSync(db: DatabaseSchema): void {
  ensureDirs();
  const tmpFile = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

/**
 * Serialized atomic mutation helper: prevents race conditions,
 * negative stock, or double stock deductions on concurrent requests.
 */
export function mutateDatabase<T>(fn: (db: DatabaseSchema) => T | Promise<T>): Promise<T> {
  const task = writeQueue.then(async () => {
    const db = loadDatabase();
    const snapshot = JSON.stringify(db);
    try {
      const result = await fn(db);
      persistSync(db);
      return result;
    } catch (error) {
      // Roll back in-memory state if mutation threw
      cachedDb = JSON.parse(snapshot) as DatabaseSchema;
      throw error;
    }
  });
  writeQueue = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function formatOrderNumber(): string {
  const date = new Date();
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MBK-${yy}${mm}${dd}-${rand}`;
}

export function getShippingOptions(city = '') {
  const isLocal = /jakarta|depok|tangerang|bekasi|bogor|jabodetabek/i.test(city);
  return [
    {
      code: 'jne_reg',
      name: 'JNE Reguler (Estimasi Manual)',
      eta: isLocal ? '1–2 hari kerja' : '2–4 hari kerja',
      cost: isLocal ? 12000 : 22000,
      isLiveApi: false,
    },
    {
      code: 'jnt_exp',
      name: 'J&T Express (Estimasi Manual)',
      eta: isLocal ? '1–2 hari kerja' : '2–4 hari kerja',
      cost: isLocal ? 13000 : 24000,
      isLiveApi: false,
    },
    {
      code: 'sicepat_reg',
      name: 'SiCepat Reguler (Estimasi Manual)',
      eta: isLocal ? '1–2 hari kerja' : '2–3 hari kerja',
      cost: isLocal ? 11000 : 20000,
      isLiveApi: false,
    },
    {
      code: 'instan_manual',
      name: 'Kurir Instan / Ojek Online (Atur Manual)',
      eta: 'Hari yang sama (setelah konfirmasi admin)',
      cost: isLocal ? 20000 : 35000,
      isLiveApi: false,
    },
    {
      code: 'pickup',
      name: 'Ambil di Tempat',
      eta: 'Sesuai jadwal konfirmasi admin',
      cost: 0,
      isLiveApi: false,
    },
  ];
}
