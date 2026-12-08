import { addDays } from './lib';

export interface MemberRow {
  id: string;
  group_id: string;
  username: string;
  is_admin: boolean;
  avatar_seed: string;
  avatar_svg: string | null;
  unit: 'kg' | 'lb';
  start_kg: number | string | null;
  goal_kg: number | string | null;
  share_weights: boolean;
  milestone_pct: number | string;
  goal_reached_at: string | null;
  created_at: string;
  last_seen_at: string;
  secret_hash: string | null;
}

export interface WeighInRow {
  id: string;
  member_id: string;
  logged_on: string;
  weight_kg: number | string;
}

export interface MemberStats {
  startKg: number | null;
  currentKg: number | null;
  goalKg: number | null;
  lostKg: number | null;
  lostPct: number | null;
  goalProgress: number | null;
  weekChangeKg: number | null;
  weekChangePct: number | null;
  streak: number;
  logs: number;
  lastLoggedOn: string | null;
}

const num = (v: number | string | null | undefined): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v);

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/** Stats for one member from their weigh-ins (any order). */
export function memberStats(member: MemberRow, weighIns: WeighInRow[], today: string): MemberStats {
  const logs = weighIns
    .map((w) => ({ date: w.logged_on, kg: Number(w.weight_kg) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const goalKg = num(member.goal_kg);
  const first = logs[0];
  const last = logs[logs.length - 1];
  const startKg = num(member.start_kg) ?? first?.kg ?? null;
  const currentKg = last?.kg ?? null;

  let lostKg: number | null = null;
  let lostPct: number | null = null;
  let goalProgress: number | null = null;
  if (startKg !== null && currentKg !== null) {
    lostKg = round(startKg - currentKg);
    lostPct = round(((startKg - currentKg) / startKg) * 100);
    if (goalKg !== null && startKg > goalKg) {
      goalProgress = Math.max(0, Math.min(1, (startKg - currentKg) / (startKg - goalKg)));
    }
  }

  // Change over the last week: the latest weight against the latest one at least 7 days older.
  let weekChangeKg: number | null = null;
  let weekChangePct: number | null = null;
  if (last) {
    const cutoff = addDays(last.date, -7);
    const before = [...logs].reverse().find((l) => l.date <= cutoff) ?? (logs.length > 1 ? first : undefined);
    if (before && before !== last && last.date >= addDays(today, -7)) {
      weekChangeKg = round(last.kg - before.kg);
      weekChangePct = round(((last.kg - before.kg) / before.kg) * 100);
    }
  }

  // Daily streak: consecutive days with a weigh-in, ending today or yesterday.
  const days = new Set(logs.map((l) => l.date));
  let streak = 0;
  let cursor = days.has(today) ? today : addDays(today, -1);
  while (days.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return {
    startKg,
    currentKg,
    goalKg,
    lostKg,
    lostPct,
    goalProgress,
    weekChangeKg,
    weekChangePct,
    streak,
    logs: logs.length,
    lastLoggedOn: last?.date ?? null,
  };
}

/** What other members may see: no absolute weights unless the member shares them. */
export function publicStats(stats: MemberStats, shares: boolean): Partial<MemberStats> {
  if (shares) return stats;
  const { startKg: _s, currentKg: _c, goalKg: _g, lostKg: _l, weekChangeKg: _w, ...rest } = stats;
  return rest;
}

export const MILESTONES = [1, 2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50];
