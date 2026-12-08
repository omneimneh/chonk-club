import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';

// --- Toasts -----------------------------------------------------------------------

type ToastKind = 'info' | 'error' | 'party';
let pushToast: (text: string, kind?: ToastKind) => void = () => {};

export function toast(text: string, kind: ToastKind = 'info') {
  pushToast(text, kind);
}

export function Toaster() {
  const [items, setItems] = useState<{ id: number; text: string; kind: ToastKind }[]>([]);
  useEffect(() => {
    let n = 0;
    pushToast = (text, kind = 'info') => {
      const id = ++n;
      setItems((list) => [...list.slice(-2), { id, text, kind }]);
      setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), kind === 'party' ? 5200 : 3800);
    };
  }, []);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} class={`toast ${t.kind}`} onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

// --- Confetti ---------------------------------------------------------------------

export function confetti(pieces = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#FF8FA3', '#FFE66D', '#9EE6CF', '#A0C4FF', '#CDB4DB', '#FFB86B'];
  const layer = document.createElement('div');
  layer.className = 'confetti';
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.6}s`;
    p.style.animationDuration = `${1.8 + Math.random() * 1.4}s`;
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    if (Math.random() > 0.6) p.style.borderRadius = '50%';
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3800);
}

// --- Bottom sheet -----------------------------------------------------------------

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ComponentChildren }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('locked');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('locked');
    };
  }, [open]);
  if (!open) return null;
  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div class="sheet-grip" />
        {title && (
          <div class="sheet-head">
            <h2>{title}</h2>
            <button class="icon-btn" onClick={onClose} aria-label="Close">
              ✕
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Confirm({
  open,
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ComponentChildren;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div class="stack">
        <div class="muted-text">{message}</div>
        <div class="row gap">
          <button class="btn ghost grow" onClick={onClose}>
            Never mind
          </button>
          <button
            class={`btn grow ${danger ? 'danger' : ''}`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div class="spinner-wrap">
      <div class="spinner" />
      {label && <p class="muted-text">{label}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label class="toggle-row">
      <span>
        <strong>{label}</strong>
        {hint && <small class="muted-text">{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
      <span class="switch" aria-hidden="true" />
    </label>
  );
}
