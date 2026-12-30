import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  isPostgresConfigured,
  pgCheckHealth,
  pgCreateSession,
  pgDeleteMediaFile,
  pgDeleteSession,
  pgFindSession,
  pgLoadDatabase,
  pgMutateDatabase,
  pgReadMediaFile,
  pgSaveMediaFile,
} from './pg.ts';
import { buildInitialSeed } from './seed.ts';
import type { DatabaseSchema, MediaFileRecord, SessionRecord } from './types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

export function isVercelRuntime(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
}

export function getStorageMode(): 'postgresql' | 'local' | 'unconfigured_vercel' {
  if (isPostgresConfigured()) return 'postgresql';
  if (isVercelRuntime()) return 'unconfigured_vercel';
  return 'local';
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function ensureLocalDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

let cachedLocalDb: DatabaseSchema | null = null;
let localWriteQueue: Promise<unknown> = Promise.resolve();

function loadLocalDatabase(): DatabaseSchema {
  if (cachedLocalDb) return cachedLocalDb;
  ensureLocalDirs();
  if (!fs.existsSync(DB_FILE)) {
    cachedLocalDb = buildInitialSeed();
    persistLocalSync(cachedLocalDb);
    return cachedLocalDb;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as DatabaseSchema;
    if (!parsed || !Array.isArray(parsed.products)) {
      cachedLocalDb = buildInitialSeed();
      persistLocalSync(cachedLocalDb);
      return cachedLocalDb;
    }
    if (!Array.isArray(parsed.sessions)) parsed.sessions = [];
    cachedLocalDb = parsed;
    return cachedLocalDb;
  } catch (err) {
    console.error('[store] Gagal membaca database lokal, membuat salinan baru:', err);
    cachedLocalDb = buildInitialSeed();
    persistLocalSync(cachedLocalDb);
    return cachedLocalDb;
  }
}

function persistLocalSync(db: DatabaseSchema): void {
  ensureLocalDirs();
  const tmpFile = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

// --- Unified Async Database API ---
export async function loadDatabase(): Promise<DatabaseSchema> {
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    return pgLoadDatabase();
  }
  if (mode === 'unconfigured_vercel') {
    // Allow read-only initial catalog view on Vercel before DATABASE_URL is connected
    return buildInitialSeed();
  }
  return loadLocalDatabase();
}

export async function mutateDatabase<T>(
  fn: (db: DatabaseSchema) => T | Promise<T>,
): Promise<T> {
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    return pgMutateDatabase(fn);
  }
  if (mode === 'unconfigured_vercel') {
    throw new Error(
      'Database PostgreSQL belum dikonfigurasi di Vercel. Tambahkan DATABASE_URL pada Environment Variables proyek Vercel Anda lalu redeploy.',
    );
  }

  const task = localWriteQueue.then(async () => {
    const db = loadLocalDatabase();
    const snapshot = JSON.stringify(db);
    try {
      const result = await fn(db);
      persistLocalSync(db);
      return result;
    } catch (error) {
      cachedLocalDb = JSON.parse(snapshot) as DatabaseSchema;
      throw error;
    }
  });
  localWriteQueue = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

// --- Unified Session Storage ---
export async function saveSessionRecord(session: SessionRecord): Promise<void> {
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    await pgCreateSession(session);
    return;
  }
  if (mode === 'unconfigured_vercel') {
    throw new Error(
      'Database PostgreSQL belum dikonfigurasi di Vercel. Tambahkan DATABASE_URL untuk mengaktifkan login permanen.',
    );
  }
  await mutateDatabase((db) => {
    if (!Array.isArray(db.sessions)) db.sessions = [];
    const now = Date.now();
    db.sessions = db.sessions.filter(
      (s) => s.tokenHash !== session.tokenHash && new Date(s.expiresAt).getTime() > now,
    );
    db.sessions.push(session);
  });
}

export async function findSessionRecord(tokenHash: string): Promise<SessionRecord | null> {
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    return pgFindSession(tokenHash);
  }
  if (mode === 'unconfigured_vercel') {
    return null;
  }
  const db = loadLocalDatabase();
  const list = Array.isArray(db.sessions) ? db.sessions : [];
  const found = list.find(
    (s) => s.tokenHash === tokenHash && new Date(s.expiresAt).getTime() > Date.now(),
  );
  return found || null;
}

export async function deleteSessionRecord(tokenHash: string): Promise<void> {
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    await pgDeleteSession(tokenHash);
    return;
  }
  if (mode === 'unconfigured_vercel') return;
  await mutateDatabase((db) => {
    if (!Array.isArray(db.sessions)) return;
    db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
  });
}

// --- Unified Media File Storage (PostgreSQL BYTEA on Vercel, disk in local preview) ---
export async function saveMediaFile(file: MediaFileRecord): Promise<void> {
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    await pgSaveMediaFile(file);
    return;
  }
  if (mode === 'unconfigured_vercel') {
    throw new Error(
      'Database PostgreSQL belum dikonfigurasi di Vercel. Tambahkan DATABASE_URL agar foto dapat disimpan permanen.',
    );
  }
  ensureLocalDirs();
  const safeName = path.basename(file.filename);
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Nama file tidak valid.');
  }
  fs.writeFileSync(resolved, file.data);
}

export async function readMediaFile(filename: string): Promise<MediaFileRecord | null> {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
    return null;
  }

  const mode = getStorageMode();
  if (mode === 'postgresql') {
    return pgReadMediaFile(safeName);
  }
  if (mode === 'unconfigured_vercel') {
    return null;
  }

  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    return null;
  }
  const ext = path.extname(safeName).toLowerCase();
  const buf = fs.readFileSync(resolved);
  return {
    filename: safeName,
    mimeType: MIME_BY_EXT[ext] || 'application/octet-stream',
    sizeBytes: buf.byteLength,
    data: buf,
    isPaymentProof: false,
  };
}

export async function deleteMediaFile(filename?: string | null): Promise<void> {
  if (!filename) return;
  const safeName = path.basename(filename);
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    await pgDeleteMediaFile(safeName);
    return;
  }
  if (mode === 'unconfigured_vercel') return;
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

export async function checkDatabaseHealth(): Promise<{
  mode: 'postgresql' | 'local' | 'unconfigured_vercel';
  ok: boolean;
  message: string;
}> {
  const mode = getStorageMode();
  if (mode === 'postgresql') {
    const res = await pgCheckHealth();
    return {
      mode,
      ok: res.ok,
      message: res.ok
        ? 'Terhubung ke database PostgreSQL permanen.'
        : res.error || 'Koneksi PostgreSQL bermasalah.',
    };
  }
  if (mode === 'unconfigured_vercel') {
    return {
      mode,
      ok: false,
      message: 'DATABASE_URL belum diatur pada Environment Variables Vercel.',
    };
  }
  return {
    mode,
    ok: true,
    message: 'Berjalan dalam mode penyimpanan lokal (preview/pengembangan).',
  };
}

// --- Pure helpers ---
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
