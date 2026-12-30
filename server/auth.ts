import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import {
  deleteSessionRecord,
  findSessionRecord,
  loadDatabase,
  saveSessionRecord,
} from './store.ts';
import type { PublicUser, UserRecord, UserRole } from './types.ts';

const SESSION_COOKIE_NAME = 'mk_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 hari (permanen sampai logout)

export function hashPassword(
  password: string,
  existingSalt?: string,
): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: string, role: UserRole): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await saveSessionRecord({
    tokenHash: hashToken(rawToken),
    userId,
    role,
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  });
  return rawToken;
}

export async function revokeSession(req: Request): Promise<void> {
  const { token } = extractSessionToken(req);
  if (!token) return;
  await deleteSessionRecord(hashToken(token)).catch(() => {});
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps && !isVercel) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else if (isHttps) {
    parts.push('Secure', 'SameSite=Lax');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps && !isVercel) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else if (isHttps) {
    parts.push('Secure', 'SameSite=Lax');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function extractSessionToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function verifyCsrfForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)
      ?.split(',')[0]
      ?.trim();
    const host = forwardedHost || req.headers.host;
    return Boolean(host && originHost === host);
  } catch {
    return false;
  }
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function verifyAdminPasscode(input: string): boolean {
  const configured = process.env.ADMIN_PASSCODE?.trim();
  if (!configured) return false;
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(configured, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface AuthedRequest extends Request {
  authUser?: PublicUser;
  authViaCookie?: boolean;
}

async function resolveUser(req: AuthedRequest): Promise<PublicUser | null> {
  const { token, viaCookie } = extractSessionToken(req);
  if (!token) return null;
  const session = await findSessionRecord(hashToken(token));
  if (!session) return null;
  const db = await loadDatabase();
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;
  req.authViaCookie = viaCookie;
  return toPublicUser(user);
}

export function createAuthMiddleware() {
  const optionalAuth = (req: AuthedRequest, _res: Response, next: NextFunction) => {
    resolveUser(req)
      .then((user) => {
        if (user) req.authUser = user;
        next();
      })
      .catch((err) => {
        console.error('[auth] optionalAuth error:', err);
        next();
      });
  };

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    resolveUser(req)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk melanjutkan.' });
          return;
        }
        if (req.authViaCookie && !verifyCsrfForCookieMutation(req)) {
          res
            .status(403)
            .json({ error: 'Permintaan tidak dapat diverifikasi. Muat ulang halaman dan coba lagi.' });
          return;
        }
        req.authUser = user;
        next();
      })
      .catch((err) => {
        console.error('[auth] requireAuth error:', err);
        res.status(503).json({
          error: 'Gagal memverifikasi sesi pengguna. Pastikan koneksi database aktif.',
        });
      });
  };

  const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
    resolveUser(req)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: 'Silakan masuk sebagai admin terlebih dahulu.' });
          return;
        }
        if (req.authViaCookie && !verifyCsrfForCookieMutation(req)) {
          res
            .status(403)
            .json({ error: 'Permintaan admin tidak dapat diverifikasi. Muat ulang halaman.' });
          return;
        }
        if (user.role !== 'admin') {
          res.status(403).json({ error: 'Akses ditolak. Halaman ini khusus untuk Admin/Reseller.' });
          return;
        }
        req.authUser = user;
        next();
      })
      .catch((err) => {
        console.error('[auth] requireAdmin error:', err);
        res.status(503).json({
          error: 'Gagal memverifikasi akses admin. Pastikan koneksi database aktif.',
        });
      });
  };

  return { optionalAuth, requireAuth, requireAdmin };
}
