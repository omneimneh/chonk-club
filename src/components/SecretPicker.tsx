// The secret emoji combo: three emojis, in order, tapped from a small grid.
// Keep this list in step with SECRET_EMOJIS in worker/lib.ts.
export const SECRET_EMOJIS = ['🍕', '🐸', '🚀', '🌮', '🦄', '🍩', '🐙', '🌈', '🎸', '🥑', '🐼', '⚡'];

export function SecretPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div class="secret-picker">
      <div class="secret-slots">
        {[0, 1, 2].map((i) => (
          <button
            type="button"
            key={i}
            class={value[i] ? 'filled' : ''}
            disabled={!value[i]}
            onClick={() => onChange(value.slice(0, i))}
            aria-label={value[i] ? `Emoji ${i + 1}: ${value[i]}. Tap to redo from here` : `Emoji ${i + 1}: empty`}
          >
            {value[i] ?? '?'}
          </button>
        ))}
      </div>
      <div class="secret-grid">
        {SECRET_EMOJIS.map((e) => (
          <button type="button" key={e} disabled={value.length >= 3} onClick={() => onChange([...value, e])} aria-label={`Add ${e}`}>
            {e}
          </button>
        ))}
      </div>
      <p class="small muted-text center">{value.length < 3 ? `Tap ${3 - value.length} more` : 'Tap a box above to redo it'}</p>
    </div>
  );
}
