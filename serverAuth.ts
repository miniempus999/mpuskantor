import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'auth-store.json');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

// Keep signing secret in server process.env with an ephemeral in-memory random fallback.
const IN_MEMORY_TOKEN_SECRET = crypto.randomBytes(32).toString('hex');
function getTokenSecret(): string {
  const configured = process.env.AUTH_TOKEN_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : IN_MEMORY_TOKEN_SECRET;
}

export type UserRole = 'superadmin' | 'admin' | 'kepsek' | 'guru';

export interface StoredSuperadminRecord {
  username: string;
  passwordHash: string;
  displayName: string;
  claimedAt: string;
}

export interface StoredUserAccount {
  id: string;
  username: string;
  passwordHash: string;
  role: Exclude<UserRole, 'superadmin'>;
  schoolId: string;
  teacherId?: string;
  displayName: string;
  roleLabel: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserAccount {
  id: string;
  username: string;
  role: Exclude<UserRole, 'superadmin'>;
  schoolId: string;
  teacherId?: string;
  displayName: string;
  roleLabel: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionUser {
  id: string;
  username: string;
  role: UserRole;
  schoolId?: string;
  teacherId?: string;
  displayName: string;
  roleLabel: string;
}

interface AuthStoreData {
  superadmin?: StoredSuperadminRecord;
  users: StoredUserAccount[];
}

interface TokenPayload {
  sub: string;
  username: string;
  role: UserRole;
  schoolId?: string;
  teacherId?: string;
  displayName: string;
  roleLabel: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthSessionUser;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function readAuthStore(): AuthStoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return { users: [] };
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AuthStoreData>;
    return {
      superadmin: parsed.superadmin,
      users: Array.isArray(parsed.users) ? parsed.users : [],
    };
  } catch {
    return { users: [] };
  }
}

export function writeAuthStore(data: AuthStoreData): void {
  ensureDataDir();
  const tmpPath = path.resolve(DATA_DIR, `auth-store.${process.pid}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function constantTimeEqualString(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf-8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf-8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function isEnvSuperadminEnabled(): boolean {
  return Boolean(process.env.SUPERADMIN_PASSWORD?.trim());
}

export function getEnvSuperadminUsername(): string {
  const raw = process.env.SUPERADMIN_USERNAME?.trim().toLowerCase();
  return raw && raw.length >= 3 ? raw : 'superadmin';
}

export function isSuperadminConfigured(store = readAuthStore()): boolean {
  return isEnvSuperadminEnabled() || Boolean(store.superadmin?.passwordHash);
}

export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/\s+/g, '');
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,40}$/.test(username);
}

export function toPublicUser(u: StoredUserAccount): PublicUserAccount {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    schoolId: u.schoolId,
    teacherId: u.teacherId,
    displayName: u.displayName,
    roleLabel: u.roleLabel,
    active: u.active,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

export function issueAuthToken(user: AuthSessionUser): string {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
    schoolId: user.schoolId,
    teacherId: user.teacherId,
    displayName: user.displayName,
    roleLabel: user.roleLabel,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const bodyB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getTokenSecret())
    .update(`${headerB64}.${bodyB64}`)
    .digest('base64url');
  return `${headerB64}.${bodyB64}.${sigB64}`;
}

export function verifyAuthToken(token: string): AuthSessionUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, bodyB64, sigB64] = parts;
    if (!headerB64 || !bodyB64 || !sigB64) return null;

    const expectedSig = crypto
      .createHmac('sha256', getTokenSecret())
      .update(`${headerB64}.${bodyB64}`)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const parsed = JSON.parse(
      Buffer.from(bodyB64, 'base64url').toString('utf-8'),
    ) as Partial<TokenPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;

    return {
      id: parsed.sub,
      username: parsed.username,
      role: parsed.role as UserRole,
      schoolId: parsed.schoolId,
      teacherId: parsed.teacherId,
      displayName: parsed.displayName || parsed.username,
      roleLabel: parsed.roleLabel || parsed.role,
    };
  } catch {
    return null;
  }
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk akun terlebih dahulu.' });
    return;
  }
  const token = header.slice(7).trim();
  const user = verifyAuthToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesi masuk tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.' });
    return;
  }

  // Ensure non-superadmin users still exist and remain active
  if (user.role !== 'superadmin') {
    const store = readAuthStore();
    const existing = store.users.find((u) => u.id === user.id);
    if (!existing || !existing.active) {
      res.status(401).json({ error: 'Akun pengguna sudah dinonaktifkan atau dihapus.' });
      return;
    }
    req.authUser = {
      id: existing.id,
      username: existing.username,
      role: existing.role,
      schoolId: existing.schoolId,
      teacherId: existing.teacherId,
      displayName: existing.displayName,
      roleLabel: existing.roleLabel,
    };
    next();
    return;
  }

  req.authUser = user;
  next();
}

export function verifyLoginCredentials(
  usernameInput: string,
  passwordInput: string,
): { ok: true; user: AuthSessionUser } | { ok: false; status: number; error: string } {
  const username = normalizeUsername(usernameInput);
  if (!username || !passwordInput) {
    return { ok: false, status: 400, error: 'Username dan password wajib diisi.' };
  }

  const store = readAuthStore();

  // 1. Env-configured Superadmin ALWAYS takes precedence over any claimed fallback
  if (isEnvSuperadminEnabled()) {
    const envUser = getEnvSuperadminUsername();
    const envPass = process.env.SUPERADMIN_PASSWORD!;
    if (username === envUser) {
      if (!constantTimeEqualString(passwordInput, envPass)) {
        return { ok: false, status: 401, error: 'Username atau password salah.' };
      }
      return {
        ok: true,
        user: {
          id: 'superadmin',
          username: envUser,
          role: 'superadmin',
          displayName: 'Superadmin Pusat',
          roleLabel: 'Superadmin Semua Sekolah',
        },
      };
    }
  } else if (store.superadmin) {
    // 2. Claimed first-run Superadmin fallback
    if (username === store.superadmin.username) {
      if (!verifyPasswordScrypt(passwordInput, store.superadmin.passwordHash)) {
        return { ok: false, status: 401, error: 'Username atau password salah.' };
      }
      return {
        ok: true,
        user: {
          id: 'superadmin',
          username: store.superadmin.username,
          role: 'superadmin',
          displayName: store.superadmin.displayName || 'Superadmin Pusat',
          roleLabel: 'Superadmin Semua Sekolah',
        },
      };
    }
  }

  // 3. School Admin / Kepala Sekolah / Guru accounts
  const user = store.users.find((u) => u.username === username);
  if (!user || !verifyPasswordScrypt(passwordInput, user.passwordHash)) {
    return { ok: false, status: 401, error: 'Username atau password salah.' };
  }
  if (!user.active) {
    return {
      ok: false,
      status: 403,
      error: 'Akun ini sedang dinonaktifkan oleh Superadmin / Admin Sekolah.',
    };
  }

  return {
    ok: true,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      schoolId: user.schoolId,
      teacherId: user.teacherId,
      displayName: user.displayName,
      roleLabel: user.roleLabel,
    },
  };
}
