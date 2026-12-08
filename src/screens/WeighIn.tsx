import { useEffect, useState } from 'preact/hooks';
import type { ClubState } from '../api';
import { Sheet } from '../components/ui';
import { addDays, fmtNum, toUnit } from '../util';

interface Props {
  open: boolean;
  state: ClubState;
  onClose: () => void;
  onSave: (weight: number, date: string, note: string) => Promise<boolean>;
}

export function WeighInSheet({ open, state, onClose, onSave }: Props) {
  const unit = state.me.unit;
  const last = state.myWeighIns[state.myWeighIns.length - 1];
  const [value, setValue] = useState('');
  const [date, setDate] = useState(state.today);
  const [pickDate, setPickDate] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValue(last ? fmtNum(toUnit(last.kg, unit), 1).replace(/,/g, '') : '');
    setDate(state.today);
    setPickDate(false);
    setNote('');
  }, [open]);

  const num = Number(value.replace(',', '.'));
  const valid = value.trim() !== '' && Number.isFinite(num) && num > 0;
  const bump = (d: number) => {
    const base = valid ? num : last ? toUnit(last.kg, unit) : unit === 'kg' ? 80 : 175;
    setValue((Math.round((base + d) * 10) / 10).toFixed(1));
  };
  const existing = state.myWeighIns.find((w) => w.date === date);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    const ok = await onSave(num, date, note);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Weigh-in time ⚖️">
      <form class="stack" onSubmit={submit}>
        <div class="scale-input">
          <button type="button" class="round-btn" onClick={() => bump(-0.1)} aria-label="Minus 0.1">
            −
          </button>
          <div class="scale-display">
            <input
              inputMode="decimal"
              value={value}
              placeholder={unit === 'kg' ? '80.0' : '175.0'}
              aria-label={`Weight in ${unit}`}
              onInput={(e) => setValue((e.target as HTMLInputElement).value)}
              autoFocus
            />
            <span>{unit}</span>
          </div>
          <button type="button" class="round-btn" onClick={() => bump(0.1)} aria-label="Plus 0.1">
            +
          </button>
        </div>

        <div class="center">
          {pickDate ? (
            <input
              type="date"
              value={date}
              max={state.today}
              min={addDays(state.today, -90)}
              onInput={(e) => setDate((e.target as HTMLInputElement).value || state.today)}
            />
          ) : (
            <button type="button" class="link-btn" onClick={() => setPickDate(true)}>
              📅 Today · forgot a day?
            </button>
          )}
          {existing && <p class="small muted-text">This replaces your weigh-in for that day.</p>}
        </div>

        <textarea
          rows={2}
          maxLength={280}
          value={note}
          placeholder="Add a note (optional). e.g. “Ate cake. Worth it.”"
          onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)}
        />

        <button class="btn big pink" disabled={busy || !valid}>
          {busy ? 'Consulting the scale gods…' : 'Weigh me in ⚖️'}
        </button>
        <p class="small muted-text center">
          {state.me.shareWeights ? 'Your club can see this weight.' : 'The club only sees your % change, not the number. 🤫'}
        </p>
      </form>
    </Sheet>
  );
}
