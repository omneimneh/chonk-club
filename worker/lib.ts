import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface Env {
  ASSETS: Fetcher;
  AVATARS: DurableObjectNamespace<import('./avatar-studio').AvatarStudio>;
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  IP_SALT: string;
  KIMI_API_KEY?: string;
  KIMI_BASE_URL: string;
  KIMI_MODEL: string;
  KIMI_EFFORT: string;
  AI_LIMIT_IP_DAY: string;
  AI_LIMIT_IP_MONTH: string;
  AI_LIMIT_MEMBER_DAY: string;
  AI_LIMIT_GLOBAL_DAY: string;
  AI_LIMIT_GLOBAL_MONTH: string;
}

export function db(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** An error the client may see, with its HTTP status. */
export class ApiError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 502 | 503, message: string) {
    super(message);
  }
}

/** Throws a generic 500 for a database error, keeping the details in the log. */
export function check<T>(result: { data: T; error: { message: string; code?: string } | null }, what: string): T {
  if (result.error) {
    console.error(`db error (${what}):`, result.error.message, result.error.code);
    throw new ApiError(500, 'The database tripped over a donut. Try again in a sec.');
  }
  return result.data;
}

// --- Random tokens and codes ------------------------------------------------------

// No 0/O, 1/I/L: easy to read out loud and to type from a screenshot.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Uniformly random code from CODE_ALPHABET (rejection sampling, no modulo bias). */
export function randomCode(length: number): string {
  const out: string[] = [];
  const limit = 256 - (256 % CODE_ALPHABET.length);
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const b of bytes) {
      if (b < limit && out.length < length) out.push(CODE_ALPHABET[b % CODE_ALPHABET.length]);
    }
  }
  return out.join('');
}

/** Uppercases and strips anything that is not part of the alphabet (dashes, spaces). */
export function normalizeCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 16);
}

export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --- Input validation -------------------------------------------------------------

const USERNAME = /^[\p{L}\p{N}][\p{L}\p{N} _.'-]{0,18}[\p{L}\p{N}]$/u;

export function cleanUsername(input: unknown): string {
  const name = typeof input === 'string' ? input.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (!USERNAME.test(name)) {
    throw new ApiError(400, 'Names are 2–20 letters or numbers (spaces, dots, dashes are fine).');
  }
  return name;
}

export function cleanGroupName(input: unknown): string {
  const name = typeof input === 'string' ? input.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 40 || /[<>]/.test(name)) {
    throw new ApiError(400, 'Club names are 2–40 characters.');
  }
  return name;
}

const EMOJI = /^(\p{Extended_Pictographic}|\p{Emoji_Presentation})(‍?(\p{Extended_Pictographic}|\p{Emoji_Modifier}|️))*$/u;

export function cleanEmoji(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const e = input.trim();
  return e.length > 0 && e.length <= 16 && EMOJI.test(e) ? e : fallback;
}

export function cleanText(input: unknown, max: number): string {
  const text = typeof input === 'string' ? input.normalize('NFC').replace(/\r\n/g, '\n').trim() : '';
  if (text.length > max) throw new ApiError(400, `Keep it under ${max} characters, Shakespeare.`);
  return text.replace(/\n{3,}/g, '\n\n');
}

/** A weight in kg from a value in the given unit, or null when absent. */
export function cleanWeight(input: unknown, unit: 'kg' | 'lb', what = 'Weight'): number | null {
  if (input === null || input === undefined || input === '') return null;
  const n = typeof input === 'number' ? input : Number(input);
  if (!Number.isFinite(n)) throw new ApiError(400, `${what} should be a number.`);
  const kg = unit === 'lb' ? n / 2.2046226218 : n;
  if (kg < 20 || kg > 400) throw new ApiError(400, `${what} looks off. Are you a hamster or a hippo?`);
  return Math.round(kg * 100) / 100;
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The client's local date if plausible (within a day of UTC), else today's UTC date. */
export function clientToday(input: unknown): string {
  const utc = new Date();
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const diff = Math.abs(Date.parse(`${input}T12:00:00Z`) - utc.getTime());
    if (diff < 36 * 3600 * 1000) return input;
  }
  return isoDate(utc);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

// --- Secret emoji combo ------------------------------------------------------------

/** The emojis a secret combo is picked from (the client shows the same grid). */
export const SECRET_EMOJIS = ['🍕', '🐸', '🚀', '🌮', '🦄', '🍩', '🐙', '🌈', '🎸', '🥑', '🐼', '⚡'];

/** Three emojis from SECRET_EMOJIS as one string, null when absent; throws when malformed. */
export function cleanSecret(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  if (!Array.isArray(input) || input.length !== 3 || !input.every((e) => typeof e === 'string' && SECRET_EMOJIS.includes(e))) {
    throw new ApiError(400, 'Pick three emojis for your secret combo.');
  }
  return input.join('');
}

export const secretHash = (memberId: string, combo: string) => sha256(`secret:${memberId}:${combo}`);

// --- Rate limits ------------------------------------------------------------------

export async function clientIpHash(req: Request, env: Env): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  return (await sha256(`${env.IP_SALT}:${ip}`)).slice(0, 24);
}

/** Takes one unit from each bucket; false (and nothing taken) if any is spent. */
export async function takeQuota(env: Env, limits: [bucket: string, limit: number][]): Promise<boolean> {
  const { data, error } = await db(env).rpc('take_quota', {
    p_buckets: limits.map(([b]) => b),
    p_limits: limits.map(([, l]) => l),
  });
  if (error) {
    console.error('take_quota failed:', error.message);
    throw new ApiError(503, 'Our bouncer is on a snack break. Try again shortly.');
  }
  return data === true;
}

export function dayKey(d = new Date()): string {
  return isoDate(d);
}

export function monthKey(d = new Date()): string {
  return isoDate(d).slice(0, 7);
}

export function hourKey(d = new Date()): string {
  return d.toISOString().slice(0, 13);
}
