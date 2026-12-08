import { useMemo } from 'preact/hooks';
import { pick, rng } from '../util';

const INK = '#2B2D42';
const BACKGROUNDS = ['#FFE5EC', '#E3F2FD', '#E8F5E9', '#FFF3CD', '#EDE7F6', '#E0F7FA', '#FFF0E0', '#F1F8E9'];
const BODIES = ['#FFB4A2', '#9EE6CF', '#CDB4DB', '#FFE66D', '#A0C4FF', '#FFD6A5', '#CAFFBF', '#BDB2FF', '#FFC6FF', '#9BF6FF', '#FFB86B', '#F7A1C4'];

/** The default look: a chubby blob drawn from the member's seed. */
export function Blob({ seed }: { seed: string }) {
  const parts = useMemo(() => {
    const r = rng(seed);
    const bg = pick(BACKGROUNDS, r);
    let body = pick(BODIES, r);
    if (body === bg) body = BODIES[0];
    const w = 28 + Math.round(r() * 8);
    const top = 30 + Math.round(r() * 8);
    return {
      bg,
      body,
      w,
      top,
      eyes: Math.floor(r() * 5),
      mouth: Math.floor(r() * 5),
      extra: Math.floor(r() * 8),
      belly: r() > 0.5,
    };
  }, [seed]);

  const { bg, body, w, top, eyes, mouth, extra, belly } = parts;
  const bodyPath = `M${50 - w - 6},104 C${50 - w - 8},${top + 32} ${50 - w + 4},${top} 50,${top} C${50 + w - 4},${top} ${50 + w + 8},${top + 32} ${50 + w + 6},104 Z`;
  const ey = top + 22;
  const ex = Math.round(w * 0.42);
  const my = ey + 11;

  const eye = (x: number, style: number) => {
    switch (style) {
      case 1:
        return <path d={`M${x - 5},${ey + 1} Q${x},${ey - 5} ${x + 5},${ey + 1}`} fill="none" stroke={INK} stroke-width="3" stroke-linecap="round" />;
      case 2:
        return (
          <g>
            <circle cx={x} cy={ey} r="6" fill={INK} />
            <circle cx={x + 2} cy={ey - 2} r="2.2" fill="#fff" />
            <circle cx={x - 2} cy={ey + 2.5} r="1" fill="#fff" />
          </g>
        );
      case 3:
        return <path d={`M${x - 5},${ey} Q${x},${ey + 4} ${x + 5},${ey}`} fill="none" stroke={INK} stroke-width="3" stroke-linecap="round" />;
      default:
        return (
          <g>
            <circle cx={x} cy={ey} r="4" fill={INK} />
            <circle cx={x + 1.4} cy={ey - 1.4} r="1.3" fill="#fff" />
          </g>
        );
    }
  };

  const mouths = [
    <path d={`M45,${my} Q50,${my + 5} 55,${my}`} fill="none" stroke={INK} stroke-width="2.6" stroke-linecap="round" />,
    <path d={`M43,${my} Q46.5,${my + 4} 50,${my} Q53.5,${my + 4} 57,${my}`} fill="none" stroke={INK} stroke-width="2.4" stroke-linecap="round" />,
    <path d={`M44,${my - 1} Q50,${my - 1} 56,${my - 1} Q55,${my + 7} 50,${my + 7} Q45,${my + 7} 44,${my - 1} Z`} fill="#E5566F" stroke={INK} stroke-width="2.2" stroke-linejoin="round" />,
    <circle cx="50" cy={my + 1} r="2.6" fill={INK} />,
    <g>
      <path d={`M45,${my} Q50,${my + 5} 55,${my}`} fill="none" stroke={INK} stroke-width="2.6" stroke-linecap="round" />
      <path d={`M49,${my + 2.5} q2,5 4,0`} fill="#FF8FA3" stroke={INK} stroke-width="1.6" />
    </g>,
  ];

  const behind =
    extra === 0 ? (
      <g fill={body} stroke={INK} stroke-width="3" stroke-linejoin="round">
        <path d={`M${50 - w + 2},${top + 14} L${50 - w + 6},${top - 10} L${50 - w + 22},${top + 4} Z`} />
        <path d={`M${50 + w - 2},${top + 14} L${50 + w - 6},${top - 10} L${50 + w - 22},${top + 4} Z`} />
      </g>
    ) : extra === 1 ? (
      <g fill={body} stroke={INK} stroke-width="3">
        <ellipse cx={50 - 11} cy={top - 10} rx="6" ry="16" transform={`rotate(-12 ${50 - 11} ${top - 10})`} />
        <ellipse cx={50 + 11} cy={top - 10} rx="6" ry="16" transform={`rotate(12 ${50 + 11} ${top - 10})`} />
      </g>
    ) : null;

  const onTop =
    extra === 2 ? (
      <g>
        <path d={`M50,${top} L50,${top - 12}`} stroke={INK} stroke-width="3" stroke-linecap="round" />
        <circle cx="50" cy={top - 15} r="5" fill="#FF8FA3" stroke={INK} stroke-width="2.5" />
      </g>
    ) : extra === 3 ? (
      <g stroke={INK} stroke-width="2.5" stroke-linejoin="round">
        <path d={`M50,${top - 26} L41,${top + 2} L59,${top + 2} Z`} fill="#FFE66D" />
        <path d={`M44,${top - 6} L56,${top - 9}`} stroke="#FF8FA3" stroke-width="3" />
        <circle cx="50" cy={top - 27} r="3.5" fill="#FF8FA3" />
      </g>
    ) : extra === 4 ? (
      <g stroke={INK} stroke-width="2.4" stroke-linejoin="round">
        <path d={`M50,${top + 2} L50,${top - 10}`} fill="none" />
        <path d={`M50,${top - 9} Q40,${top - 18} 38,${top - 8} Q44,${top - 4} 50,${top - 9} Z`} fill="#7BD389" />
        <path d={`M50,${top - 11} Q60,${top - 22} 63,${top - 12} Q57,${top - 6} 50,${top - 11} Z`} fill="#7BD389" />
      </g>
    ) : extra === 5 ? (
      <g stroke={INK} stroke-width="2.4" stroke-linejoin="round" fill="#FF8FA3">
        <path d={`M${50 + w * 0.45},${top + 4} l-10,-7 l0,14 Z`} />
        <path d={`M${50 + w * 0.45},${top + 4} l10,-7 l0,14 Z`} />
        <circle cx={50 + w * 0.45} cy={top + 4} r="3.2" />
      </g>
    ) : extra === 6 ? (
      <g fill="none" stroke={INK} stroke-width="2.4">
        <circle cx={50 - ex} cy={ey} r="8" fill="#ffffff66" />
        <circle cx={50 + ex} cy={ey} r="8" fill="#ffffff66" />
        <path d={`M${50 - ex + 8},${ey} L${50 + ex - 8},${ey}`} />
      </g>
    ) : null;

  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" fill={bg} />
      {behind}
      <path d={bodyPath} fill={body} stroke={INK} stroke-width="3" stroke-linejoin="round" />
      {belly && <ellipse cx="50" cy={top + 52} rx={w * 0.55} ry="14" fill="#ffffff" opacity="0.45" />}
      {eye(50 - ex, eyes === 4 ? 0 : eyes)}
      {eye(50 + ex, eyes === 4 ? 1 : eyes)}
      <ellipse cx={50 - ex - 3} cy={ey + 9} rx="5" ry="3" fill="#FF6B8B" opacity="0.45" />
      <ellipse cx={50 + ex + 3} cy={ey + 9} rx="5" ry="3" fill="#FF6B8B" opacity="0.45" />
      {mouths[mouth]}
      {onTop}
    </svg>
  );
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface AvatarProps {
  member?: { avatarSeed: string; avatarSvg: string | null; username?: string } | null;
  size?: number;
  ring?: string;
}

export function Avatar({ member, size = 40, ring }: AvatarProps) {
  const style = { width: `${size}px`, height: `${size}px`, ...(ring ? { boxShadow: `0 0 0 3px ${ring}` } : {}) };
  if (!member) return <span class="avatar ghost" style={style}>👻</span>;
  return (
    <span class="avatar" style={style} title={member.username}>
      {member.avatarSvg ? <img src={svgDataUrl(member.avatarSvg)} alt="" draggable={false} /> : <Blob seed={member.avatarSeed} />}
    </span>
  );
}
