import crypto from 'node:crypto';
import { getDb } from '../db/index.js';
import type { Diet, PublicUser, UserRecord } from '../types.js';
import { getCityCenter, normalizeCity } from './geo.js';
import { normalizeAllergens, normalizeDiet } from './guardrails.js';

export class AuthError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 401, code = 'UNAUTHORIZED') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function rowToUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    password_hash: String(row.password_hash),
    diet: normalizeDiet(String(row.diet)),
    allergens: normalizeAllergens(JSON.parse(String(row.allergens_json ?? '[]'))),
    city: String(row.city),
    address: String(row.address),
    lat: Number(row.lat),
    lng: Number(row.lng),
    budget: Number(row.budget),
    is_eval: Boolean(row.is_eval),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    diet: user.diet,
    allergens: user.allergens,
    city: user.city,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    budget: user.budget,
    is_eval: user.is_eval,
    created_at: user.created_at,
  };
}

export function createSession(userId: string, label = 'web', ttlDays = 30): string {
  const db = getDb();
  const token = `twg_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, label, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(tokenHash, userId, label, now.toISOString(), expires.toISOString());
  return token;
}

export function revokeSession(token: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function getUserByToken(token: string): UserRecord | null {
  if (!token) return null;
  const db = getDb();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `
      SELECT u.*, s.expires_at AS session_expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `
    )
    .get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (new Date(String(row.session_expires_at)).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return rowToUser(row);
}

export function getUserById(userId: string): UserRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
  return row ? rowToUser(row) : null;
}

export interface SignupInput {
  email: string;
  password: string;
  name?: string;
  diet?: Diet | string;
  allergens?: string[];
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  budget?: number;
}

export function signupUser(input: SignupInput): { user: PublicUser; token: string } {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new AuthError('Please provide a valid email address.', 400, 'INVALID_EMAIL');
  }
  if (!input.password || input.password.length < 6) {
    throw new AuthError('Password must be at least 6 characters long.', 400, 'WEAK_PASSWORD');
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw new AuthError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
  }

  const city = normalizeCity(input.city);
  const center = getCityCenter(city);
  const id = `U_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const diet = normalizeDiet(input.diet ?? 'veg');
  const allergens = normalizeAllergens(input.allergens ?? []);
  const budget = Math.max(50, Number(input.budget ?? 500));
  const address = input.address?.trim() || center.defaultAddress;
  const lat = Number.isFinite(input.lat) ? Number(input.lat) : center.lat;
  const lng = Number.isFinite(input.lng) ? Number(input.lng) : center.lng;
  const name = input.name?.trim() || email.split('@')[0];

  db.prepare(`
    INSERT INTO users (
      id, email, name, password_hash, diet, allergens_json,
      city, address, lat, lng, budget, is_eval, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(id, email, name, hashPassword(input.password), diet, JSON.stringify(allergens), city, address, lat, lng, budget, now, now);

  const user = getUserById(id)!;
  const token = createSession(id, 'web');
  return { user: toPublicUser(user), token };
}

export function loginUser(emailRaw: string, password: string): { user: PublicUser; token: string } {
  const db = getDb();
  const email = emailRaw.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Record<string, unknown> | undefined;
  if (!row) {
    throw new AuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }
  const user = rowToUser(row);
  if (!verifyPassword(password, user.password_hash)) {
    throw new AuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }
  const token = createSession(user.id, 'web');
  return { user: toPublicUser(user), token };
}

export interface EvalProfileInput {
  diet?: Diet | string;
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
  name?: string;
  lat?: number;
  lng?: number;
}

/**
 * Contract required by automated evaluators:
 * POST /api/eval/token -> creates a fresh isolated user with the requested profile and returns { token, user }.
 */
export function createEvalUserAndToken(profile: EvalProfileInput): { token: string; user: PublicUser } {
  const db = getDb();
  const city = normalizeCity(profile.city ?? 'Bengaluru');
  const center = getCityCenter(city);
  const id = `U_eval_${crypto.randomUUID().slice(0, 12)}`;
  const email = `${id.toLowerCase()}@eval.twiggy.local`;
  const now = new Date().toISOString();
  const diet = normalizeDiet(profile.diet ?? 'nonveg');
  const allergens = normalizeAllergens(profile.allergens ?? []);
  const budget = Number.isFinite(profile.budget) && Number(profile.budget) > 0 ? Number(profile.budget) : 500;
  const address = profile.address?.trim() || center.defaultAddress;
  const lat = Number.isFinite(profile.lat) ? Number(profile.lat) : center.lat;
  const lng = Number.isFinite(profile.lng) ? Number(profile.lng) : center.lng;
  const name = profile.name?.trim() || `Eval User (${diet})`;

  db.prepare(`
    INSERT INTO users (
      id, email, name, password_hash, diet, allergens_json,
      city, address, lat, lng, budget, is_eval, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    id,
    email,
    name,
    hashPassword(crypto.randomBytes(16).toString('hex')),
    diet,
    JSON.stringify(allergens),
    city,
    address,
    lat,
    lng,
    budget,
    now,
    now
  );

  const user = getUserById(id)!;
  const token = createSession(id, 'eval', 7);
  return { token, user: toPublicUser(user) };
}

export interface ProfilePatch {
  name?: string;
  diet?: Diet | string;
  allergens?: string[];
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  budget?: number;
}

export function updateUserProfile(userId: string, patch: ProfilePatch): PublicUser {
  const db = getDb();
  const current = getUserById(userId);
  if (!current) throw new AuthError('User not found', 404, 'USER_NOT_FOUND');

  const city = patch.city ? normalizeCity(patch.city) : current.city;
  const cityChanged = city !== current.city;
  const center = getCityCenter(city);
  const name = patch.name?.trim() || current.name;
  const diet = patch.diet ? normalizeDiet(patch.diet) : current.diet;
  const allergens = patch.allergens ? normalizeAllergens(patch.allergens) : current.allergens;
  const address = patch.address?.trim() || (cityChanged ? center.defaultAddress : current.address);
  const lat = Number.isFinite(patch.lat) ? Number(patch.lat) : cityChanged ? center.lat : current.lat;
  const lng = Number.isFinite(patch.lng) ? Number(patch.lng) : cityChanged ? center.lng : current.lng;
  const budget = Number.isFinite(patch.budget) && Number(patch.budget) > 0 ? Number(patch.budget) : current.budget;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE users
    SET name = ?, diet = ?, allergens_json = ?, city = ?, address = ?, lat = ?, lng = ?, budget = ?, updated_at = ?
    WHERE id = ?
  `).run(name, diet, JSON.stringify(allergens), city, address, lat, lng, budget, now, userId);

  return toPublicUser(getUserById(userId)!);
}

export function ensureDemoUser(): void {
  const db = getDb();
  const email = 'demo@twiggy.in';
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) return;
  signupUser({
    email,
    password: 'twiggy-demo-password',
    name: 'Aarav Sharma',
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    address: '100 Feet Road, Indiranagar, Bengaluru 560038',
    budget: 500,
  });
}

export function extractBearerToken(authHeader?: string | string[]): string | null {
  if (!authHeader) return null;
  const val = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  const match = val.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}
