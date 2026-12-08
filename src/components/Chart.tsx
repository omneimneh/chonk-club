import type { Unit } from '../api';
import { fmtDate, fmtNum, toUnit } from '../util';

interface Props {
  points: { date: string; kg: number }[];
  unit: Unit;
  goalKg: number | null;
}

const W = 340;
const H = 170;
const PAD = { top: 18, right: 16, bottom: 26, left: 38 };

/** The member's weight over time, with the goal as a dashed line. */
export function WeightChart({ points, unit, goalKg }: Props) {
  if (points.length === 0) return null;

  const values = points.map((p) => toUnit(p.kg, unit));
  const goal = goalKg === null ? null : toUnit(goalKg, unit);
  let min = Math.min(...values);
  let max = Math.max(...values);
  // Show the goal when it is not absurdly far below the data.
  const showGoal = goal !== null && goal >= min - (max - min + 4) * 1.5 && goal <= max + 10;
  if (showGoal && goal !== null) {
    min = Math.min(min, goal);
    max = Math.max(max, goal);
  }
  const span = Math.max(max - min, 2);
  min -= span * 0.12;
  max += span * 0.12;

  const t = (d: string) => Date.parse(`${d}T12:00:00Z`);
  const t0 = t(points[0].date);
  const t1 = Math.max(t(points[points.length - 1].date), t0 + 86400000);
  const x = (d: string) => PAD.left + ((t(d) - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * (H - PAD.top - PAD.bottom);

  const coords = points.map((p, i) => [points.length === 1 ? W / 2 : x(p.date), y(values[i])] as const);
  const line = coords.map(([cx, cy], i) => `${i ? 'L' : 'M'}${cx.toFixed(1)},${cy.toFixed(1)}`).join(' ');
  const area = `${line} L${coords[coords.length - 1][0].toFixed(1)},${H - PAD.bottom} L${coords[0][0].toFixed(1)},${H - PAD.bottom} Z`;
  const ticks = [0, 0.5, 1].map((f) => min + (max - min) * (0.15 + f * 0.7));
  const last = coords[coords.length - 1];

  return (
    <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Your weight over time">
      <defs>
        <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#FF8FA3" stop-opacity="0.45" />
          <stop offset="1" stop-color="#FF8FA3" stop-opacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="#2B2D4222" stroke-dasharray="3 5" />
          <text x={PAD.left - 6} y={y(v) + 4} text-anchor="end" class="chart-label">
            {fmtNum(v, 0)}
          </text>
        </g>
      ))}
      {showGoal && goal !== null && (
        <g>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(goal)} y2={y(goal)} stroke="#2FA37A" stroke-width="2" stroke-dasharray="6 5" />
          <text x={W - PAD.right} y={y(goal) - 6} text-anchor="end" class="chart-label goal">
            🎯 goal
          </text>
        </g>
      )}
      {points.length > 1 && <path d={area} fill="url(#chartFill)" />}
      {points.length > 1 && <path d={line} fill="none" stroke="#2B2D42" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />}
      {points.length <= 45 &&
        coords.slice(0, -1).map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r="3.5" fill="#fff" stroke="#2B2D42" stroke-width="2" />)}
      <circle cx={last[0]} cy={last[1]} r="7" fill="#FF8FA3" stroke="#2B2D42" stroke-width="3" />
      <text x={PAD.left} y={H - 6} class="chart-label">
        {fmtDate(points[0].date)}
      </text>
      {points.length > 1 && (
        <text x={W - PAD.right} y={H - 6} text-anchor="end" class="chart-label">
          {fmtDate(points[points.length - 1].date)}
        </text>
      )}
    </svg>
  );
}
