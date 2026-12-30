import crypto from 'crypto';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  clearSessionCookie,
  createAuthMiddleware,
  createSession,
  hashPassword,
  hashToken,
  revokeSession,
  setSessionCookie,
  toPublicUser,
  verifyAdminPasscode,
  verifyPassword,
  type AuthedRequest,
} from './auth.ts';
import {
  checkDatabaseHealth,
  deleteMediaFile,
  formatOrderNumber,
  getShippingOptions,
  getStorageMode,
  loadDatabase,
  mutateDatabase,
  newId,
  readMediaFile,
  saveMediaFile,
  slugify,
} from './store.ts';
import type { DatabaseSchema, OrderRecord, OrderStatus, ProductRecord } from './types.ts';

// --- File Upload Validation (Memory storage: safe on Vercel read-only filesystem) ---
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 8 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TO_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP.'));
    }
  },
});

function buildUploadFilename(mimeType: string): string {
  const ext = ALLOWED_MIME_TO_EXT[mimeType] || '.jpg';
  return `${crypto.randomUUID()}${ext}`;
}

// Wrap async route handlers so Express 4 always catches rejections cleanly
function asyncHandler(
  fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch((err) => {
      const msg = getErrorMessage(err);
      const isDbConfig = msg.includes('DATABASE_URL') || msg.includes('PostgreSQL');
      if (isDbConfig) {
        res.status(503).json({ error: msg });
        return;
      }
      next(err);
    });
  };
}

// --- Status Labels (Bahasa Indonesia) ---
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Menunggu Pembayaran',
  payment_review: 'Verifikasi Pembayaran',
  confirmed: 'Pesanan Diterima',
  preparing: 'Sedang Diproses',
  packing: 'Sedang Dikemas',
  shipped: 'Sedang Dikirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

const ALLOWED_ADMIN_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['payment_review', 'confirmed', 'cancelled'],
  payment_review: ['confirmed', 'pending_payment', 'cancelled'],
  confirmed: ['preparing', 'packing', 'shipped', 'cancelled'],
  preparing: ['packing', 'shipped', 'cancelled'],
  packing: ['shipped', 'completed', 'cancelled'],
  shipped: ['completed'],
  completed: [],
  cancelled: [],
};

const CANCELLABLE_FOR_STOCK_RESTORE: OrderStatus[] = [
  'pending_payment',
  'payment_review',
  'confirmed',
  'preparing',
];

function csvEscape(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

function getSafeImageExt(filename: string): string {
  return path.extname(filename).toLowerCase();
}

function sortImages(images: ProductRecord['images']) {
  return [...images].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.sortOrder - b.sortOrder;
  });
}

function pushNotification(
  db: DatabaseSchema,
  userId: string,
  title: string,
  message: string,
  orderId?: string,
) {
  db.notifications.unshift({
    id: newId('notif'),
    userId,
    title,
    message,
    orderId: orderId || null,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 500) {
    db.notifications = db.notifications.slice(0, 500);
  }
}

function pushAdminNotifications(
  db: DatabaseSchema,
  title: string,
  message: string,
  orderId?: string,
) {
  for (const user of db.users) {
    if (user.role === 'admin') {
      pushNotification(db, user.id, title, message, orderId);
    }
  }
}

function getErrorMessage(err: unknown, fallback = 'Terjadi kesalahan pada server.'): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || 'Data yang dikirim tidak valid.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

function getIntegrationsStatus() {
  const storageMode = getStorageMode();
  return {
    database: {
      configured: storageMode === 'postgresql',
      label: 'PostgreSQL Database (Neon / Supabase / Vercel Postgres)',
      note:
        storageMode === 'postgresql'
          ? 'Terhubung ke database PostgreSQL permanen via DATABASE_URL.'
          : storageMode === 'unconfigured_vercel'
            ? 'Tambahkan DATABASE_URL di Environment Variables Vercel agar seluruh data dan foto tersimpan permanen.'
            : 'Mode lokal aktif untuk pengembangan/preview. Isi DATABASE_URL saat deploy ke Vercel.',
    },
    supabase: {
      configured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      label: 'Supabase Storage (Opsional)',
      note: 'Foto produk & bukti transfer tersimpan permanen di database PostgreSQL (tabel mbk_media_files). File skema SQL opsional tersedia di supabase/schema.sql.',
    },
    googleOAuth: {
      configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      label: 'Google OAuth Login',
      note: 'Menunggu konfigurasi GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET pada Environment Variables.',
    },
    midtrans: {
      configured: Boolean(process.env.MIDTRANS_SERVER_KEY && process.env.MIDTRANS_CLIENT_KEY),
      label: 'Midtrans Payment Gateway',
      note: 'QRIS berjalan dalam mode SIMULASI hingga MIDTRANS_SERVER_KEY dan MIDTRANS_CLIENT_KEY diisi.',
    },
    shippingApi: {
      configured: Boolean(process.env.SHIPPING_API_KEY),
      label: 'API Kurir & Ongkir Real-Time',
      note: 'Ongkos kirim menggunakan estimasi manual dan pelacakan nomor resi diinput langsung oleh Admin.',
    },
    adminPasscodeEnv: {
      configured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    },
  };
}

// --- Zod Schemas ---
const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(100),
  email: z.string().trim().email('Format email tidak valid.').max(120),
  phone: z.string().trim().min(8, 'Nomor telepon tidak valid.').max(25),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid.'),
  password: z.string().min(1, 'Kata sandi wajib diisi.'),
});

const claimAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'Nama minimal 2 karakter.').max(100).optional(),
  email: z.string().trim().email('Format email tidak valid.').max(120).optional(),
  phone: z.string().trim().min(8, 'Nomor telepon tidak valid.').max(25).optional(),
  password: z.string().min(6, 'Kata sandi admin minimal 6 karakter.').max(128),
  passcode: z.string().optional(),
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(100),
  phone: z.string().trim().min(8, 'Nomor telepon tidak valid.').max(25),
});

const addressSchema = z.object({
  label: z.string().trim().min(1, 'Label alamat wajib diisi.').max(40),
  recipientName: z.string().trim().min(2, 'Nama penerima wajib diisi.').max(100),
  phone: z.string().trim().min(8, 'Nomor telepon penerima tidak valid.').max(25),
  fullAddress: z.string().trim().min(8, 'Alamat lengkap minimal 8 karakter.').max(400),
  city: z.string().trim().min(2, 'Kota/Kabupaten wajib diisi.').max(80),
  province: z.string().trim().min(2, 'Provinsi wajib diisi.').max(80),
  postalCode: z.string().trim().min(4, 'Kode pos tidak valid.').max(12),
  isDefault: z.boolean().optional(),
});

const cartAddSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().nullable().optional(),
  quantity: z.number().int().min(1).max(99),
});

const checkoutSchema = z.object({
  paymentMethod: z.enum(['qris_sim', 'bank_transfer', 'cod']),
  courierCode: z.string().min(1, 'Pilih metode pengiriman terlebih dahulu.'),
  notes: z.string().max(400).optional(),
  shippingAddress: z.object({
    label: z.string().trim().min(1).max(40),
    recipientName: z.string().trim().min(2, 'Nama penerima wajib diisi.').max(100),
    phone: z.string().trim().min(8, 'Nomor telepon penerima tidak valid.').max(25),
    fullAddress: z.string().trim().min(8, 'Alamat lengkap wajib diisi.').max(400),
    city: z.string().trim().min(2, 'Kota/Kabupaten wajib diisi.').max(80),
    province: z.string().trim().min(2, 'Provinsi wajib diisi.').max(80),
    postalCode: z.string().trim().min(4, 'Kode pos wajib diisi.').max(12),
  }),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        variantId: z.string().nullable().optional(),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .optional(),
});

