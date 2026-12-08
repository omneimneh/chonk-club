import { useMemo, useState } from 'preact/hooks';
import type { ClubState } from '../api';
import { Avatar } from '../components/Avatar';
import { WeightChart } from '../components/Chart';
import { Mascot } from '../components/Mascot';
import { addDays, dailyLine, fmtDate, fmtDelta, fmtPct, fmtWeight, greeting } from '../util';

interface Props {
  state: ClubState;
  onWeighIn: () => void;
  onDeleteWeighIn: (id: string) => void;
  goTo: (tab: 'feed' | 'board' | 'club') => void;
}

function lostLabel(lostKg: number | null | undefined, unit: 'kg' | 'lb'): string {
  if (lostKg === null || lostKg === undefined) return '—';
  if (lostKg <= -0.05) return fmtDelta(-lostKg, unit);
  return fmtWeight(Math.max(0, lostKg), unit);
}

export function Home({ state, onWeighIn, onDeleteWeighIn, goTo }: Props) {
  const me = state.members.find((m) => m.id === state.me.id)!;
  const unit = state.me.unit;
  const s = me.stats;
  const [range, setRange] = useState<30 | 90 | 0>(90);
  const [showAll, setShowAll] = useState(false);

  const ranked = useMemo(
    () => state.members.filter((m) => m.stats.lostPct !== null).sort((a, b) => (b.stats.lostPct ?? 0) - (a.stats.lostPct ?? 0)),
    [state],
  );
  const rank = ranked.findIndex((m) => m.id === me.id) + 1;
  const loggedToday = s.lastLoggedOn === state.today;
  const points = state.myWeighIns.filter((w) => !range || w.date >= addDays(state.today, -range));
  const history = [...state.myWeighIns].reverse();

  const clubWeek = useMemo(() => {
    const changes = state.members.map((m) => m.stats.weekChangePct).filter((v): v is number => v !== null);
    if (!changes.length) return null;
    return changes.reduce((a, b) => a + b, 0) / changes.length;
  }, [state]);

  return (
    <div class="stack-lg">
      <section class="hello">
        <Avatar member={me} size={64} />
        <div>
          <p class="muted-text">{greeting()},</p>
          <h1 class="hello-name">{me.username}</h1>
          <p class="small">{dailyLine(state.today)}</p>
        </div>
      </section>

      {s.logs === 0 ? (
        <section class="card cta-card">
          <Mascot size={120} mood="worried" />
          <h2>Step on the scale, champ</h2>
          <p class="muted-text">Your first weigh-in sets your starting line. Nobody sees your actual weight unless you allow it.</p>
          <button class="btn big pink" onClick={onWeighIn}>
            ⚖️ Log my first weigh-in
          </button>
        </section>
      ) : (
        <>
          {!loggedToday && (
            <button class="nudge" onClick={onWeighIn}>
              <span class="wiggle">⚖️</span>
              <span>
                <strong>No weigh-in today yet.</strong> The scale misses you.
              </span>
              <span aria-hidden="true">→</span>
            </button>
          )}

          <section class="stat-grid">
            <div class="stat card mint">
              <span class="stat-label">Lost so far</span>
              <strong class="stat-value">{lostLabel(s.lostKg, unit)}</strong>
              <span class="stat-sub">{(s.lostPct ?? 0) < 0 ? 'up since start, you got this' : `${fmtPct(s.lostPct)} of start`}</span>
            </div>
            <div class="stat card butter">
              <span class="stat-label">Right now</span>
              <strong class="stat-value">{fmtWeight(s.currentKg, unit)}</strong>
              <span class="stat-sub">{s.lastLoggedOn ? `on ${fmtDate(s.lastLoggedOn)}` : ''}</span>
            </div>
            <div class="stat card pinkish">
              <span class="stat-label">Streak</span>
              <strong class="stat-value">
                {s.streak} {s.streak >= 3 ? '🔥' : s.streak > 0 ? '✨' : '🧊'}
              </strong>
              <span class="stat-sub">{s.streak === 1 ? 'day' : 'days'} in a row</span>
            </div>
            <button class="stat card sky" onClick={() => goTo('board')}>
              <span class="stat-label">Club rank</span>
              <strong class="stat-value">{rank ? `#${rank}` : '—'}</strong>
              <span class="stat-sub">of {state.members.length} chonkers</span>
            </button>
          </section>

          <section class="card stack">
            <div class="row between">
              <h3>Goal</h3>
              {s.goalKg !== null && s.goalKg !== undefined ? (
                <span class="pill">🎯 {fmtWeight(s.goalKg, unit)}</span>
              ) : (
                <button class="link-btn" onClick={() => goTo('club')}>
                  Set a goal →
                </button>
              )}
            </div>
            {s.goalProgress !== null ? (
              <>
                <div class="progress" aria-label={`Goal progress ${Math.round(s.goalProgress * 100)}%`}>
                  <div class="progress-fill" style={{ width: `${Math.max(4, s.goalProgress * 100)}%` }} />
                  <span class="progress-runner" style={{ left: `${Math.min(94, Math.max(0, s.goalProgress * 100))}%` }}>
                    {s.goalProgress >= 1 ? '🏆' : '🏃'}
                  </span>
                </div>
                <p class="small muted-text">
                  {s.goalProgress >= 1
                    ? 'Goal smashed. Legend status unlocked. 👑'
                    : `${Math.round(s.goalProgress * 100)}% of the way. ${fmtWeight((s.currentKg ?? 0) - (s.goalKg ?? 0), unit)} to go!`}
                </p>
              </>
            ) : (
              <p class="small muted-text">Set a goal weight in Club → Profile to get a progress bar (and a tiny runner). 🏃</p>
            )}
          </section>

          <section class="card stack">
            <div class="row between">
              <h3>Your journey</h3>
              <div class="seg">
                {([30, 90, 0] as const).map((r) => (
                  <button key={r} class={range === r ? 'on' : ''} onClick={() => setRange(r)}>
                    {r ? `${r}d` : 'All'}
                  </button>
                ))}
              </div>
            </div>
            {points.length ? (
              <WeightChart points={points} unit={unit} goalKg={s.goalKg ?? null} />
            ) : (
              <p class="muted-text small">No weigh-ins in this range.</p>
            )}
            {s.weekChangeKg !== null && s.weekChangeKg !== undefined && (
              <p class="small">
                This week: <strong>{fmtDelta(s.weekChangeKg, unit)}</strong>{' '}
                {s.weekChangeKg < 0 ? '📉 nice!' : s.weekChangeKg > 0 ? '📈 it happens!' : '😐 steady'}
              </p>
            )}
          </section>

          <section class="card stack">
            <h3>Weigh-in history</h3>
            <ul class="history">
              {(showAll ? history : history.slice(0, 6)).map((w, i) => {
                const prev = history[i + 1];
                return (
                  <li key={w.id}>
                    <span class="grow">{fmtDate(w.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                    {prev && <span class={`delta ${w.kg < prev.kg ? 'down' : w.kg > prev.kg ? 'up' : ''}`}>{fmtDelta(w.kg - prev.kg, unit)}</span>}
                    <strong>{fmtWeight(w.kg, unit)}</strong>
                    <button class="icon-btn small" aria-label="Delete weigh-in" onClick={() => onDeleteWeighIn(w.id)}>
                      🗑️
                    </button>
                  </li>
                );
              })}
            </ul>
            {history.length > 6 && (
              <button class="link-btn" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show less' : `Show all ${history.length}`}
              </button>
            )}
          </section>
        </>
      )}

      {clubWeek !== null && (
        <button class="card club-pulse" onClick={() => goTo('feed')}>
          <span class="big-emoji">{state.group.emoji}</span>
          <span>
            <strong>Club pulse:</strong> on average the club moved <strong>{fmtPct(clubWeek, true)}</strong> this week.{' '}
            {clubWeek < 0 ? 'Shrinkage in progress. 🔥' : 'Time to rally the troops! 📣'}
          </span>
        </button>
      )}
    </div>
  );
}
