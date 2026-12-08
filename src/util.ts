import type { Unit } from './api';

export const KG_PER_LB = 0.45359237;

export function toUnit(kg: number, unit: Unit): number {
  return unit === 'lb' ? kg / KG_PER_LB : kg;
}

export function fmtNum(n: number, digits = 1): string {
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtWeight(kg: number | null | undefined, unit: Unit, digits = 1): string {
  if (kg === null || kg === undefined) return '—';
  return `${fmtNum(toUnit(kg, unit), digits)} ${unit}`;
}

/** A signed change, e.g. "−0.8 kg" or "+1.2 kg". */
export function fmtDelta(kg: number, unit: Unit): string {
  const v = toUnit(kg, unit);
  const sign = v > 0.04 ? '+' : v < -0.04 ? '−' : '±';
  return `${sign}${fmtNum(Math.abs(v))} ${unit}`;
}

export function fmtPct(pct: number | null | undefined, signed = false): string {
  if (pct === null || pct === undefined) return '—';
  const sign = signed ? (pct > 0.004 ? '+' : pct < -0.004 ? '−' : '') : '';
  return `${sign}${fmtNum(signed ? Math.abs(pct) : pct, 1)}%`;
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function fmtDate(date: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, opts);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Small deterministic PRNG so a seed always draws the same avatar. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(list: readonly T[], r: () => number): T {
  return list[Math.floor(r() * list.length) % list.length];
}

export const formatCodeInput = (raw: string) => {
  const clean = raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
};

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Up late, night owl';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Cozy night';
}

const DAILY = [
  'Hydrate or diedrate. 💧',
  'Stairs are just free gym equipment. 🪜',
  'Today’s forecast: 100% chance of you crushing it. ☀️',
  'Vegetables: nature’s candy (they did not consent to this slogan). 🥦',
  'Every step counts. Literally. Count them. 👟',
  'Sleep is a weight-loss supplement nobody sells you. 😴',
  'A walk a day keeps the chonk away. 🚶',
  'You vs. the snack drawer: round 1, FIGHT. 🥊',
  'Progress, not perfection. Also, maybe less cheese. 🧀',
  'Be the reason the scale needs therapy. 🛋️',
];

export function dailyLine(today: string): string {
  const n = [...today].reduce((a, c) => a + c.charCodeAt(0), 0);
  return DAILY[n % DAILY.length];
}

/** "85.0 kg now · −3.2 kg" for a member who shares their weights, else null. */
export function sharedWeights(
  m: { sharesWeights: boolean; stats: { currentKg?: number | null; lostKg?: number | null } },
  unit: Unit,
): string | null {
  const now = m.stats.currentKg;
  if (!m.sharesWeights || now === null || now === undefined) return null;
  const lost = m.stats.lostKg;
  const change = lost === null || lost === undefined || Math.abs(lost) < 0.05 ? '' : ` · ${fmtDelta(-lost, unit)}`;
  return `${fmtWeight(now, unit)} now${change}`;
}
