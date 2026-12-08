import { useEffect, useState, type ReactNode } from 'react';
import { useGame } from '../../state/store';
import { cachedThumb, thumbnail } from '../../engine/preview';
import type { HardwareItem } from '../../types/hardware';
import { audio } from '../../audio/audio';
import { Icon } from './Icon';

export type Layout = 'desktop' | 'tablet' | 'phone';

function detect(): Layout {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const minSide = Math.min(w, h);
  if (minSide < 560 || w < 640) return 'phone';
  if (coarse || w < 1100) return 'tablet';
  return 'desktop';
}

/** Current UI layout (desktop / tablet / phone), auto or forced from Settings. */
export function useLayout(): { layout: Layout; portrait: boolean } {
  const forced = useGame((s) => s.settings.layout);
  const [st, setSt] = useState(() => ({ layout: detect(), portrait: window.innerHeight > window.innerWidth }));
  useEffect(() => {
    const on = () => setSt({ layout: detect(), portrait: window.innerHeight > window.innerWidth });
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);
  return { layout: forced === 'auto' ? st.layout : forced, portrait: st.portrait };
}

export function Thumb({ item, size = 56 }: { item: HardwareItem; size?: number }) {
  const [src, setSrc] = useState<string | undefined>(() => cachedThumb(item.id));
  useEffect(() => {
    let alive = true;
    if (!src)
      thumbnail(item).then((u) => {
        if (alive) setSrc(u);
      });
    return () => {
      alive = false;
    };
  }, [item, src]);
  return (
    <div className="thumb" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" draggable={false} /> : <div className="thumb-ph" style={{ background: item.visual.color }} />}
    </div>
  );
}

export function Modal({ title, onClose, children, wide, actions }: { title: string; onClose?: () => void; children: ReactNode; wide?: boolean; actions?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, small }: { value: T; options: { v: T; label: ReactNode; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; small?: boolean }) {
  return (
    <div className={`seg ${small ? 'small' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.v)}
          role="radio"
          aria-checked={o.v === value}
          className={o.v === value ? 'on' : ''}
          disabled={o.disabled}
          title={o.title}
          onClick={() => {
            audio.play('click');
            onChange(o.v);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 0.01, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <b>{fmt ? fmt(value) : value}</b>
    </label>
  );
}

export function Toggle({ label, value, onChange, disabled }: { label: ReactNode; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`toggle ${disabled ? 'disabled' : ''}`}>
      <input type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i />
      <span>{label}</span>
    </label>
  );
}

export function Bar({ value, max = 100, color, label }: { value: number; max?: number; color?: string; label?: string }) {
  const k = Math.max(0, Math.min(1, value / max));
  return (
    <div className="bar" title={label}>
      <div style={{ width: `${k * 100}%`, background: color }} />
    </div>
  );
}

export function Stars({ n, of = 5 }: { n: number; of?: number }) {
  return (
    <span className="stars" aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={i + 0.5 <= n ? 'on' : i < n ? 'half' : ''}>
          ★
        </span>
      ))}
    </span>
  );
}

export function Badge({ kind, children }: { kind: 'ok' | 'warn' | 'bad' | 'info' | 'muted'; children: ReactNode }) {
  return <span className={`badge ${kind}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function tempColor(t: number) {
  return t < 60 ? '#51cf66' : t < 75 ? '#fcc419' : t < 88 ? '#ff922b' : '#ff6b6b';
}