const productCreateUpdateSchema = z.object({
  categoryId: z.string().min(1, 'Kategori wajib dipilih.'),
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(120),
  price: z.number().int().min(0, 'Harga tidak boleh negatif.').max(100_000_000),
  description: z.string().max(2000).default(''),
  stock: z.number().int().min(0, 'Stok tidak boleh negatif.').max(100_000),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
  variants: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().trim().min(1).max(80),
        priceDelta: z.number().int().min(-10_000_000).max(100_000_000),
        stock: z.number().int().min(0).max(100_000),
        isActive: z.boolean().optional(),
      }),
    )
    .optional(),
});

const categorySchema = z.object({
  name: z.string().trim().min(2, 'Nama kategori minimal 2 karakter.').max(80),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

const adminOrderUpdateSchema = z.object({
  status: z
    .enum([
      'pending_payment',
      'payment_review',
      'confirmed',
      'preparing',
      'packing',
      'shipped',
      'completed',
      'cancelled',
    ])
    .optional(),
  paymentAction: z.enum(['verify', 'reject', 'mark_cod_paid']).optional(),
  courierName: z.string().max(100).optional(),
  trackingNumber: z.string().max(100).optional(),
  note: z.string().max(400).optional(),
});

function hydrateCart(db: DatabaseSchema, userId: string) {
  const items = db.cartItems
    .filter((ci) => ci.userId === userId)
    .map((ci) => {
      const product = db.products.find((p) => p.id === ci.productId);
      if (!product || !product.isActive) return null;
      const variant = ci.variantId
        ? product.variants.find((v) => v.id === ci.variantId && v.isActive)
        : undefined;
      const unitPrice = Math.max(0, product.price + (variant?.priceDelta ?? 0));
      const maxStock = variant ? variant.stock : product.stock;
      const primaryImg = sortImages(product.images)[0];
      return {
        id: ci.id,
        productId: product.id,
        productName: product.name,
        categoryName: db.categories.find((c) => c.id === product.categoryId)?.name || '',
        imageUrl: primaryImg?.url || '',
        cropPreset: primaryImg?.cropPreset || 'default',
        variantId: variant?.id || null,
        variantName: variant?.name || null,
        unitPrice,
        quantity: ci.quantity,
        maxStock,
        lineTotal: unitPrice * ci.quantity,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const subtotal = items.reduce((acc, item) => acc + item.lineTotal, 0);
  const totalCount = items.reduce((acc, item) => acc + item.quantity, 0);
  return { items, subtotal, totalCount };
}

export function createApiRouter() {
  const router = express.Router();
  const { optionalAuth, requireAuth, requireAdmin } = createAuthMiddleware();

  // Security headers for API responses
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // --- Health Check ---
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const dbHealth = await checkDatabaseHealth();
      res.status(dbHealth.ok ? 200 : 503).json({
        status: dbHealth.ok ? 'ok' : 'degraded',
        storage: dbHealth.mode,
        databaseConnected: dbHealth.ok,
        message: dbHealth.message,
      });
    }),
  );

  // --- Serve Uploaded Files Safely (from PostgreSQL or local disk) ---
  router.get(
    '/uploads/:filename',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const rawName = String(req.params.filename || '');
      const safeName = path.basename(rawName);
      if (!safeName || safeName !== rawName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
        res.status(400).json({ error: 'Nama file tidak valid.' });
        return;
      }
      const ext = getSafeImageExt(safeName);
      if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        res.status(400).json({ error: 'Tipe file tidak diizinkan.' });
        return;
      }

      const db = await loadDatabase();
      const proofOrder = db.orders.find((o) => o.paymentProofFilename === safeName);
      if (proofOrder) {
        if (!req.authUser || (req.authUser.role !== 'admin' && req.authUser.id !== proofOrder.userId)) {
          res.status(403).json({ error: 'Akses bukti pembayaran dibatasi.' });
          return;
        }
      }

      const media = await readMediaFile(safeName);
      if (!media) {
        res.status(404).json({ error: 'File tidak ditemukan.' });
        return;
      }

      res.setHeader('Content-Type', media.mimeType);
      res.setHeader('Content-Length', String(media.sizeBytes));
      if (!proofOrder) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
      res.send(media.data);
    }),
  );

  // --- Public Config & Store Info ---
  router.get(
    '/store-info',
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      const hasAdmin = db.users.some((u) => u.role === 'admin');
      res.json({
        brandName: 'MacarolbitesKU',
        bankAccount: db.bankAccount,
        hasAdmin,
        adminSetupAvailable: !db.adminSetupClaimed || Boolean(process.env.ADMIN_PASSCODE?.trim()),
        integrations: getIntegrationsStatus(),
      });
    }),
  );

  // --- Auth Routes ---
  router.get(
    '/auth/me',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const hasAdmin = db.users.some((u) => u.role === 'admin');
      const unreadNotifications = req.authUser
        ? db.notifications.filter((n) => n.userId === req.authUser!.id && !n.isRead).length
        : 0;
      res.json({
        user: req.authUser || null,
        hasAdmin,
        unreadNotifications,
        googleOAuthConfigured: Boolean(
          process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
        ),
      });
    }),
  );

  router.post(
    '/auth/register',
    asyncHandler(async (req, res) => {
      try {
        const parsed = registerSchema.parse(req.body);
        const email = parsed.email.toLowerCase();

        const createdUser = await mutateDatabase((db) => {
          if (db.users.some((u) => u.email.toLowerCase() === email)) {
            throw new Error('Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.');
          }
          const now = new Date().toISOString();
          const { hash, salt } = hashPassword(parsed.password);
          const user = {
            id: newId('usr'),
            email,
            fullName: parsed.fullName,
            phone: parsed.phone,
            role: 'customer' as const,
            passwordHash: hash,
            passwordSalt: salt,
            createdAt: now,
            updatedAt: now,
          };
          db.users.push(user);
          pushNotification(
            db,
            user.id,
            'Selamat datang di MacarolbitesKU',
            'Akun pelanggan Anda berhasil dibuat. Selamat berbelanja.',
          );
          return user;
        });

        const token = await createSession(createdUser.id, createdUser.role);
        setSessionCookie(req, res, token);
        res.status(201).json({ user: toPublicUser(createdUser) });
      } catch (err) {
        const msg = getErrorMessage(err);
        res.status(msg.includes('DATABASE_URL') ? 503 : 400).json({ error: msg });
      }
    }),
  );

  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      try {
        const parsed = loginSchema.parse(req.body);
        const email = parsed.email.toLowerCase();
        const db = await loadDatabase();
        const user = db.users.find((u) => u.email.toLowerCase() === email);
        if (!user || !verifyPassword(parsed.password, user.passwordHash, user.passwordSalt)) {
          res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
          return;
        }
        const token = await createSession(user.id, user.role);
        setSessionCookie(req, res, token);
        res.json({ user: toPublicUser(user) });
      } catch (err) {
        const msg = getErrorMessage(err);
        res.status(msg.includes('DATABASE_URL') ? 503 : 400).json({ error: msg });
      }
    }),
  );

  router.post(
    '/auth/logout',
    asyncHandler(async (req, res) => {
      await revokeSession(req);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    }),
  );

  router.get(
    '/auth/admin-status',
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      const hasAdmin = db.users.some((u) => u.role === 'admin');
      const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE?.trim());
      res.json({
        hasAdmin,
        adminSetupClaimed: db.adminSetupClaimed,
        requiresPasscode: envPasscodeSet,
        canClaimInitialAdmin: !hasAdmin && !db.adminSetupClaimed && !envPasscodeSet,
      });
    }),
  );

  router.post(
    '/auth/claim-admin',
    asyncHandler(async (req, res) => {
      try {
        const parsed = claimAdminSchema.parse(req.body);
        const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE?.trim());

        if (envPasscodeSet) {
          if (!parsed.passcode || !verifyAdminPasscode(parsed.passcode)) {
            res.status(403).json({ error: 'Kode akses Admin tidak valid.' });
            return;
          }
        }

        const adminUser = await mutateDatabase((db) => {
          const existingAdmin = db.users.find((u) => u.role === 'admin');
          if (!envPasscodeSet && (existingAdmin || db.adminSetupClaimed)) {
            throw new Error(
              'Akun Admin utama sudah ditetapkan. Silakan masuk melalui halaman Login.',
            );
          }

          const email = (parsed.email || existingAdmin?.email || '').toLowerCase().trim();
          if (!email) throw new Error('Email Admin wajib diisi.');

          const now = new Date().toISOString();
          const existingUser = db.users.find((u) => u.email.toLowerCase() === email);
          if (existingUser) {
            if (!envPasscodeSet && existingUser.role !== 'admin' && db.adminSetupClaimed) {
              throw new Error('Akun Admin sudah dikunci.');
            }
            const { hash, salt } = hashPassword(parsed.password);
            existingUser.role = 'admin';
            existingUser.passwordHash = hash;
            existingUser.passwordSalt = salt;
            if (parsed.fullName) existingUser.fullName = parsed.fullName;
            if (parsed.phone) existingUser.phone = parsed.phone;
            existingUser.updatedAt = now;
            db.adminSetupClaimed = true;
            return existingUser;
          }

          const { hash, salt } = hashPassword(parsed.password);
          const user = {
            id: newId('usr'),
            email,
            fullName: parsed.fullName || 'Admin MacarolbitesKU',
            phone: parsed.phone || '0800000000',
            role: 'admin' as const,
            passwordHash: hash,
            passwordSalt: salt,
            createdAt: now,
            updatedAt: now,
          };
          db.users.push(user);
          db.adminSetupClaimed = true;
          return user;
        });

        const token = await createSession(adminUser.id, adminUser.role);
        setSessionCookie(req, res, token);
        res.status(201).json({ user: toPublicUser(adminUser) });
      } catch (err) {
        const msg = getErrorMessage(err);
        res.status(msg.includes('DATABASE_URL') ? 503 : 400).json({ error: msg });
      }
    }),
  );

  router.post(
    '/auth/forgot-password',
    asyncHandler(async (req, res) => {
      try {
        const schema = z.object({ email: z.string().trim().email('Format email tidak valid.') });
        const { email } = schema.parse(req.body);
        const lowerEmail = email.toLowerCase();

        const devToken = await mutateDatabase((db) => {
          const user = db.users.find((u) => u.email.toLowerCase() === lowerEmail);
          if (!user) return null;
          const rawToken = crypto.randomBytes(24).toString('hex');
          user.resetTokenHash = hashToken(rawToken);
          user.resetTokenExpiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
          return rawToken;
        });

        res.json({
          message:
            'Permintaan pemulihan kata sandi diterima. Untuk pengiriman email otomatis, konfigurasikan layanan SMTP/Auth email eksternal.',
          previewResetToken:
            process.env.NODE_ENV === 'production' || process.env.VERCEL
              ? undefined
              : devToken || undefined,
        });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.post(
    '/auth/reset-password',
    asyncHandler(async (req, res) => {
      try {
        const schema = z.object({
          token: z.string().min(10, 'Token pemulihan tidak valid.'),
          newPassword: z.string().min(6, 'Kata sandi baru minimal 6 karakter.').max(128),
        });
        const { token, newPassword } = schema.parse(req.body);
        const hashed = hashToken(token);

        await mutateDatabase((db) => {
          const user = db.users.find(
            (u) =>
              u.resetTokenHash === hashed &&
              u.resetTokenExpiresAt &&
              new Date(u.resetTokenExpiresAt).getTime() > Date.now(),
          );
          if (!user) {
            throw new Error('Token pemulihan tidak valid atau sudah kedaluwarsa.');
          }
          const { hash, salt } = hashPassword(newPassword);
          user.passwordHash = hash;
          user.passwordSalt = salt;
          user.resetTokenHash = null;
          user.resetTokenExpiresAt = null;
          user.updatedAt = new Date().toISOString();
        });

        res.json({ message: 'Kata sandi berhasil diperbarui. Silakan masuk kembali.' });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.post('/auth/google-notice', (_req, res) => {
    const configured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    if (!configured) {
      res.status(503).json({
        configured: false,
        error:
          'Login Google OAuth belum aktif karena GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum dikonfigurasi pada Environment Variables.',
      });
      return;
    }
    res.json({ configured: true, message: 'Google OAuth siap digunakan.' });
  });

  // --- Public Catalog Routes ---
  router.get(
    '/categories',
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      const categories = [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder);
      res.json({ categories });
    }),
  );

  router.get(
    '/products',
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const search = String(req.query.search || '').trim().toLowerCase();
      const categoryId = String(req.query.category || '').trim();
      const sort = String(req.query.sort || 'default');
      const featured = req.query.featured === 'true';

      let items = db.products.filter((p) => p.isActive);
      if (categoryId && categoryId !== 'all') {
        items = items.filter((p) => {
          const cat = db.categories.find((c) => c.id === p.categoryId);
          return p.categoryId === categoryId || cat?.slug === categoryId;
        });
      }
      if (featured) {
        items = items.filter((p) => p.isFeatured);
      }
      if (search) {
        items = items.filter((p) => {
          const cat = db.categories.find((c) => c.id === p.categoryId);
          return (
            p.name.toLowerCase().includes(search) ||
            p.description.toLowerCase().includes(search) ||
            (cat?.name.toLowerCase().includes(search) ?? false)
          );
        });
      }

      const mapped = items.map((p) => ({
        ...p,
        images: sortImages(p.images),
        categoryName: db.categories.find((c) => c.id === p.categoryId)?.name || '',
      }));

      if (sort === 'price_asc') mapped.sort((a, b) => a.price - b.price);
      else if (sort === 'price_desc') mapped.sort((a, b) => b.price - a.price);
      else if (sort === 'newest') mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      else mapped.sort((a, b) => a.sortOrder - b.sortOrder);

      res.json({ products: mapped });
    }),
  );

  router.get(
    '/products/:id',
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const product = db.products.find((p) => p.id === req.params.id || p.slug === req.params.id);
      if (!product || !product.isActive) {
        res.status(404).json({ error: 'Produk tidak ditemukan.' });
        return;
      }
      res.json({
        product: {
          ...product,
          images: sortImages(product.images),
          categoryName: db.categories.find((c) => c.id === product.categoryId)?.name || '',
        },
      });
    }),
  );

  // --- Customer Profile & Addresses ---
  router.put(
    '/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const parsed = profileUpdateSchema.parse(req.body);
        const updated = await mutateDatabase((db) => {
          const user = db.users.find((u) => u.id === req.authUser!.id);
          if (!user) throw new Error('Akun tidak ditemukan.');
          user.fullName = parsed.fullName;
          user.phone = parsed.phone;
          user.updatedAt = new Date().toISOString();
          return user;
        });
        res.json({ user: toPublicUser(updated) });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.get(
    '/addresses',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const addresses = db.addresses
        .filter((a) => a.userId === req.authUser!.id)
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      res.json({ addresses });
    }),
  );

  router.post(
    '/addresses',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const parsed = addressSchema.parse(req.body);
        const created = await mutateDatabase((db) => {
          const userAddrs = db.addresses.filter((a) => a.userId === req.authUser!.id);
          const makeDefault = parsed.isDefault || userAddrs.length === 0;
          if (makeDefault) {
            for (const a of userAddrs) a.isDefault = false;
          }
          const addr = {
            id: newId('addr'),
            userId: req.authUser!.id,
            label: parsed.label,
            recipientName: parsed.recipientName,
            phone: parsed.phone,
            fullAddress: parsed.fullAddress,
            city: parsed.city,
            province: parsed.province,
            postalCode: parsed.postalCode,
            isDefault: makeDefault,
            createdAt: new Date().toISOString(),
          };
          db.addresses.push(addr);
          return addr;
        });
        res.status(201).json({ address: created });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.put(
    '/addresses/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const parsed = addressSchema.parse(req.body);
        const updated = await mutateDatabase((db) => {
          const addr = db.addresses.find(
            (a) => a.id === req.params.id && a.userId === req.authUser!.id,
          );
          if (!addr) throw new Error('Alamat tidak ditemukan.');
          if (parsed.isDefault) {
            for (const a of db.addresses) {
              if (a.userId === req.authUser!.id) a.isDefault = false;
            }
          }
          Object.assign(addr, parsed, { isDefault: parsed.isDefault ?? addr.isDefault });
          return addr;
        });
        res.json({ address: updated });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.delete(
    '/addresses/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        await mutateDatabase((db) => {
          const idx = db.addresses.findIndex(
            (a) => a.id === req.params.id && a.userId === req.authUser!.id,
          );
          if (idx === -1) throw new Error('Alamat tidak ditemukan.');
          db.addresses.splice(idx, 1);
        });
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // --- Wishlist ---
  router.get(
    '/wishlist',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const ids = db.wishlists
        .filter((w) => w.userId === req.authUser!.id)
        .map((w) => w.productId);
      const products = db.products
        .filter((p) => ids.includes(p.id) && p.isActive)
        .map((p) => ({
          ...p,
          images: sortImages(p.images),
          categoryName: db.categories.find((c) => c.id === p.categoryId)?.name || '',
        }));
      res.json({ productIds: ids, products });
    }),
  );

  router.post(
    '/wishlist/toggle',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const schema = z.object({ productId: z.string().min(1) });
        const { productId } = schema.parse(req.body);
        const result = await mutateDatabase((db) => {
          const product = db.products.find((p) => p.id === productId);
          if (!product) throw new Error('Produk tidak ditemukan.');
          const idx = db.wishlists.findIndex(
            (w) => w.userId === req.authUser!.id && w.productId === productId,
          );
          if (idx >= 0) {
            db.wishlists.splice(idx, 1);
            return { saved: false };
          }
          db.wishlists.push({
            userId: req.authUser!.id,
            productId,
            createdAt: new Date().toISOString(),
          });
          return { saved: true };
        });
        res.json(result);
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // --- Cart (DB-Persisted) ---
  router.get(
    '/cart',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      res.json(hydrateCart(db, req.authUser!.id));
    }),
  );

  router.post(
    '/cart/items',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const parsed = cartAddSchema.parse(req.body);
        const cart = await mutateDatabase((db) => {
          const product = db.products.find((p) => p.id === parsed.productId && p.isActive);
          if (!product) throw new Error('Produk tidak tersedia.');

          const variant = parsed.variantId
            ? product.variants.find((v) => v.id === parsed.variantId && v.isActive)
            : undefined;
          if (parsed.variantId && !variant) throw new Error('Variasi produk tidak tersedia.');

          const maxStock = variant ? variant.stock : product.stock;
          if (maxStock <= 0) throw new Error(`Stok "${product.name}" sedang habis.`);

          const existing = db.cartItems.find(
            (ci) =>
              ci.userId === req.authUser!.id &&
              ci.productId === product.id &&
              (ci.variantId || null) === (variant?.id || null),
          );

          const nextQty = (existing?.quantity || 0) + parsed.quantity;
          if (nextQty > maxStock) {
            throw new Error(`Jumlah melebihi stok tersedia (${maxStock} tersisa).`);
          }

          if (existing) {
            existing.quantity = nextQty;
          } else {
            db.cartItems.push({
              id: newId('cart'),
              userId: req.authUser!.id,
              productId: product.id,
              variantId: variant?.id || null,
              quantity: parsed.quantity,
              createdAt: new Date().toISOString(),
            });
          }
          return hydrateCart(db, req.authUser!.id);
        });
        res.json(cart);
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.put(
    '/cart/items/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const schema = z.object({ quantity: z.number().int().min(1).max(99) });
        const { quantity } = schema.parse(req.body);
        const cart = await mutateDatabase((db) => {
          const item = db.cartItems.find(
            (ci) => ci.id === req.params.id && ci.userId === req.authUser!.id,
          );
          if (!item) throw new Error('Item keranjang tidak ditemukan.');
          const product = db.products.find((p) => p.id === item.productId && p.isActive);
          if (!product) throw new Error('Produk tidak lagi tersedia.');
          const variant = item.variantId
            ? product.variants.find((v) => v.id === item.variantId && v.isActive)
            : undefined;
          const maxStock = variant ? variant.stock : product.stock;
          if (quantity > maxStock) {
            throw new Error(`Stok tersedia hanya ${maxStock}.`);
          }
          item.quantity = quantity;
          return hydrateCart(db, req.authUser!.id);
        });
        res.json(cart);
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.delete(
    '/cart/items/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const cart = await mutateDatabase((db) => {
          const idx = db.cartItems.findIndex(
            (ci) => ci.id === req.params.id && ci.userId === req.authUser!.id,
          );
          if (idx === -1) throw new Error('Item keranjang tidak ditemukan.');
          db.cartItems.splice(idx, 1);
          return hydrateCart(db, req.authUser!.id);
        });
        res.json(cart);
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.delete(
    '/cart/clear',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await mutateDatabase((db) => {
        db.cartItems = db.cartItems.filter((ci) => ci.userId !== req.authUser!.id);
        return hydrateCart(db, req.authUser!.id);
      });
      res.json(cart);
    }),
  );

  // --- Shipping Options ---
  router.get('/shipping/options', (req, res) => {
    const city = String(req.query.city || '');
    res.json({
      options: getShippingOptions(city),
      liveApiConfigured: Boolean(process.env.SHIPPING_API_KEY),
      note: process.env.SHIPPING_API_KEY
        ? 'Terhubung ke API ekspedisi.'
        : 'Menggunakan estimasi tarif manual sampai API pengiriman (RajaOngkir/Biteship) dikonfigurasi.',
    });
  });

  // --- Checkout & Customer Orders ---
  router.post(
    '/orders',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const parsed = checkoutSchema.parse(req.body);
        const shippingOptions = getShippingOptions(parsed.shippingAddress.city);
        const courier = shippingOptions.find((opt) => opt.code === parsed.courierCode);
        if (!courier) {
          res.status(400).json({ error: 'Metode pengiriman tidak valid.' });
          return;
        }

        const order = await mutateDatabase((db) => {
          const user = db.users.find((u) => u.id === req.authUser!.id);
          if (!user) throw new Error('Akun pengguna tidak ditemukan.');

          const sourceItems =
            parsed.items && parsed.items.length > 0
              ? parsed.items
              : db.cartItems
                  .filter((ci) => ci.userId === user.id)
                  .map((ci) => ({
                    productId: ci.productId,
                    variantId: ci.variantId,
                    quantity: ci.quantity,
                  }));

          if (sourceItems.length === 0) throw new Error('Keranjang belanja kosong.');

          const aggregated = new Map<
            string,
            { productId: string; variantId?: string | null; quantity: number }
          >();
          for (const item of sourceItems) {
            const key = `${item.productId}::${item.variantId || ''}`;
            const prev = aggregated.get(key);
            if (prev) prev.quantity += item.quantity;
            else aggregated.set(key, { ...item });
          }

          const orderItems: OrderRecord['items'] = [];
          let subtotal = 0;

          for (const entry of aggregated.values()) {
            const product = db.products.find((p) => p.id === entry.productId && p.isActive);
            if (!product) throw new Error('Salah satu produk tidak lagi tersedia.');

            const variant = entry.variantId
              ? product.variants.find((v) => v.id === entry.variantId && v.isActive)
              : undefined;
            if (entry.variantId && !variant) {
              throw new Error(`Variasi produk untuk "${product.name}" tidak tersedia.`);
            }

            const available = variant ? variant.stock : product.stock;
            if (available < entry.quantity) {
              throw new Error(
                `Stok "${product.name}${variant ? ` (${variant.name})` : ''}" tidak mencukupi (tersisa ${available}).`,
              );
            }

            const unitPrice = Math.max(0, product.price + (variant?.priceDelta ?? 0));
            const lineTotal = unitPrice * entry.quantity;
            subtotal += lineTotal;

            const primaryImg = sortImages(product.images)[0];
            orderItems.push({
              id: newId('oi'),
              productId: product.id,
              productName: product.name,
              productImage: primaryImg?.url || '',
              productCropPreset: primaryImg?.cropPreset || 'default',
              variantId: variant?.id || null,
              variantName: variant?.name || null,
              unitPrice,
              quantity: entry.quantity,
              lineTotal,
            });
          }

          for (const entry of aggregated.values()) {
            const product = db.products.find((p) => p.id === entry.productId)!;
            if (entry.variantId) {
              const variant = product.variants.find((v) => v.id === entry.variantId)!;
              variant.stock -= entry.quantity;
              product.stock = Math.max(0, product.stock - entry.quantity);
            } else {
              product.stock -= entry.quantity;
            }
            product.updatedAt = new Date().toISOString();
          }

          const totalAmount = subtotal + courier.cost;
          const now = new Date().toISOString();
          const isCod = parsed.paymentMethod === 'cod';
          const initialStatus: OrderStatus = isCod ? 'confirmed' : 'pending_payment';
          const initialPaymentStatus = isCod ? 'cod_pending' : 'unpaid';

          const createdOrder: OrderRecord = {
            id: newId('ord'),
            orderNumber: formatOrderNumber(),
            userId: user.id,
            customerEmail: user.email,
            customerName: user.fullName,
            status: initialStatus,
            paymentMethod: parsed.paymentMethod,
            paymentStatus: initialPaymentStatus,
            subtotal,
            shippingCost: courier.cost,
            totalAmount,
            courierCode: courier.code,
            courierName: courier.name,
            trackingNumber: '',
            shippingAddress: parsed.shippingAddress,
            notes: parsed.notes?.trim() || '',
            paymentProofFilename: null,
            paymentProofUrl: null,
            paymentNote: null,
            stockRestored: false,
            items: orderItems,
            timeline: [
              {
                id: newId('tl'),
                status: initialStatus,
                label: ORDER_STATUS_LABELS[initialStatus],
                note: isCod
                  ? 'Pesanan COD diterima dan menunggu persiapan toko.'
                  : 'Pesanan berhasil dibuat. Silakan selesaikan pembayaran.',
                actor: 'Sistem',
                createdAt: now,
              },
            ],
            createdAt: now,
            updatedAt: now,
          };

          db.orders.unshift(createdOrder);

          if (!parsed.items || parsed.items.length === 0) {
            db.cartItems = db.cartItems.filter((ci) => ci.userId !== user.id);
          }

          pushNotification(
            db,
            user.id,
            `Pesanan ${createdOrder.orderNumber} dibuat`,
            isCod
              ? 'Pesanan COD Anda sedang menunggu konfirmasi persiapan dari toko.'
              : 'Silakan selesaikan pembayaran sesuai metode yang dipilih.',
            createdOrder.id,
          );
          pushAdminNotifications(
            db,
            `Pesanan baru: ${createdOrder.orderNumber}`,
            `${user.fullName} memesan senilai Rp${totalAmount.toLocaleString('id-ID')}.`,
            createdOrder.id,
          );

          return createdOrder;
        });

        res.status(201).json({ order });
      } catch (err) {
        const msg = getErrorMessage(err);
        res.status(msg.includes('DATABASE_URL') ? 503 : 400).json({ error: msg });
      }
    }),
  );

  router.get(
    '/orders/my',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const orders = db.orders.filter((o) => o.userId === req.authUser!.id);
      res.json({ orders });
    }),
  );

  router.get(
    '/orders/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const order = db.orders.find(
        (o) => o.id === req.params.id || o.orderNumber === req.params.id,
      );
      if (!order) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }
      if (order.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
        res.status(403).json({ error: 'Anda tidak memiliki akses ke pesanan ini.' });
        return;
      }
      res.json({ order, statusLabels: ORDER_STATUS_LABELS });
    }),
  );

  router.post(
    '/orders/:id/simulate-qris',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const updated = await mutateDatabase((db) => {
          const order = db.orders.find(
            (o) => o.id === req.params.id && o.userId === req.authUser!.id,
          );
          if (!order) throw new Error('Pesanan tidak ditemukan.');
          if (order.paymentMethod !== 'qris_sim') {
            throw new Error('Pesanan ini tidak menggunakan metode QRIS Simulasi.');
          }
          if (order.status === 'cancelled') {
            throw new Error('Pesanan yang dibatalkan tidak dapat dibayar.');
          }
          if (order.paymentStatus === 'simulated_paid' || order.paymentStatus === 'verified') {
            return order;
          }
          const now = new Date().toISOString();
          order.paymentStatus = 'simulated_paid';
          order.status = 'payment_review';
          order.updatedAt = now;
          order.timeline.push({
            id: newId('tl'),
            status: 'payment_review',
            label: 'Pembayaran QRIS (SIMULASI)',
            note: 'Pembayaran disimulasikan oleh pelanggan. Bukan transaksi asli; menunggu konfirmasi Admin.',
            actor: req.authUser!.fullName,
            createdAt: now,
          });
          pushAdminNotifications(
            db,
            `Simulasi QRIS: ${order.orderNumber}`,
            'Pelanggan menekan konfirmasi QRIS (SIMULASI). Periksa pesanan sebelum memproses.',
            order.id,
          );
          return order;
        });
        res.json({ order: updated });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.post(
    '/orders/:id/payment-proof',
    requireAuth,
    (req, res, next) => {
      uploadImage.single('proof')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Gagal mengunggah bukti pembayaran.' });
          return;
        }
        next();
      });
    },
    asyncHandler(async (req, res) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Pilih file foto bukti transfer terlebih dahulu.' });
        return;
      }

      const filename = buildUploadFilename(file.mimetype);
      let savedMedia = false;
      try {
        await saveMediaFile({
          filename,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          data: file.buffer,
          isPaymentProof: true,
          ownerUserId: req.authUser!.id,
        });
        savedMedia = true;

        let oldFilenameToDelete: string | null = null;
        const updated = await mutateDatabase((db) => {
          const order = db.orders.find(
            (o) => o.id === req.params.id && o.userId === req.authUser!.id,
          );
          if (!order) throw new Error('Pesanan tidak ditemukan.');
          if (order.paymentMethod !== 'bank_transfer') {
            throw new Error('Pesanan ini tidak menggunakan transfer bank.');
          }
          if (order.status === 'cancelled') {
            throw new Error('Pesanan sudah dibatalkan.');
          }

          oldFilenameToDelete = order.paymentProofFilename || null;

          const now = new Date().toISOString();
          order.paymentProofFilename = filename;
          order.paymentProofUrl = `/api/uploads/${filename}`;
          order.paymentStatus = 'awaiting_verification';
          order.status = 'payment_review';
          order.paymentNote = String(req.body.note || '').trim().slice(0, 300) || null;
          order.updatedAt = now;
          order.timeline.push({
            id: newId('tl'),
            status: 'payment_review',
            label: 'Bukti Transfer Diunggah',
            note: 'Menunggu verifikasi manual oleh Admin.',
            actor: req.authUser!.fullName,
            createdAt: now,
          });
          pushAdminNotifications(
            db,
            `Bukti transfer: ${order.orderNumber}`,
            `${req.authUser!.fullName} telah mengunggah bukti transfer. Silakan verifikasi.`,
            order.id,
          );
          return order;
        });

        if (oldFilenameToDelete) {
          await deleteMediaFile(oldFilenameToDelete).catch(() => {});
        }
        res.json({ order: updated });
      } catch (err) {
        if (savedMedia) {
          await deleteMediaFile(filename).catch(() => {});
        }
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.post(
    '/orders/:id/cancel',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const updated = await mutateDatabase((db) => {
          const order = db.orders.find(
            (o) => o.id === req.params.id && o.userId === req.authUser!.id,
          );
          if (!order) throw new Error('Pesanan tidak ditemukan.');
          if (!['pending_payment', 'payment_review'].includes(order.status)) {
            throw new Error(
              'Pesanan yang sudah diproses atau dikirim tidak dapat dibatalkan sendiri.',
            );
          }

          if (!order.stockRestored && CANCELLABLE_FOR_STOCK_RESTORE.includes(order.status)) {
            for (const item of order.items) {
              const product = db.products.find((p) => p.id === item.productId);
              if (!product) continue;
              if (item.variantId) {
                const variant = product.variants.find((v) => v.id === item.variantId);
                if (variant) variant.stock += item.quantity;
              }
              product.stock += item.quantity;
              product.updatedAt = new Date().toISOString();
            }
            order.stockRestored = true;
          }

          const now = new Date().toISOString();
          order.status = 'cancelled';
          if (order.paymentStatus === 'verified') order.paymentStatus = 'refunded';
          order.updatedAt = now;
          order.timeline.push({
            id: newId('tl'),
            status: 'cancelled',
            label: 'Pesanan Dibatalkan',
            note: 'Dibatalkan oleh pelanggan. Stok produk telah dikembalikan.',
            actor: req.authUser!.fullName,
            createdAt: now,
          });
          pushAdminNotifications(
            db,
            `Pesanan dibatalkan: ${order.orderNumber}`,
            'Pelanggan membatalkan pesanan; stok dikembalikan otomatis.',
            order.id,
          );
          return order;
        });
        res.json({ order: updated });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.post(
    '/orders/:id/confirm-received',
    requireAuth,
    asyncHandler(async (req, res) => {
      try {
        const updated = await mutateDatabase((db) => {
          const order = db.orders.find(
            (o) => o.id === req.params.id && o.userId === req.authUser!.id,
          );
          if (!order) throw new Error('Pesanan tidak ditemukan.');
          if (order.status !== 'shipped') {
            throw new Error(
              'Hanya pesanan yang sedang dikirim yang dapat dikonfirmasi selesai.',
            );
          }
          const now = new Date().toISOString();
          order.status = 'completed';
          if (order.paymentMethod === 'cod') order.paymentStatus = 'cod_paid';
          order.updatedAt = now;
          order.timeline.push({
            id: newId('tl'),
            status: 'completed',
            label: 'Pesanan Selesai',
            note: 'Dikonfirmasi diterima oleh pelanggan.',
            actor: req.authUser!.fullName,
            createdAt: now,
          });
          pushAdminNotifications(
            db,
            `Pesanan selesai: ${order.orderNumber}`,
            'Pelanggan telah mengonfirmasi penerimaan pesanan.',
            order.id,
          );
          return order;
        });
        res.json({ order: updated });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // --- Notifications ---
  router.get(
    '/notifications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const notifications = db.notifications
        .filter((n) => n.userId === req.authUser!.id)
        .slice(0, 50);
      res.json({ notifications });
    }),
  );

  router.post(
    '/notifications/:id/read',
    requireAuth,
    asyncHandler(async (req, res) => {
      await mutateDatabase((db) => {
        const n = db.notifications.find(
          (x) => x.id === req.params.id && x.userId === req.authUser!.id,
        );
        if (n) n.isRead = true;
      });
      res.json({ ok: true });
    }),
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      await mutateDatabase((db) => {
        for (const n of db.notifications) {
          if (n.userId === req.authUser!.id) n.isRead = true;
        }
      });
      res.json({ ok: true });
    }),
  );

  // --- Integrations Prep (Midtrans & Shipping API) ---
  router.post('/integrations/midtrans/create-transaction', requireAuth, (_req, res) => {
    if (!process.env.MIDTRANS_SERVER_KEY) {
      res.status(503).json({
        configured: false,
        error:
          'Integrasi Midtrans belum aktif. Isi MIDTRANS_SERVER_KEY dan MIDTRANS_CLIENT_KEY di Environment Variables untuk pembayaran QRIS/VA otomatis.',
      });
      return;
    }
    res.status(501).json({
      configured: true,
      error:
        'Hook Midtrans terdeteksi. Hubungkan endpoint Snap API sesuai server key produksi/sandbox Anda.',
    });
  });

  router.post('/integrations/midtrans/webhook', (req, res) => {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      res.status(503).json({ error: 'MIDTRANS_SERVER_KEY belum dikonfigurasi.' });
      return;
    }
    const { order_id, status_code, gross_amount, signature_key } = req.body || {};
    const expected = crypto
      .createHash('sha512')
      .update(`${order_id || ''}${status_code || ''}${gross_amount || ''}${serverKey}`)
      .digest('hex');
    if (signature_key !== expected) {
      res.status(403).json({ error: 'Signature webhook tidak valid.' });
      return;
    }
    res.json({ ok: true, message: 'Webhook Midtrans terverifikasi.' });
  });

  router.get('/integrations/shipping/track', requireAuth, (req, res) => {
    const resi = String(req.query.resi || '').trim();
    if (!process.env.SHIPPING_API_KEY) {
      res.json({
        liveApi: false,
        trackingNumber: resi,
        message:
          'Pelacakan kurir real-time belum terhubung karena SHIPPING_API_KEY belum diisi. Gunakan nomor resi pada situs ekspedisi terkait.',
      });
      return;
    }
    res.json({
      liveApi: true,
      trackingNumber: resi,
      message:
        'API kurir terkonfigurasi. Hubungkan endpoint kurir aktif untuk mengambil riwayat resi otomatis.',
    });
  });

  // =========================================================================
  // ADMIN / RESELLER ROUTES (Strictly protected by requireAdmin)
  // =========================================================================
  router.get(
    '/admin/summary',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      const activeOrders = db.orders.filter((o) => o.status !== 'cancelled');
      const revenue = activeOrders
        .filter(
          (o) =>
            ['verified', 'cod_paid', 'simulated_paid'].includes(o.paymentStatus) ||
            ['confirmed', 'preparing', 'packing', 'shipped', 'completed'].includes(o.status),
        )
        .reduce((acc, o) => acc + o.totalAmount, 0);

      const pendingVerification = db.orders.filter((o) => o.status === 'payment_review').length;
      const totalOrders = db.orders.length;
      const completedOrders = db.orders.filter((o) => o.status === 'completed').length;
      const lowStockProducts = db.products.filter((p) => p.isActive && p.stock <= 10);
      const totalCustomers = db.users.filter((u) => u.role === 'customer').length;

      const salesMap = new Map<string, { name: string; qty: number; revenue: number }>();
      for (const order of activeOrders) {
        for (const item of order.items) {
          const prev = salesMap.get(item.productId) || {
            name: item.productName,
            qty: 0,
            revenue: 0,
          };
          prev.qty += item.quantity;
          prev.revenue += item.lineTotal;
          salesMap.set(item.productId, prev);
        }
      }
      const topProducts = [...salesMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 6);

      const dailyRevenue: { date: string; label: string; total: number; orders: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const isoDate = d.toISOString().slice(0, 10);
        const dayOrders = activeOrders.filter((o) => o.createdAt.slice(0, 10) === isoDate);
        dailyRevenue.push({
          date: isoDate,
          label: d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' }),
          total: dayOrders.reduce((acc, o) => acc + o.totalAmount, 0),
          orders: dayOrders.length,
        });
      }

      res.json({
        revenue,
        totalOrders,
        completedOrders,
        pendingVerification,
        totalProducts: db.products.length,
        lowStockCount: lowStockProducts.length,
        lowStockProducts: lowStockProducts.map((p) => ({
          id: p.id,
          name: p.name,
          stock: p.stock,
        })),
        totalCustomers,
        topProducts,
        dailyRevenue,
        recentOrders: db.orders.slice(0, 6),
        bankAccount: db.bankAccount,
        integrations: getIntegrationsStatus(),
      });
    }),
  );

  router.put(
    '/admin/bank-account',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const schema = z.object({
          bankName: z.string().trim().min(2).max(80),
          accountNumber: z.string().trim().min(3).max(50),
          accountHolder: z.string().trim().min(2).max(100),
        });
        const parsed = schema.parse(req.body);
        const bankAccount = await mutateDatabase((db) => {
          db.bankAccount = parsed;
          return db.bankAccount;
        });
        res.json({ bankAccount });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // Admin Categories
  router.get(
    '/admin/categories',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      res.json({ categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder) });
    }),
  );

  router.post(
    '/admin/categories',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const parsed = categorySchema.parse(req.body);
        const cat = await mutateDatabase((db) => {
          const slug = slugify(parsed.name);
          if (db.categories.some((c) => c.slug === slug)) {
            throw new Error('Kategori dengan nama ini sudah ada.');
          }
          const created = {
            id: newId('cat'),
            slug,
            name: parsed.name.toUpperCase(),
            sortOrder: parsed.sortOrder ?? db.categories.length + 1,
            createdAt: new Date().toISOString(),
          };
          db.categories.push(created);
          return created;
        });
        res.status(201).json({ category: cat });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.delete(
    '/admin/categories/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        await mutateDatabase((db) => {
          const inUse = db.products.some((p) => p.categoryId === req.params.id);
          if (inUse) throw new Error('Kategori masih memiliki produk dan tidak dapat dihapus.');
          const idx = db.categories.findIndex((c) => c.id === req.params.id);
          if (idx === -1) throw new Error('Kategori tidak ditemukan.');
          db.categories.splice(idx, 1);
        });
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // Admin Products CRUD
  router.get(
    '/admin/products',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      const products = [...db.products]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((p) => ({
          ...p,
          images: sortImages(p.images),
          categoryName: db.categories.find((c) => c.id === p.categoryId)?.name || '',
        }));
      res.json({ products });
    }),
  );

  router.post(
    '/admin/products',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const parsed = productCreateUpdateSchema.parse(req.body);
        const created = await mutateDatabase((db) => {
          if (!db.categories.some((c) => c.id === parsed.categoryId)) {
            throw new Error('Kategori tidak valid.');
          }
          const now = new Date().toISOString();
          const product: ProductRecord = {
            id: newId('prod'),
            categoryId: parsed.categoryId,
            slug: `${slugify(parsed.name)}-${crypto.randomBytes(2).toString('hex')}`,
            name: parsed.name,
            price: parsed.price,
            description: parsed.description,
            stock: parsed.stock,
            isFeatured: parsed.isFeatured ?? false,
            isActive: parsed.isActive ?? true,
            sortOrder: db.products.length + 1,
            images: [],
            variants: (parsed.variants || []).map((v) => ({
              id: v.id || newId('var'),
              name: v.name,
              priceDelta: v.priceDelta,
              stock: v.stock,
              isActive: v.isActive ?? true,
            })),
            createdAt: now,
            updatedAt: now,
          };
          db.products.push(product);
          return product;
        });
        res.status(201).json({ product: created });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.put(
    '/admin/products/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const parsed = productCreateUpdateSchema.parse(req.body);
        const updated = await mutateDatabase((db) => {
          const product = db.products.find((p) => p.id === req.params.id);
          if (!product) throw new Error('Produk tidak ditemukan.');
          if (!db.categories.some((c) => c.id === parsed.categoryId)) {
            throw new Error('Kategori tidak valid.');
          }
          product.categoryId = parsed.categoryId;
          product.name = parsed.name;
          product.price = parsed.price;
          product.description = parsed.description;
          product.stock = parsed.stock;
          product.isFeatured = parsed.isFeatured ?? product.isFeatured;
          product.isActive = parsed.isActive ?? product.isActive;
          if (parsed.variants) {
            product.variants = parsed.variants.map((v) => ({
              id: v.id || newId('var'),
              name: v.name,
              priceDelta: v.priceDelta,
              stock: v.stock,
              isActive: v.isActive ?? true,
            }));
          }
          product.updatedAt = new Date().toISOString();
          return product;
        });
        res.json({ product: { ...updated, images: sortImages(updated.images) } });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.delete(
    '/admin/products/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const filenamesToDelete: string[] = [];
        await mutateDatabase((db) => {
          const idx = db.products.findIndex((p) => p.id === req.params.id);
          if (idx === -1) throw new Error('Produk tidak ditemukan.');
          const product = db.products[idx];
          for (const img of product.images) {
            if (img.filename) filenamesToDelete.push(img.filename);
          }
          db.products.splice(idx, 1);
        });
        for (const fn of filenamesToDelete) {
          await deleteMediaFile(fn).catch(() => {});
        }
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // --- Admin Product Image Management (Memory upload → PostgreSQL BYTEA / local disk) ---
  router.post(
    '/admin/products/:id/images',
    requireAdmin,
    (req, res, next) => {
      uploadImage.array('images', 8)(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Gagal mengunggah foto produk.' });
          return;
        }
        next();
      });
    },
    asyncHandler(async (req, res) => {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Pilih minimal satu file gambar.' });
        return;
      }

      const uploadedMeta: { filename: string; mimeType: string }[] = [];
      try {
        for (const file of files) {
          const filename = buildUploadFilename(file.mimetype);
          await saveMediaFile({
            filename,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            data: file.buffer,
            isPaymentProof: false,
            ownerUserId: req.authUser!.id,
          });
          uploadedMeta.push({ filename, mimeType: file.mimetype });
        }

        const product = await mutateDatabase((db) => {
          const p = db.products.find((item) => item.id === req.params.id);
          if (!p) throw new Error('Produk tidak ditemukan.');
          const hasPrimary = p.images.some((i) => i.isPrimary);
          const now = new Date().toISOString();
          uploadedMeta.forEach((meta, idx) => {
            p.images.push({
              id: newId('img'),
              productId: p.id,
              url: `/api/uploads/${meta.filename}`,
              filename: meta.filename,
              altText: p.name,
              isPrimary: !hasPrimary && idx === 0,
              sortOrder: p.images.length + idx,
              cropPreset: 'default',
              createdAt: now,
            });
          });
          p.updatedAt = now;
          return p;
        });
        res.status(201).json({ product: { ...product, images: sortImages(product.images) } });
      } catch (err) {
        for (const meta of uploadedMeta) {
          await deleteMediaFile(meta.filename).catch(() => {});
        }
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.put(
    '/admin/products/:id/images/:imageId/replace',
    requireAdmin,
    (req, res, next) => {
      uploadImage.single('image')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Gagal mengganti foto produk.' });
          return;
        }
        next();
      });
    },
    asyncHandler(async (req, res) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Pilih file foto pengganti.' });
        return;
      }

      const filename = buildUploadFilename(file.mimetype);
      let savedNew = false;
      try {
        await saveMediaFile({
          filename,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          data: file.buffer,
          isPaymentProof: false,
          ownerUserId: req.authUser!.id,
        });
        savedNew = true;

        let oldFilename: string | null = null;
        const product = await mutateDatabase((db) => {
          const p = db.products.find((item) => item.id === req.params.id);
          if (!p) throw new Error('Produk tidak ditemukan.');
          const img = p.images.find((i) => i.id === req.params.imageId);
          if (!img) throw new Error('Foto tidak ditemukan.');

          oldFilename = img.filename || null;
          img.url = `/api/uploads/${filename}`;
          img.filename = filename;
          img.cropPreset = 'default';
          p.updatedAt = new Date().toISOString();
          return p;
        });

        if (oldFilename) {
          await deleteMediaFile(oldFilename).catch(() => {});
        }
        res.json({ product: { ...product, images: sortImages(product.images) } });
      } catch (err) {
        if (savedNew) {
          await deleteMediaFile(filename).catch(() => {});
        }
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.put(
    '/admin/products/:id/images/:imageId/primary',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const product = await mutateDatabase((db) => {
          const p = db.products.find((item) => item.id === req.params.id);
          if (!p) throw new Error('Produk tidak ditemukan.');
          const target = p.images.find((i) => i.id === req.params.imageId);
          if (!target) throw new Error('Foto tidak ditemukan.');
          for (const img of p.images) img.isPrimary = img.id === target.id;
          p.updatedAt = new Date().toISOString();
          return p;
        });
        res.json({ product: { ...product, images: sortImages(product.images) } });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.put(
    '/admin/products/:id/images/reorder',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const schema = z.object({ imageIds: z.array(z.string().min(1)).min(1) });
        const { imageIds } = schema.parse(req.body);
        const product = await mutateDatabase((db) => {
          const p = db.products.find((item) => item.id === req.params.id);
          if (!p) throw new Error('Produk tidak ditemukan.');
          imageIds.forEach((id, idx) => {
            const found = p.images.find((img) => img.id === id);
            if (found) found.sortOrder = idx;
          });
          p.updatedAt = new Date().toISOString();
          return p;
        });
        res.json({ product: { ...product, images: sortImages(product.images) } });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  router.delete(
    '/admin/products/:id/images/:imageId',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        let deletedFilename: string | null = null;
        const product = await mutateDatabase((db) => {
          const p = db.products.find((item) => item.id === req.params.id);
          if (!p) throw new Error('Produk tidak ditemukan.');
          const idx = p.images.findIndex((i) => i.id === req.params.imageId);
          if (idx === -1) throw new Error('Foto tidak ditemukan.');
          const [removed] = p.images.splice(idx, 1);
          deletedFilename = removed.filename || null;
          if (removed.isPrimary && p.images.length > 0) {
            p.images[0].isPrimary = true;
          }
          p.updatedAt = new Date().toISOString();
          return p;
        });
        if (deletedFilename) {
          await deleteMediaFile(deletedFilename).catch(() => {});
        }
        res.json({ product: { ...product, images: sortImages(product.images) } });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // Admin Orders Management
  router.get(
    '/admin/orders',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const db = await loadDatabase();
      const statusFilter = String(req.query.status || 'all');
      let orders = db.orders;
      if (statusFilter !== 'all') {
        orders = orders.filter((o) => o.status === statusFilter);
      }
      res.json({ orders, statusLabels: ORDER_STATUS_LABELS });
    }),
  );

  router.put(
    '/admin/orders/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      try {
        const parsed = adminOrderUpdateSchema.parse(req.body);
        const updated = await mutateDatabase((db) => {
          const order = db.orders.find((o) => o.id === req.params.id);
          if (!order) throw new Error('Pesanan tidak ditemukan.');
          const now = new Date().toISOString();
          const actor = req.authUser!.fullName;

          if (parsed.paymentAction === 'verify') {
            order.paymentStatus = 'verified';
            if (order.status === 'pending_payment' || order.status === 'payment_review') {
              order.status = 'confirmed';
            }
            order.timeline.push({
              id: newId('tl'),
              status: order.status,
              label: 'Pembayaran Terverifikasi',
              note: parsed.note || 'Pembayaran telah dikonfirmasi oleh Admin.',
              actor,
              createdAt: now,
            });
            pushNotification(
              db,
              order.userId,
              `Pembayaran ${order.orderNumber} terverifikasi`,
              'Admin telah mengonfirmasi pembayaran Anda. Pesanan segera diproses.',
              order.id,
            );
          } else if (parsed.paymentAction === 'reject') {
            order.paymentStatus = 'rejected';
            order.status = 'pending_payment';
            order.timeline.push({
              id: newId('tl'),
              status: 'pending_payment',
              label: 'Bukti Pembayaran Ditolak',
              note: parsed.note || 'Bukti pembayaran belum sesuai. Silakan unggah ulang.',
              actor,
              createdAt: now,
            });
            pushNotification(
              db,
              order.userId,
              `Bukti pembayaran ${order.orderNumber} perlu diperbaiki`,
              parsed.note || 'Silakan unggah ulang bukti transfer yang jelas dan sesuai nominal.',
              order.id,
            );
          } else if (parsed.paymentAction === 'mark_cod_paid') {
            order.paymentStatus = 'cod_paid';
            order.timeline.push({
              id: newId('tl'),
              status: order.status,
              label: 'Pembayaran COD Diterima',
              note: 'Dana COD telah diterima oleh kurir/toko.',
              actor,
              createdAt: now,
            });
          }

          if (typeof parsed.courierName === 'string' && parsed.courierName.trim()) {
            order.courierName = parsed.courierName.trim();
          }
          if (typeof parsed.trackingNumber === 'string') {
            order.trackingNumber = parsed.trackingNumber.trim();
          }

          if (parsed.status && parsed.status !== order.status) {
            const allowed = ALLOWED_ADMIN_STATUS_TRANSITIONS[order.status] || [];
            if (!allowed.includes(parsed.status)) {
              throw new Error(
                `Perubahan status dari "${ORDER_STATUS_LABELS[order.status]}" ke "${ORDER_STATUS_LABELS[parsed.status]}" tidak diizinkan.`,
              );
            }

            if (parsed.status === 'cancelled' && !order.stockRestored) {
              for (const item of order.items) {
                const product = db.products.find((p) => p.id === item.productId);
                if (!product) continue;
                if (item.variantId) {
                  const variant = product.variants.find((v) => v.id === item.variantId);
                  if (variant) variant.stock += item.quantity;
                }
                product.stock += item.quantity;
                product.updatedAt = now;
              }
              order.stockRestored = true;
              if (order.paymentStatus === 'verified') order.paymentStatus = 'refunded';
            }

            order.status = parsed.status;
            order.timeline.push({
              id: newId('tl'),
              status: parsed.status,
              label: ORDER_STATUS_LABELS[parsed.status],
              note:
                parsed.note ||
                (parsed.status === 'shipped' && order.trackingNumber
                  ? `Dikirim via ${order.courierName} · Resi: ${order.trackingNumber}`
                  : `Status diperbarui oleh Admin.`),
              actor,
              createdAt: now,
            });
            pushNotification(
              db,
              order.userId,
              `${ORDER_STATUS_LABELS[parsed.status]} · ${order.orderNumber}`,
              parsed.status === 'shipped' && order.trackingNumber
                ? `Pesanan dikirim via ${order.courierName}. Nomor resi: ${order.trackingNumber}.`
                : `Status pesanan Anda berubah menjadi ${ORDER_STATUS_LABELS[parsed.status]}.`,
              order.id,
            );
          }

          order.updatedAt = now;
          return order;
        });
        res.json({ order: updated });
      } catch (err) {
        res.status(400).json({ error: getErrorMessage(err) });
      }
    }),
  );

  // Admin Customers Directory (never exposes password hashes/salts)
  router.get(
    '/admin/customers',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      const customers = db.users
        .filter((u) => u.role === 'customer')
        .map((u) => {
          const userOrders = db.orders.filter((o) => o.userId === u.id);
          const totalSpend = userOrders
            .filter((o) => o.status !== 'cancelled')
            .reduce((acc, o) => acc + o.totalAmount, 0);
          return {
            ...toPublicUser(u),
            orderCount: userOrders.length,
            totalSpend,
          };
        });
      res.json({ customers });
    }),
  );

  // Admin Sales Report CSV Export
  router.get(
    '/admin/reports/export',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const db = await loadDatabase();
      const header = [
        'No Pesanan',
        'Tanggal',
        'Pelanggan',
        'Email',
        'Status Pesanan',
        'Metode Bayar',
        'Status Bayar',
        'Subtotal',
        'Ongkir',
        'Total',
        'Kurir',
        'No Resi',
      ];
      const rows = db.orders.map((o) => [
        o.orderNumber,
        new Date(o.createdAt).toLocaleString('id-ID'),
        o.customerName,
        o.customerEmail,
        ORDER_STATUS_LABELS[o.status],
        o.paymentMethod,
        o.paymentStatus,
        o.subtotal,
        o.shippingCost,
        o.totalAmount,
        o.courierName,
        o.trackingNumber,
      ]);
      const csv = [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="laporan-macarolbitesku.csv"');
      res.send(`\uFEFF${csv}`);
    }),
  );

  // Explicit API 404 handler (never return HTML for unknown /api/* routes)
  router.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  return router;
}
