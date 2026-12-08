import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { HttpError, type ClubState, type Member } from '../api';
import { fmtDate, fmtNum, toUnit } from '../util';
import { Blob as BlobFace, svgDataUrl } from './Avatar';
import { Sheet, Spinner, toast } from './ui';

type Call = <T = Record<string, unknown>>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) => Promise<T>;

interface Report {
  today: string;
  weeks: { start: string; end: string }[];
  rows: {
    memberId: string;
    cells: (number | null)[];
    totalPct: number | null;
    logs: number;
    // Only for members who share their weights.
    cellsKg?: (number | null)[];
    totalKg?: number | null;
    currentKg?: number | null;
  }[];
}

const INK = '#2B2D42';
const MUTED = '#6B6E85';
const FONT = "'Nunito Variable', ui-rounded, 'Segoe UI', Roboto, sans-serif";

const pct = (v: number) => `${v > 0.004 ? '−' : v < -0.004 ? '+' : ''}${Math.abs(v).toFixed(1)}%`;

/** A loss in kg as "−1.2 kg" (or lb), a gain as "+0.4 kg". */
const lossLabel = (kg: number, unit: 'kg' | 'lb') => {
  const v = toUnit(kg, unit);
  return `${v > 0.04 ? '−' : v < -0.04 ? '+' : ''}${fmtNum(Math.abs(v))} ${unit}`;
};

