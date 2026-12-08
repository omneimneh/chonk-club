import { useMemo, useState } from 'preact/hooks';
import type { ClubState, Member } from '../api';
import { Avatar } from '../components/Avatar';
import { ShareBoard } from '../components/ShareBoard';
import { addDays, fmtDelta, fmtPct, fmtWeight, sharedWeights } from '../util';

type Metric = 'lost' | 'streak' | 'week' | 'goal';

const METRICS: { id: Metric; label: string }[] = [
  { id: 'lost', label: '% lost' },
  { id: 'week', label: 'This week' },
  { id: 'streak', label: 'Streak' },
  { id: 'goal', label: 'Goal' },
];

function valueOf(m: Member, metric: Metric): number | null {
  switch (metric) {
    case 'lost':
      return m.stats.lostPct;
    case 'week':
      return m.stats.weekChangePct === null ? null : -m.stats.weekChangePct;
    case 'streak':
      return m.stats.logs ? m.stats.streak : null;
    case 'goal':
      return m.stats.goalProgress;
  }
}

/** The same result in kilos (or pounds), for members who share their weights. */
function displayKg(m: Member, metric: Metric, unit: 'kg' | 'lb'): string | null {
  if (!m.sharesWeights) return null;
  if (metric === 'lost' && typeof m.stats.lostKg === 'number') return fmtDelta(-m.stats.lostKg, unit);
  if (metric === 'week' && typeof m.stats.weekChangeKg === 'number') return fmtDelta(m.stats.weekChangeKg, unit);
  if (metric === 'goal' && typeof m.stats.goalKg === 'number') return `to ${fmtWeight(m.stats.goalKg, unit)}`;
  return null;
}

function display(m: Member, metric: Metric): string {
  const v = valueOf(m, metric);
  if (v === null) return metric === 'goal' ? 'no goal' : '—';
  switch (metric) {
    case 'lost':
      return v >= 0 ? `−${fmtPct(v)}` : `+${fmtPct(-v)}`;
    case 'week':
      return fmtPct(-v, true);
    case 'streak':
      return `${v} ${v >= 3 ? '🔥' : 'd'}`;
    case 'goal':
      return `${Math.round(v * 100)}%`;
  }
}

/** Funny titles, earned from the stats. */
function titles(state: ClubState): Map<string, string[]> {
  const out = new Map<string, string[]>(state.members.map((m) => [m.id, []]));
  const add = (id: string | undefined, t: string) => id && out.get(id)?.push(t);
  const withLogs = state.members.filter((m) => m.stats.logs > 0);
  const best = (f: (m: Member) => number | null) =>
    withLogs.filter((m) => f(m) !== null).sort((a, b) => (f(b) ?? 0) - (f(a) ?? 0))[0];

  const top = best((m) => m.stats.lostPct);
  if (top && (top.stats.lostPct ?? 0) > 0) add(top.id, '👑 Supreme Shrinker');
  const streaker = best((m) => m.stats.streak);
  if (streaker && streaker.stats.streak >= 3) add(streaker.id, '🔥 Scale Whisperer');
  const wrecker = best((m) => (m.stats.weekChangePct === null ? null : -m.stats.weekChangePct));
  if (wrecker && (wrecker.stats.weekChangePct ?? 0) < 0) add(wrecker.id, '💥 Weekly Wrecking Ball');
  const snacker = best((m) => m.stats.weekChangePct);
  if (snacker && (snacker.stats.weekChangePct ?? 0) > 0.3) add(snacker.id, '🍕 Snack Ambassador');

  const weekAgo = addDays(state.today, -7);
  const threeDays = Date.now() - 3 * 86400000;
  for (const m of state.members) {
    if (m.goalReached) add(m.id, '🎯 Goal Crusher');
    if (Date.parse(m.joinedAt) > threeDays) add(m.id, '🐣 Fresh Recruit');
    else if (!m.stats.lastLoggedOn || m.stats.lastLoggedOn < weekAgo) add(m.id, '👻 Ghost Mode');
  }
  return out;
}

