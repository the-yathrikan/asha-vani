import { useEffect, useState, type ReactNode } from 'react';
import type { Spoken } from '@asha/shared';
import { useApp } from '../state';

export function Prompt({ s, as = 'p' }: { s: Spoken; as?: 'p' | 'h2' }) {
  const Tag = as;
  return (
    <Tag className="prompt" aria-live="polite" data-testid="prompt">
      {s.text}
      <span className="gloss">{s.gloss}</span>
    </Tag>
  );
}

export function Btn(props: { s: Spoken; onClick(): void; kind?: 'primary' | 'danger' | 'outline'; disabled?: boolean; selected?: boolean; testId?: string }) {
  const cls = [props.kind && props.kind !== 'outline' ? props.kind : '', props.selected ? 'sel' : ''].join(' ').trim();
  return (
    <button className={cls} onClick={props.onClick} disabled={props.disabled} data-testid={props.testId} aria-pressed={props.selected}>
      <span className="btn-label">{props.s.text}</span>
      {props.s.gloss !== props.s.text && <span className="gloss">{props.s.gloss}</span>}
    </button>
  );
}

const MicIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" />
  </svg>
);

export function Mic({ listening, level, onClick, label, disabled }: { listening: boolean; level: number; onClick(): void; label: string; disabled?: boolean }) {
  return (
    <button
      className={`mic${listening ? ' listening' : ''}`}
      style={{ ['--level' as string]: level }}
      onClick={onClick}
      aria-label={label}
      aria-pressed={listening}
      disabled={disabled}
      data-testid="mic"
    >
      <MicIcon />
    </button>
  );
}

/** 15-second circular recorder: the ring fills while she speaks. */
export function RingMic({ listening, seconds, level, onClick, label }: { listening: boolean; seconds: number; level: number; onClick(): void; label: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!listening) {
      setElapsed(0);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      setElapsed(Math.min(seconds, (performance.now() - start) / 1000));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [listening, seconds]);
  const r = 74;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring">
      <svg className="progress" viewBox="0 0 156 156" aria-hidden="true">
        <circle cx="78" cy="78" r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle cx="78" cy="78" r={r} fill="none" stroke="var(--accent)" strokeWidth="4" strokeDasharray={c} strokeDashoffset={c * (1 - elapsed / seconds)} />
      </svg>
      <Mic listening={listening} level={level} onClick={onClick} label={label} />
      <span className="sr" aria-live="polite">{listening ? `${Math.ceil(seconds - elapsed)}` : ''}</span>
    </div>
  );
}

export function Top({ title, right }: { title: Spoken; right?: ReactNode }) {
  const { theme, toggleTheme } = useApp();
  return (
    <header className="top">
      <h1>
        {title.text}
        <span className="gloss">{title.gloss}</span>
      </h1>
      <div className="top-actions">
        <button
          type="button"
          className="theme-btn"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          data-testid="theme-toggle"
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
        {right}
      </div>
    </header>
  );
}

export function NumberPad({ onDone, okLabel, clearLabel }: { onDone(n: number): void; okLabel: Spoken; clearLabel: Spoken }) {
  const [v, setV] = useState('');
  return (
    <div className="stack" data-testid="numpad">
      <div className="pad-display" aria-live="polite">{v || '—'}</div>
      <div className="pad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'].map((d) => (
          <button key={d} onClick={() => setV((x) => (x + d).slice(0, 5))} data-testid={`pad-${d}`}>{d}</button>
        ))}
        <button onClick={() => setV('')}>{clearLabel.text}</button>
      </div>
      <Btn s={okLabel} kind="primary" disabled={!v || Number.isNaN(Number(v))} onClick={() => onDone(Number(v))} testId="pad-ok" />
    </div>
  );
}