/** The member's avatar as an image the canvas can draw. */
function avatarImage(m: Member): Promise<HTMLImageElement | null> {
  let src: string;
  if (m.avatarSvg) {
    src = svgDataUrl(m.avatarSvg);
  } else {
    const host = document.createElement('div');
    render(<BlobFace seed={m.avatarSeed} />, host);
    const svg = host.querySelector('svg');
    if (!svg) return Promise.resolve(null);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    src = svgDataUrl(svg.outerHTML);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function cellColor(v: number | null): string {
  if (v === null) return '#F1EEE8';
  if (v >= 1.5) return '#5FD3A8';
  if (v >= 0.5) return '#9EE6CF';
  if (v > 0.05) return '#CFF3E5';
  if (v >= -0.05) return '#FFF3CD';
  if (v > -0.5) return '#FFD6CC';
  return '#FFB4A2';
}

async function drawReport(state: ClubState, report: Report): Promise<Blob> {
  await Promise.all(['900 52px', '800 28px', '700 24px'].map((f) => document.fonts.load(`${f} 'Nunito Variable'`).catch(() => null)));
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const rows = report.rows
    .filter((r) => byId.has(r.memberId))
    .sort((a, b) => (b.totalPct ?? -999) - (a.totalPct ?? -999) || b.logs - a.logs);
  const images = new Map(await Promise.all(rows.map(async (r) => [r.memberId, await avatarImage(byId.get(r.memberId)!)] as const)));

  const weeks = report.weeks;
  const pad = 48;
  const rankW = 64;
  const nameW = 300;
  const cellW = 118;
  const totalW = 170;
  const W = Math.max(1080, pad * 2 + 32 + rankW + nameW + weeks.length * cellW + totalW);
  const headerH = 200;
  const colHeadH = 64;
  const unit = state.me.unit;
  const anyShared = rows.some((r) => r.cellsKg);
  const rowH = anyShared ? 100 : 88;
  const footH = 120;
  const H = headerH + colHeadH + rows.length * rowH + footH + 40;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';

  // Background and card
  ctx.fillStyle = '#FFF6EC';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#FFE66D';
  ctx.beginPath();
  ctx.arc(W - 60, 40, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFD6E0';
  ctx.beginPath();
  ctx.arc(W - 30, H + 20, 110, 0, Math.PI * 2);
  ctx.fill();

  const cardX = pad;
  const cardY = headerH - 24;
  const cardW = W - pad * 2;
  const cardH = colHeadH + rows.length * rowH + 40;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(cardX + 6, cardY + 6, cardW, cardH, 28);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 28);
  ctx.fill();
  ctx.stroke();

  // Header
  ctx.fillStyle = INK;
  ctx.font = `900 52px ${FONT}`;
  ctx.fillText(`${state.group.emoji} ${state.group.name}`, pad, 70);
  ctx.font = `700 26px ${FONT}`;
  ctx.fillStyle = MUTED;
  const range = weeks.length
    ? `${fmtDate(weeks[0].start)} – ${fmtDate(weeks[weeks.length - 1].end, { month: 'short', day: 'numeric', year: 'numeric' })}`
    : fmtDate(report.today);
  ctx.fillText(`Weekly weight loss · ${range}`, pad, 124);

  // Column headings
  const x0 = cardX + 16;
  const weeksX = x0 + rankW + nameW;
  const totalX = weeksX + weeks.length * cellW;
  const headY = cardY + 20 + colHeadH / 2;
  ctx.font = `800 22px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'left';
  ctx.fillText('Member', x0 + rankW, headY);
  ctx.textAlign = 'center';
  weeks.forEach((w, i) => {
    const label = i === weeks.length - 1 ? 'This week' : fmtDate(w.start);
    ctx.fillText(label, weeksX + i * cellW + cellW / 2, headY);
  });
  ctx.fillStyle = INK;
  ctx.fillText('Total', totalX + totalW / 2, headY);

  // Rows
  rows.forEach((r, i) => {
    const m = byId.get(r.memberId)!;
    const y = cardY + 20 + colHeadH + i * rowH;
    const mid = y + rowH / 2;
    if (m.id === state.me.id) {
      ctx.fillStyle = '#FFF8D6';
      ctx.beginPath();
      ctx.roundRect(x0 - 6, y + 4, cardW - 20, rowH - 8, 18);
      ctx.fill();
    } else if (i % 2 === 1) {
      ctx.fillStyle = '#FBF8F3';
      ctx.beginPath();
      ctx.roundRect(x0 - 6, y + 4, cardW - 20, rowH - 8, 18);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    const ranked = r.totalPct !== null;
    ctx.font = i < 3 && ranked ? `400 34px ${FONT}` : `900 26px ${FONT}`;
    ctx.fillText(ranked ? (['🥇', '🥈', '🥉'][i] ?? String(i + 1)) : '·', x0 + rankW / 2, mid);

    const img = images.get(r.memberId);
    const ax = x0 + rankW;
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ax + 28, mid, 28, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, ax, mid - 28, 56, 56);
      ctx.restore();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ax + 28, mid, 28, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `800 28px ${FONT}`;
    let name = m.username;
    while (ctx.measureText(name).width > nameW - 84 && name.length > 3) name = name.slice(0, -2);
    const nowKg = r.currentKg;
    ctx.fillText(name === m.username ? name : `${name}…`, ax + 70, typeof nowKg === 'number' ? mid - 13 : mid);
    if (typeof nowKg === 'number') {
      ctx.font = `800 20px ${FONT}`;
      ctx.fillStyle = '#1F7A57';
      ctx.fillText(`⚖️ ${fmtNum(toUnit(nowKg, unit))} ${unit} now`, ax + 70, mid + 18);
    }

    r.cells.forEach((v, j) => {
      const cx = weeksX + j * cellW + 8;
      ctx.fillStyle = cellColor(v);
      const kg = r.cellsKg?.[j];
      const tall = anyShared;
      ctx.beginPath();
      ctx.roundRect(cx, tall ? mid - 34 : mid - 26, cellW - 16, tall ? 68 : 52, 14);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = v === null ? '#B5B2AC' : INK;
      ctx.font = `800 22px ${FONT}`;
      const withKg = typeof kg === 'number' && v !== null;
      ctx.fillText(v === null ? '—' : pct(v), cx + (cellW - 16) / 2, withKg ? mid - 11 : mid + 1);
      if (withKg) {
        ctx.font = `700 18px ${FONT}`;
        ctx.fillStyle = '#3D5A4C';
        ctx.fillText(lossLabel(kg, unit), cx + (cellW - 16) / 2, mid + 15);
      }
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = r.totalPct === null ? '#B5B2AC' : r.totalPct > 0.004 ? '#1F9D6E' : r.totalPct < -0.004 ? '#E5566F' : INK;
    ctx.font = `900 32px ${FONT}`;
    const totalKg = r.totalKg;
    ctx.fillText(r.totalPct === null ? '—' : pct(r.totalPct), totalX + totalW / 2, typeof totalKg === 'number' ? mid - 13 : mid);
    if (typeof totalKg === 'number') {
      ctx.font = `800 21px ${FONT}`;
      ctx.fillText(lossLabel(totalKg, unit), totalX + totalW / 2, mid + 20);
    }
  });

  // Footer
  const fy = cardY + cardH + 44;
  ctx.textAlign = 'left';
  ctx.fillStyle = MUTED;
  ctx.font = `700 21px ${FONT}`;
  ctx.fillText(
    anyShared
      ? 'Boxes: weekly loss as % of starting weight (− lost, + gained). Kilos only for members who share them.'
      : 'Each box is the % of starting weight lost that week (− lost, + gained). The boxes add up to the total.',
    pad,
    fy,
  );
  ctx.fillStyle = INK;
  ctx.font = `900 24px ${FONT}`;
  ctx.fillText(`🐾 Chonk Club · ${location.host}`, pad, fy + 40);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'));
}

const WEEK_OPTIONS = [4, 6, 8, 12];

export function ShareBoard({ open, onClose, state, call }: { open: boolean; onClose: () => void; state: ClubState; call: Call }) {
  const [weeks, setWeeks] = useState(6);
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setImage(null);
    setError('');
    (async () => {
      try {
        const report = await call<Report>('GET', `/api/report?weeks=${weeks}&today=${state.today}`);
        const blob = await drawReport(state, report);
        if (alive) setImage({ blob, url: URL.createObjectURL(blob) });
      } catch (err) {
        if (alive) setError(err instanceof HttpError ? err.message : 'Could not draw the picture. Try again!');
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, weeks, state]);

  useEffect(() => () => image && URL.revokeObjectURL(image.url), [image]);

  const fileName = `${state.group.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'chonk-club'}-${state.today}.png`;
  const file = image ? new File([image.blob], fileName, { type: 'image/png' }) : null;
  const canShare = Boolean(file && navigator.canShare?.({ files: [file] }));

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: state.group.name, text: `${state.group.emoji} ${state.group.name}: this week's chonk report!` });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') toast('Sharing did not work here. Try saving the image instead.', 'error');
    }
  }

  function save() {
    if (!image) return;
    const a = document.createElement('a');
    a.href = image.url;
    a.download = fileName;
    a.click();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Share the leaderboard">
      <div class="stack">
        <div class="seg wide">
          {WEEK_OPTIONS.map((n) => (
            <button type="button" key={n} class={weeks === n ? 'on' : ''} onClick={() => setWeeks(n)}>
              {n} weeks
            </button>
          ))}
        </div>
        <div class="share-preview">
          {image ? <img src={image.url} alt="Weekly leaderboard" /> : error ? <p class="error-text">{error}</p> : <Spinner label="Drawing the scoreboard…" />}
        </div>
        <div class="two-btns">
          {canShare && (
            <button class="btn" disabled={!image} onClick={share}>
              📤 Share
            </button>
          )}
          <button class={canShare ? 'btn ghost' : 'btn'} disabled={!image} onClick={save}>
            ⬇️ Save image
          </button>
        </div>
        <p class="small muted-text center">Actual weights appear only for members who chose to share them.</p>
      </div>
    </Sheet>
  );
}
