import pg from 'pg';
import { buildInitialSeed } from './seed.ts';
import type {
  AddressRecord,
  CartItemRecord,
  CategoryRecord,
  DatabaseSchema,
  MediaFileRecord,
  NotificationRecord,
  OrderItemRecord,
  OrderRecord,
  OrderTimelineEvent,
  ProductImageRecord,
  ProductRecord,
  ProductVariantRecord,
  SessionRecord,
  UserRecord,
  WishlistRecord,
} from './types.ts';

const { Pool } = pg;

const ADVISORY_LOCK_KEY = 92837461;

let pool: pg.Pool | null = null;
let schemaInitialized = false;
let schemaInitPromise: Promise<void> | null = null;

export function getDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_PRISMA_URL?.trim() ||
    ''
  );
}

export function isPostgresConfigured(): boolean {
  return Boolean(getDatabaseUrl());
}

function shouldUseSsl(connectionString: string): boolean {
  if (/sslmode=disable/i.test(connectionString)) return false;
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    return true;
  } catch {
    return true;
  }
}

export function getPool(): pg.Pool {
  if (pool) return pool;
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error('DATABASE_URL belum dikonfigurasi.');
  }
  pool = new Pool({
    connectionString,
    ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : false,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on('error', (err) => {
    console.error('[pg] Unexpected idle client error:', err.message);
  });
  return pool;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS mbk_store_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 1,
  admin_setup_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  bank_name TEXT NOT NULL DEFAULT 'Bank Transfer (Atur di Dashboard Admin)',
  account_number TEXT NOT NULL DEFAULT 'Belum dikonfigurasi',
  account_holder TEXT NOT NULL DEFAULT 'MacarolbitesKU',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mbk_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'admin')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  reset_token_hash TEXT,
  reset_token_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mbk_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('customer', 'admin')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mbk_addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mbk_users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  full_address TEXT NOT NULL,
  city TEXT NOT NULL,
  province TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES mbk_categories(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price BIGINT NOT NULL CHECK (price >= 0),
  description TEXT NOT NULL DEFAULT '',
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_product_images (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES mbk_products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  filename TEXT,
  alt_text TEXT NOT NULL DEFAULT '',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  crop_preset TEXT NOT NULL DEFAULT 'default',
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES mbk_products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_delta BIGINT NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS mbk_wishlists (
  user_id TEXT NOT NULL REFERENCES mbk_users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES mbk_products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS mbk_cart_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mbk_users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES mbk_products(id) ON DELETE CASCADE,
  variant_id TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES mbk_users(id) ON DELETE RESTRICT,
  customer_email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  status TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  subtotal BIGINT NOT NULL,
  shipping_cost BIGINT NOT NULL,
  total_amount BIGINT NOT NULL,
  courier_code TEXT NOT NULL,
  courier_name TEXT NOT NULL,
  tracking_number TEXT NOT NULL DEFAULT '',
  shipping_address JSONB NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  payment_proof_filename TEXT,
  payment_proof_url TEXT,
  payment_note TEXT,
  stock_restored BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES mbk_orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  product_image TEXT,
  product_crop_preset TEXT,
  variant_id TEXT,
  variant_name TEXT,
  unit_price BIGINT NOT NULL,
  quantity INTEGER NOT NULL,
  line_total BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_order_timeline (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES mbk_orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  label TEXT NOT NULL,
  note TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mbk_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  order_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mbk_media_files (
  filename TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  data BYTEA NOT NULL,
  is_payment_proof BOOLEAN NOT NULL DEFAULT FALSE,
  owner_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mbk_sessions_expires ON mbk_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_mbk_orders_user ON mbk_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_mbk_orders_created ON mbk_orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mbk_notifications_user ON mbk_notifications(user_id);
`;

async function seedIfEmpty(client: pg.PoolClient): Promise<void> {
  const settingsRes = await client.query('SELECT COUNT(*)::int AS count FROM mbk_store_settings');
  const catRes = await client.query('SELECT COUNT(*)::int AS count FROM mbk_categories');
  const prodRes = await client.query('SELECT COUNT(*)::int AS count FROM mbk_products');

  if (settingsRes.rows[0].count === 0) {
    const seed = buildInitialSeed();
    await client.query(
      `INSERT INTO mbk_store_settings (id, version, admin_setup_claimed, bank_name, account_number, account_holder)
       VALUES (1, $1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [
        seed.version,
        seed.adminSetupClaimed,
        seed.bankAccount.bankName,
        seed.bankAccount.accountNumber,
        seed.bankAccount.accountHolder,
      ],
    );
  }

  if (catRes.rows[0].count === 0 && prodRes.rows[0].count === 0) {
    const seed = buildInitialSeed();
    for (const c of seed.categories) {
      await client.query(
        `INSERT INTO mbk_categories (id, slug, name, sort_order, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, c.slug, c.name, c.sortOrder, c.createdAt],
      );
    }
    for (const p of seed.products) {
      await client.query(
        `INSERT INTO mbk_products (id, category_id, slug, name, price, description, stock, is_featured, is_active, sort_order, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.categoryId,
          p.slug,
          p.name,
          p.price,
          p.description,
          p.stock,
          p.isFeatured,
          p.isActive,
          p.sortOrder,
          p.createdAt,
          p.updatedAt,
        ],
      );
      for (const img of p.images) {
        await client.query(
          `INSERT INTO mbk_product_images (id, product_id, url, filename, alt_text, is_primary, sort_order, crop_preset, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO NOTHING`,
          [
            img.id,
            p.id,
            img.url,
            img.filename || null,
            img.altText,
            img.isPrimary,
            img.sortOrder,
            img.cropPreset || 'default',
            img.createdAt,
          ],
        );
      }
    }
  }
}

export async function ensurePgSchema(): Promise<void> {
  if (schemaInitialized) return;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [ADVISORY_LOCK_KEY]);
      await client.query(SCHEMA_SQL);
      await seedIfEmpty(client);
      await client.query('COMMIT');
      schemaInitialized = true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error('Gagal menyiapkan skema database PostgreSQL.', { cause: err });
    } finally {
      client.release();
      schemaInitPromise = null;
    }
  })();

  return schemaInitPromise;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

async function readAllFromClient(client: pg.PoolClient): Promise<DatabaseSchema> {
  const [
    settingsRes,
    usersRes,
    addressesRes,
    categoriesRes,
    productsRes,
    imagesRes,
    variantsRes,
    wishlistsRes,
    cartRes,
    ordersRes,
    orderItemsRes,
    timelineRes,
    notifRes,
  ] = await Promise.all([
    client.query('SELECT * FROM mbk_store_settings WHERE id = 1'),
    client.query('SELECT * FROM mbk_users ORDER BY created_at ASC'),
    client.query('SELECT * FROM mbk_addresses ORDER BY is_default DESC, created_at DESC'),
    client.query('SELECT * FROM mbk_categories ORDER BY sort_order ASC, created_at ASC'),
    client.query('SELECT * FROM mbk_products ORDER BY sort_order ASC, created_at ASC'),
    client.query('SELECT * FROM mbk_product_images ORDER BY sort_order ASC, created_at ASC'),
    client.query('SELECT * FROM mbk_product_variants'),
    client.query('SELECT * FROM mbk_wishlists ORDER BY created_at DESC'),
    client.query('SELECT * FROM mbk_cart_items ORDER BY created_at ASC'),
    client.query('SELECT * FROM mbk_orders ORDER BY created_at DESC'),
    client.query('SELECT * FROM mbk_order_items'),
    client.query('SELECT * FROM mbk_order_timeline ORDER BY created_at ASC'),
    client.query('SELECT * FROM mbk_notifications ORDER BY created_at DESC LIMIT 500'),
  ]);

  const settings = settingsRes.rows[0];

  const users: UserRecord[] = usersRes.rows.map((r) => ({
    id: r.id,
    email: r.email,
    fullName: r.full_name,
    phone: r.phone,
    role: r.role,
    passwordHash: r.password_hash,
    passwordSalt: r.password_salt,
    resetTokenHash: r.reset_token_hash || null,
    resetTokenExpiresAt: r.reset_token_expires_at ? toIso(r.reset_token_expires_at) : null,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  }));

  const addresses: AddressRecord[] = addressesRes.rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    label: r.label,
    recipientName: r.recipient_name,
    phone: r.phone,
    fullAddress: r.full_address,
    city: r.city,
    province: r.province,
    postalCode: r.postal_code,
    isDefault: Boolean(r.is_default),
    createdAt: toIso(r.created_at),
  }));

  const categories: CategoryRecord[] = categoriesRes.rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    sortOrder: Number(r.sort_order),
    createdAt: toIso(r.created_at),
  }));

  const imagesByProd = new Map<string, ProductImageRecord[]>();
  for (const r of imagesRes.rows) {
    const arr = imagesByProd.get(r.product_id) || [];
    arr.push({
      id: r.id,
      productId: r.product_id,
      url: r.url,
      filename: r.filename || undefined,
      altText: r.alt_text,
      isPrimary: Boolean(r.is_primary),
      sortOrder: Number(r.sort_order),
      cropPreset: r.crop_preset || 'default',
      createdAt: toIso(r.created_at),
    });
    imagesByProd.set(r.product_id, arr);
  }

  const variantsByProd = new Map<string, ProductVariantRecord[]>();
  for (const r of variantsRes.rows) {
    const arr = variantsByProd.get(r.product_id) || [];
    arr.push({
      id: r.id,
      name: r.name,
      priceDelta: Number(r.price_delta),
      stock: Number(r.stock),
      isActive: Boolean(r.is_active),
    });
    variantsByProd.set(r.product_id, arr);
  }

  const products: ProductRecord[] = productsRes.rows.map((r) => ({
    id: r.id,
    categoryId: r.category_id,
    slug: r.slug,
    name: r.name,
    price: Number(r.price),
    description: r.description,
    stock: Number(r.stock),
    isFeatured: Boolean(r.is_featured),
    isActive: Boolean(r.is_active),
    sortOrder: Number(r.sort_order),
    images: imagesByProd.get(r.id) || [],
    variants: variantsByProd.get(r.id) || [],
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  }));

  const wishlists: WishlistRecord[] = wishlistsRes.rows.map((r) => ({
    userId: r.user_id,
    productId: r.product_id,
    createdAt: toIso(r.created_at),
  }));

  const cartItems: CartItemRecord[] = cartRes.rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    productId: r.product_id,
    variantId: r.variant_id || null,
    quantity: Number(r.quantity),
    createdAt: toIso(r.created_at),
  }));

  const itemsByOrder = new Map<string, OrderItemRecord[]>();
  for (const r of orderItemsRes.rows) {
    const arr = itemsByOrder.get(r.order_id) || [];
    arr.push({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name,
      productImage: r.product_image || '',
      productCropPreset: r.product_crop_preset || 'default',
      variantId: r.variant_id || null,
      variantName: r.variant_name || null,
      unitPrice: Number(r.unit_price),
      quantity: Number(r.quantity),
      lineTotal: Number(r.line_total),
    });
    itemsByOrder.set(r.order_id, arr);
  }

  const timelineByOrder = new Map<string, OrderTimelineEvent[]>();
  for (const r of timelineRes.rows) {
    const arr = timelineByOrder.get(r.order_id) || [];
    arr.push({
      id: r.id,
      status: r.status,
      label: r.label,
      note: r.note,
      actor: r.actor,
      createdAt: toIso(r.created_at),
    });
    timelineByOrder.set(r.order_id, arr);
  }

  const orders: OrderRecord[] = ordersRes.rows.map((r) => ({
    id: r.id,
    orderNumber: r.order_number,
    userId: r.user_id,
    customerEmail: r.customer_email,
    customerName: r.customer_name,
    status: r.status,
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    subtotal: Number(r.subtotal),
    shippingCost: Number(r.shipping_cost),
    totalAmount: Number(r.total_amount),
    courierCode: r.courier_code,
    courierName: r.courier_name,
    trackingNumber: r.tracking_number,
    shippingAddress: r.shipping_address,
    notes: r.notes,
    paymentProofFilename: r.payment_proof_filename || null,
    paymentProofUrl: r.payment_proof_url || null,
    paymentNote: r.payment_note || null,
    stockRestored: Boolean(r.stock_restored),
    items: itemsByOrder.get(r.id) || [],
    timeline: timelineByOrder.get(r.id) || [],
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  }));

  const notifications: NotificationRecord[] = notifRes.rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    title: r.title,
    message: r.message,
    orderId: r.order_id || null,
    isRead: Boolean(r.is_read),
    createdAt: toIso(r.created_at),
  }));

  return {
    version: settings ? Number(settings.version) : 1,
    adminSetupClaimed: settings ? Boolean(settings.admin_setup_claimed) : false,
    bankAccount: settings
      ? {
          bankName: settings.bank_name,
          accountNumber: settings.account_number,
          accountHolder: settings.account_holder,
        }
      : buildInitialSeed().bankAccount,
    users,
    addresses,
    categories,
    products,
    wishlists,
    cartItems,
    orders,
    notifications,
  };
}