type Call = <T = Record<string, unknown>>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) => Promise<T>;

export function Board({ state, call }: { state: ClubState; call: Call }) {
  const [metric, setMetric] = useState<Metric>('lost');
  const [sharing, setSharing] = useState(false);
  const earned = useMemo(() => titles(state), [state]);

  const ranked = useMemo(() => {
    const has = state.members.filter((m) => valueOf(m, metric) !== null);
    const without = state.members.filter((m) => valueOf(m, metric) === null);
    has.sort((a, b) => (valueOf(b, metric) ?? 0) - (valueOf(a, metric) ?? 0));
    return { has, without };
  }, [state, metric]);

  const podium = ranked.has.slice(0, 3);
  const rest = ranked.has.slice(3);

  return (
    <div class="stack-lg">
      <div class="seg wide" role="tablist">
        {METRICS.map((m) => (
          <button key={m.id} role="tab" aria-selected={metric === m.id} class={metric === m.id ? 'on' : ''} onClick={() => setMetric(m.id)}>
            {m.label}
          </button>
        ))}
      </div>

      {podium.length > 0 ? (
        <section class="podium">
          {[podium[1], podium[0], podium[2]].map((m, i) =>
            m ? (
              <div key={m.id} class={`podium-spot place-${[2, 1, 3][i]}`}>
                <span class="crown">{['🥈', '👑', '🥉'][i]}</span>
                <Avatar member={m} size={[58, 76, 52][i]} />
                <strong class="podium-name">{m.username}</strong>
                <span class="podium-value">{display(m, metric)}</span>
                {displayKg(m, metric, state.me.unit) && <span class="podium-kg">{displayKg(m, metric, state.me.unit)}</span>}
                <div class="podium-block">{[2, 1, 3][i]}</div>
              </div>
            ) : (
              <div key={i} class="podium-spot empty" />
            ),
          )}
        </section>
      ) : (
        <p class="center muted-text">Nobody’s on the board yet. Weigh in to claim the throne! 👑</p>
      )}

      <section class="card leaderboard">
        {[...podium, ...rest].map((m, i) => (
          <div key={m.id} class={`lb-row ${m.id === state.me.id ? 'me' : ''}`}>
            <span class="lb-rank">{i + 1}</span>
            <Avatar member={m} size={40} />
            <div class="grow">
              <strong>
                {m.username}
                {m.id === state.me.id && <span class="muted-text"> (you)</span>}
              </strong>
              {sharedWeights(m, state.me.unit) && <small class="weights-line">⚖️ {sharedWeights(m, state.me.unit)}</small>}
              <div class="titles">
                {(earned.get(m.id) ?? []).map((t) => (
                  <span key={t} class="title-chip">
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <span class="lb-value">
              {display(m, metric)}
              {displayKg(m, metric, state.me.unit) && <small class="lb-kg">{displayKg(m, metric, state.me.unit)}</small>}
            </span>
          </div>
        ))}
        {ranked.without.map((m) => (
          <div key={m.id} class={`lb-row dim ${m.id === state.me.id ? 'me' : ''}`}>
            <span class="lb-rank">·</span>
            <Avatar member={m} size={40} />
            <div class="grow">
              <strong>{m.username}</strong>
              <div class="titles">
                {(earned.get(m.id) ?? []).map((t) => (
                  <span key={t} class="title-chip">
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <span class="lb-value small">{metric === 'goal' ? 'no goal set' : m.stats.logs ? '—' : 'no weigh-ins'}</span>
          </div>
        ))}
      </section>

      <button class="btn big" onClick={() => setSharing(true)}>
        📸 Share weekly scoreboard
      </button>
      <ShareBoard open={sharing} onClose={() => setSharing(false)} state={state} call={call} />

      <p class="center small muted-text">
        Ranked by percentage so everyone competes fairly. Actual weights stay private unless a member chooses to share them. 🤫
      </p>
    </div>
  );
}
