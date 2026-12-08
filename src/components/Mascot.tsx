const INK = '#2B2D42';

/** Chonk, the club cat, sitting on a bathroom scale and looking a bit worried. */
export function Mascot({ size = 160, mood = 'happy' }: { size?: number; mood?: 'happy' | 'worried' | 'party' }) {
  return (
    <svg class="mascot" width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
      {/* scale */}
      <rect x="34" y="150" width="132" height="34" rx="14" fill="#A0C4FF" stroke={INK} stroke-width="4" />
      <rect x="82" y="158" width="36" height="16" rx="5" fill="#fff" stroke={INK} stroke-width="3" />
      <path d="M90 170 L100 162" stroke="#E5566F" stroke-width="3" stroke-linecap="round" />
      {/* tail */}
      <path d="M150 140 C180 132 182 98 162 92" fill="none" stroke={INK} stroke-width="14" stroke-linecap="round" />
      <path d="M150 140 C180 132 182 98 162 92" fill="none" stroke="#FFB86B" stroke-width="8" stroke-linecap="round" />
      {/* ears */}
      <path d="M58 70 L60 26 L92 52 Z" fill="#FFB86B" stroke={INK} stroke-width="4" stroke-linejoin="round" />
      <path d="M142 70 L140 26 L108 52 Z" fill="#FFB86B" stroke={INK} stroke-width="4" stroke-linejoin="round" />
      <path d="M66 60 L67 40 L82 52 Z" fill="#FF8FA3" />
      <path d="M134 60 L133 40 L118 52 Z" fill="#FF8FA3" />
      {/* body */}
      <path
        d="M40 156 C28 110 50 46 100 46 C150 46 172 110 160 156 Z"
        fill="#FFB86B"
        stroke={INK}
        stroke-width="4"
        stroke-linejoin="round"
      />
      <ellipse cx="100" cy="128" rx="38" ry="26" fill="#FFE3C2" />
      {/* stripes */}
      <path d="M100 48 L100 62 M86 50 L88 62 M114 50 L112 62" stroke="#E8913A" stroke-width="4" stroke-linecap="round" />
      {/* face */}
      {mood === 'worried' ? (
        <g>
          <circle cx="78" cy="92" r="8" fill={INK} />
          <circle cx="122" cy="92" r="8" fill={INK} />
          <circle cx="81" cy="89" r="3" fill="#fff" />
          <circle cx="125" cy="89" r="3" fill="#fff" />
          <path d="M68 78 L86 82 M132 78 L114 82" stroke={INK} stroke-width="3.5" stroke-linecap="round" />
          <path d="M92 112 Q100 106 108 112" fill="none" stroke={INK} stroke-width="3.5" stroke-linecap="round" />
          <path d="M140 74 q6 10 0 14 q-6 -4 0 -14 Z" fill="#7FC8F8" stroke={INK} stroke-width="2" />
        </g>
      ) : (
        <g>
          <path d="M70 94 Q78 84 86 94" fill="none" stroke={INK} stroke-width="4" stroke-linecap="round" />
          <path d="M114 94 Q122 84 130 94" fill="none" stroke={INK} stroke-width="4" stroke-linecap="round" />
          <path d="M90 106 Q95 112 100 106 Q105 112 110 106" fill="none" stroke={INK} stroke-width="3.5" stroke-linecap="round" />
        </g>
      )}
      <path d="M96 100 L104 100 L100 104 Z" fill="#FF8FA3" stroke={INK} stroke-width="2" stroke-linejoin="round" />
      <ellipse cx="66" cy="108" rx="9" ry="5" fill="#FF6B8B" opacity="0.4" />
      <ellipse cx="134" cy="108" rx="9" ry="5" fill="#FF6B8B" opacity="0.4" />
      {/* whiskers */}
      <path d="M52 100 L34 96 M52 106 L34 108 M148 100 L166 96 M148 106 L166 108" stroke={INK} stroke-width="2.5" stroke-linecap="round" />
      {/* paws */}
      <ellipse cx="78" cy="154" rx="14" ry="9" fill="#FFB86B" stroke={INK} stroke-width="3.5" />
      <ellipse cx="122" cy="154" rx="14" ry="9" fill="#FFB86B" stroke={INK} stroke-width="3.5" />
      {mood === 'party' && (
        <g stroke={INK} stroke-width="3" stroke-linejoin="round">
          <path d="M100 6 L84 46 L116 46 Z" fill="#FFE66D" />
          <path d="M90 32 L110 28" stroke="#FF8FA3" stroke-width="4" />
          <circle cx="100" cy="6" r="6" fill="#9EE6CF" />
        </g>
      )}
    </svg>
  );
}