async function syncChangesToClient(
  client: pg.PoolClient,
  before: DatabaseSchema,
  after: DatabaseSchema,
): Promise<void> {
  // 1. Store settings
  if (
    before.adminSetupClaimed !== after.adminSetupClaimed ||
    JSON.stringify(before.bankAccount) !== JSON.stringify(after.bankAccount)
  ) {
    await client.query(
      `INSERT INTO mbk_store_settings (id, version, admin_setup_claimed, bank_name, account_number, account_holder, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, NOW())
       ON CONFLICT (id) DO UPDATE SET
         admin_setup_claimed = EXCLUDED.admin_setup_claimed,
         bank_name = EXCLUDED.bank_name,
         account_number = EXCLUDED.account_number,
         account_holder = EXCLUDED.account_holder,
         updated_at = NOW()`,
      [
        after.version,
        after.adminSetupClaimed,
        after.bankAccount.bankName,
        after.bankAccount.accountNumber,
        after.bankAccount.accountHolder,
      ],
    );
  }

  // 2. Users
  if (JSON.stringify(before.users) !== JSON.stringify(after.users)) {
    const beforeMap = new Map(before.users.map((u) => [u.id, JSON.stringify(u)]));
    for (const u of after.users) {
      if (beforeMap.get(u.id) !== JSON.stringify(u)) {
        await client.query(
          `INSERT INTO mbk_users (id, email, full_name, phone, role, password_hash, password_salt, reset_token_hash, reset_token_expires_at, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           ON CONFLICT (id) DO UPDATE SET
             email = EXCLUDED.email,
             full_name = EXCLUDED.full_name,
             phone = EXCLUDED.phone,
             role = EXCLUDED.role,
             password_hash = EXCLUDED.password_hash,
             password_salt = EXCLUDED.password_salt,
             reset_token_hash = EXCLUDED.reset_token_hash,
             reset_token_expires_at = EXCLUDED.reset_token_expires_at,
             updated_at = EXCLUDED.updated_at`,
          [
            u.id,
            u.email,
            u.fullName,
            u.phone,
            u.role,
            u.passwordHash,
            u.passwordSalt,
            u.resetTokenHash || null,
            u.resetTokenExpiresAt || null,
            u.createdAt,
            u.updatedAt,
          ],
        );
      }
    }
  }

  // 3. Categories
  if (JSON.stringify(before.categories) !== JSON.stringify(after.categories)) {
    const afterIds = after.categories.map((c) => c.id);
    for (const c of after.categories) {
      await client.query(
        `INSERT INTO mbk_categories (id, slug, name, sort_order, created_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name, sort_order = EXCLUDED.sort_order`,
        [c.id, c.slug, c.name, c.sortOrder, c.createdAt],
      );
    }
    const deleted = before.categories.filter((c) => !afterIds.includes(c.id));
    for (const c of deleted) {
      await client.query('DELETE FROM mbk_categories WHERE id = $1', [c.id]);
    }
  }

  // 4. Products, images, variants
  if (JSON.stringify(before.products) !== JSON.stringify(after.products)) {
    const afterIds = new Set(after.products.map((p) => p.id));
    const beforeMap = new Map(before.products.map((p) => [p.id, JSON.stringify(p)]));

    for (const p of after.products) {
      if (beforeMap.get(p.id) !== JSON.stringify(p)) {
        await client.query(
          `INSERT INTO mbk_products (id, category_id, slug, name, price, description, stock, is_featured, is_active, sort_order, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (id) DO UPDATE SET
             category_id = EXCLUDED.category_id,
             slug = EXCLUDED.slug,
             name = EXCLUDED.name,
             price = EXCLUDED.price,
             description = EXCLUDED.description,
             stock = EXCLUDED.stock,
             is_featured = EXCLUDED.is_featured,
             is_active = EXCLUDED.is_active,
             sort_order = EXCLUDED.sort_order,
             updated_at = EXCLUDED.updated_at`,
          [
            p.id,
            p.categoryId,
            p.slug,
            p.name,
            p.price,
            p.description,
            p.stock,
            p.isFeatured,
            p.isActive,
            p.sortOrder,
            p.createdAt,
            p.updatedAt,
          ],
        );

        await client.query('DELETE FROM mbk_product_images WHERE product_id = $1', [p.id]);
        for (const img of p.images) {
          await client.query(
            `INSERT INTO mbk_product_images (id, product_id, url, filename, alt_text, is_primary, sort_order, crop_preset, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [
              img.id,
              p.id,
              img.url,
              img.filename || null,
              img.altText,
              img.isPrimary,
              img.sortOrder,
              img.cropPreset || 'default',
              img.createdAt,
            ],
          );
        }

        await client.query('DELETE FROM mbk_product_variants WHERE product_id = $1', [p.id]);
        for (const v of p.variants) {
          await client.query(
            `INSERT INTO mbk_product_variants (id, product_id, name, price_delta, stock, is_active)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [v.id, p.id, v.name, v.priceDelta, v.stock, v.isActive],
          );
        }
      }
    }

    for (const p of before.products) {
      if (!afterIds.has(p.id)) {
        await client.query('DELETE FROM mbk_products WHERE id = $1', [p.id]);
      }
    }
  }

  // 5. Addresses
  if (JSON.stringify(before.addresses) !== JSON.stringify(after.addresses)) {
    const afterIds = new Set(after.addresses.map((a) => a.id));
    for (const a of after.addresses) {
      await client.query(
        `INSERT INTO mbk_addresses (id, user_id, label, recipient_name, phone, full_address, city, province, postal_code, is_default, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           label = EXCLUDED.label,
           recipient_name = EXCLUDED.recipient_name,
           phone = EXCLUDED.phone,
           full_address = EXCLUDED.full_address,
           city = EXCLUDED.city,
           province = EXCLUDED.province,
           postal_code = EXCLUDED.postal_code,
           is_default = EXCLUDED.is_default`,
        [
          a.id,
          a.userId,
          a.label,
          a.recipientName,
          a.phone,
          a.fullAddress,
          a.city,
          a.province,
          a.postalCode,
          a.isDefault,
          a.createdAt,
        ],
      );
    }
    for (const a of before.addresses) {
      if (!afterIds.has(a.id)) {
        await client.query('DELETE FROM mbk_addresses WHERE id = $1', [a.id]);
      }
    }
  }

  // 6. Wishlists
  if (JSON.stringify(before.wishlists) !== JSON.stringify(after.wishlists)) {
    await client.query('DELETE FROM mbk_wishlists');
    for (const w of after.wishlists) {
      await client.query(
        `INSERT INTO mbk_wishlists (user_id, product_id, created_at)
         VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
        [w.userId, w.productId, w.createdAt],
      );
    }
  }

  // 7. Cart Items
  if (JSON.stringify(before.cartItems) !== JSON.stringify(after.cartItems)) {
    await client.query('DELETE FROM mbk_cart_items');
    for (const ci of after.cartItems) {
      await client.query(
        `INSERT INTO mbk_cart_items (id, user_id, product_id, variant_id, quantity, created_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [ci.id, ci.userId, ci.productId, ci.variantId || null, ci.quantity, ci.createdAt],
      );
    }
  }

  // 8. Orders, items, timeline
  if (JSON.stringify(before.orders) !== JSON.stringify(after.orders)) {
    const beforeMap = new Map(before.orders.map((o) => [o.id, JSON.stringify(o)]));
    for (const o of after.orders) {
      if (beforeMap.get(o.id) !== JSON.stringify(o)) {
        await client.query(
          `INSERT INTO mbk_orders (
            id, order_number, user_id, customer_email, customer_name, status,
            payment_method, payment_status, subtotal, shipping_cost, total_amount,
            courier_code, courier_name, tracking_number, shipping_address, notes,
            payment_proof_filename, payment_proof_url, payment_note, stock_restored,
            created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            payment_status = EXCLUDED.payment_status,
            courier_code = EXCLUDED.courier_code,
            courier_name = EXCLUDED.courier_name,
            tracking_number = EXCLUDED.tracking_number,
            payment_proof_filename = EXCLUDED.payment_proof_filename,
            payment_proof_url = EXCLUDED.payment_proof_url,
            payment_note = EXCLUDED.payment_note,
            stock_restored = EXCLUDED.stock_restored,
            updated_at = EXCLUDED.updated_at`,
          [
            o.id,
            o.orderNumber,
            o.userId,
            o.customerEmail,
            o.customerName,
            o.status,
            o.paymentMethod,
            o.paymentStatus,
            o.subtotal,
            o.shippingCost,
            o.totalAmount,
            o.courierCode,
            o.courierName,
            o.trackingNumber,
            JSON.stringify(o.shippingAddress),
            o.notes,
            o.paymentProofFilename || null,
            o.paymentProofUrl || null,
            o.paymentNote || null,
            o.stockRestored,
            o.createdAt,
            o.updatedAt,
          ],
        );

        await client.query('DELETE FROM mbk_order_items WHERE order_id = $1', [o.id]);
        for (const item of o.items) {
          await client.query(
            `INSERT INTO mbk_order_items (
              id, order_id, product_id, product_name, product_image, product_crop_preset,
              variant_id, variant_name, unit_price, quantity, line_total
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [
              item.id,
              o.id,
              item.productId,
              item.productName,
              item.productImage || '',
              item.productCropPreset || 'default',
              item.variantId || null,
              item.variantName || null,
              item.unitPrice,
              item.quantity,
              item.lineTotal,
            ],
          );
        }

        await client.query('DELETE FROM mbk_order_timeline WHERE order_id = $1', [o.id]);
        for (const ev of o.timeline) {
          await client.query(
            `INSERT INTO mbk_order_timeline (id, order_id, status, label, note, actor, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [ev.id, o.id, ev.status, ev.label, ev.note, ev.actor, ev.createdAt],
          );
        }
      }
    }
  }

  // 9. Notifications
  if (JSON.stringify(before.notifications) !== JSON.stringify(after.notifications)) {
    const beforeMap = new Map(before.notifications.map((n) => [n.id, JSON.stringify(n)]));
    for (const n of after.notifications) {
      if (beforeMap.get(n.id) !== JSON.stringify(n)) {
        await client.query(
          `INSERT INTO mbk_notifications (id, user_id, title, message, order_id, is_read, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO UPDATE SET is_read = EXCLUDED.is_read`,
          [n.id, n.userId, n.title, n.message, n.orderId || null, n.isRead, n.createdAt],
        );
      }
    }
  }
}

export async function pgLoadDatabase(): Promise<DatabaseSchema> {
  await ensurePgSchema();
  const client = await getPool().connect();
  try {
    return await readAllFromClient(client);
  } catch (err) {
    console.error('[pg] Error reading database:', err);
    throw new Error('Gagal membaca data dari PostgreSQL.', { cause: err });
  } finally {
    client.release();
  }
}

export async function pgMutateDatabase<T>(
  fn: (db: DatabaseSchema) => T | Promise<T>,
): Promise<T> {
  await ensurePgSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [ADVISORY_LOCK_KEY]);
    const before = await readAllFromClient(client);
    const working = JSON.parse(JSON.stringify(before)) as DatabaseSchema;
    const result = await fn(working);
    await syncChangesToClient(client, before, working);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// --- Persistent Sessions in PostgreSQL ---
export async function pgCreateSession(session: SessionRecord): Promise<void> {
  await ensurePgSchema();
  await getPool().query(
    `INSERT INTO mbk_sessions (token_hash, user_id, role, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at, role = EXCLUDED.role`,
    [session.tokenHash, session.userId, session.role, session.expiresAt, session.createdAt],
  );
  // Best-effort cleanup of expired sessions
  getPool()
    .query('DELETE FROM mbk_sessions WHERE expires_at < NOW()')
    .catch(() => {});
}

export async function pgFindSession(tokenHash: string): Promise<SessionRecord | null> {
  await ensurePgSchema();
  const res = await getPool().query(
    `SELECT token_hash, user_id, role, expires_at, created_at
     FROM mbk_sessions
     WHERE token_hash = $1 AND expires_at > NOW()
     LIMIT 1`,
    [tokenHash],
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    tokenHash: r.token_hash,
    userId: r.user_id,
    role: r.role,
    expiresAt: toIso(r.expires_at),
    createdAt: toIso(r.created_at),
  };
}

export async function pgDeleteSession(tokenHash: string): Promise<void> {
  await ensurePgSchema();
  await getPool().query('DELETE FROM mbk_sessions WHERE token_hash = $1', [tokenHash]);
}

// --- Persistent Media Files in PostgreSQL (BYTEA) ---
export async function pgSaveMediaFile(file: MediaFileRecord): Promise<void> {
  await ensurePgSchema();
  await getPool().query(
    `INSERT INTO mbk_media_files (filename, mime_type, size_bytes, data, is_payment_proof, owner_user_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (filename) DO UPDATE SET
       mime_type = EXCLUDED.mime_type,
       size_bytes = EXCLUDED.size_bytes,
       data = EXCLUDED.data`,
    [
      file.filename,
      file.mimeType,
      file.sizeBytes,
      file.data,
      file.isPaymentProof,
      file.ownerUserId || null,
    ],
  );
}

export async function pgReadMediaFile(filename: string): Promise<MediaFileRecord | null> {
  await ensurePgSchema();
  const res = await getPool().query(
    `SELECT filename, mime_type, size_bytes, data, is_payment_proof, owner_user_id
     FROM mbk_media_files
     WHERE filename = $1
     LIMIT 1`,
    [filename],
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    filename: r.filename,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    data: r.data as Buffer,
    isPaymentProof: Boolean(r.is_payment_proof),
    ownerUserId: r.owner_user_id || null,
  };
}

export async function pgDeleteMediaFile(filename: string): Promise<void> {
  await ensurePgSchema();
  await getPool().query('DELETE FROM mbk_media_files WHERE filename = $1', [filename]);
}

export async function pgCheckHealth(): Promise<{ ok: boolean; error?: string }> {
  try {
    await ensurePgSchema();
    await getPool().query('SELECT 1');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Koneksi PostgreSQL gagal.',
    };
  }
}
