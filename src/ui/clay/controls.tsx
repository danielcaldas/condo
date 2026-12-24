/** Tabs, switch, number and money fields, hint. */
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatMoney, t } from '../../copy/index.ts';
import { useLayer } from './ClayRoot.tsx';
import { formatNumber, parseNumber } from './number.ts';

export interface Tab<T extends string> { id: T; label: string; count?: number }

/** Arrow keys, Home and End move between tabs. The children are the content of the chosen one. */
export function Tabs<T extends string>({ label, tabs, chosen, onChoose, children }: {
  label: string; tabs: readonly Tab<NoInfer<T>>[]; chosen: T; onChoose(id: NoInfer<T>): void; children: ReactNode;
}) {
  const base = useId();
  const list = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent) {
    const now = tabs.findIndex(({ id }) => id === chosen);
    const next = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const index = (next + tabs.length) % tabs.length;
    onChoose(tabs[index]!.id);
    list.current?.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus();
  }

  return (
    <>
      <div className="clay-tabs" role="tablist" aria-label={label} ref={list} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id} type="button" role="tab" id={`${base}-${tab.id}`} aria-controls={`${base}-panel`}
            aria-selected={tab.id === chosen} tabIndex={tab.id === chosen ? 0 : -1}
            onClick={() => onChoose(tab.id)}
          >
            {tab.label}{tab.count === undefined ? null : <span className="clay-count">{tab.count}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${chosen}`}>{children}</div>
    </>
  );
}

export function Switch({ label, on, onChange, disabled = false }: {
  label: string; on: boolean; onChange(on: boolean): void; disabled?: boolean;
}) {
  return (
    <button
      type="button" role="switch" className="clay-switch" aria-checked={on} aria-disabled={disabled}
      onClick={() => { if (!disabled) onChange(!on); }}
    >
      <span className="clay-switch-track"><span /></span>{label}
    </button>
  );
}

export interface NumberFieldProps {
  label: string;
  value: number;
  /** Called with a valid value on Enter, on leaving the field, and from the buttons. */
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  decimals?: number;
  disabled?: boolean;
  /** Ids of the visible words that say why the field is disabled. */
  describedBy?: string | undefined;
}

/** Accepts numbers the PT-PT way: 1.234,50 or 1234,5. */
export function NumberField({
  label, value, onChange, min = 0, max = 1_000_000, step = 1, unit, decimals = 0, disabled = false, describedBy,
}: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The game answers a tick later. Until the value from outside changes, go on from what was sent.
  const [sent, setSent] = useState<{ value: number; instead: number } | null>(null);
  if (sent && sent.instead !== value) setSent(null);
  const latest = sent ? sent.value : value;

  function commit() {
    if (draft === null || disabled) return;
    const typed = parseNumber(draft, decimals);
    if (typed === null) return setError(t('ui.invalidNumber'));
    if (typed < min || typed > max) {
      return setError(t('ui.outOfRange', { min: formatNumber(min, decimals), max: formatNumber(max, decimals) }));
    }
    // A value the game refused may be tried again.
    if (typed === latest && typed === value) drop();
    else settle(typed);
  }

  function drop() {
    setDraft(null);
    setError(null);
  }

  function settle(next: number) {
    drop();
    setSent({ value: next, instead: value });
    onChange(next);
  }

  function stepBy(amount: number) {
    if (disabled) return;
    const next = Math.max(min, Math.min(max, latest + amount));
    if (next === latest) drop();
    else settle(next);
  }

  return (
    <div className="clay-field">
      <label htmlFor={id}>{label}</label>
      <div className="clay-field-box">
        <button type="button" aria-label={t('ui.less', { label })} aria-describedby={describedBy} aria-disabled={disabled || latest <= min} onClick={() => stepBy(-step)}>
          <span aria-hidden="true">&minus;</span>
        </button>
        <input
          id={id} inputMode="decimal" autoComplete="off" readOnly={disabled}
          value={draft ?? formatNumber(value, decimals)}
          aria-invalid={error !== null} aria-describedby={error ? `${id}-error` : describedBy}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
            if (event.key !== 'Escape' || draft === null) return;
            // The first Escape only drops the draft; the window stays.
            event.preventDefault();
            drop();
          }}
        />
        {unit && <span className="clay-unit">{unit}</span>}
        <button type="button" aria-label={t('ui.moreOf', { label })} aria-describedby={describedBy} aria-disabled={disabled || latest >= max} onClick={() => stepBy(step)}>
          <span aria-hidden="true">+</span>
        </button>
      </div>
      {error && <p id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}

/** Whole cents in and out. */
export function MoneyField({ valueCents, onChange, minCents = 0, maxCents = 100_000_000, stepCents = 500, ...rest }:
Pick<NumberFieldProps, 'label' | 'disabled'> & {
  valueCents: number; onChange(cents: number): void; minCents?: number; maxCents?: number; stepCents?: number;
}) {
  return (
    <NumberField
      {...rest} unit="€" decimals={2} value={valueCents / 100} min={minCents / 100} max={maxCents / 100}
      step={stepCents / 100} onChange={(euros) => onChange(Math.round(euros * 100))}
    />
  );
}

/** An amount with quieter cents. Reads as one text. */
export function Money({ cents }: { cents: number }) {
  const [euros, rest] = formatMoney(cents).split(',');
  return <span className="clay-money">{euros}<small>,{rest}</small></span>;
}

/**
 * A short explanation on hover or focus, drawn above everything so that no window cuts it off.
 * Put a control in it: the keyboard cannot reach a plain text or picture.
 */
export function Hint({ text, children }: { text: string; children: ReactNode }) {
  const id = useId();
  const layer = useLayer();
  const wrapper = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; below: boolean } | null>(null);

  const shown = at !== null;
  useEffect(() => {
    const control = wrapper.current?.querySelector('button, input');
    if (!shown || !control) return undefined;
    control.setAttribute('aria-describedby', id);
    return () => control.removeAttribute('aria-describedby');
  }, [shown, id]);

  function show(target: Element) {
    const box = target.getBoundingClientRect();
    const below = box.top < 90;
    const x = Math.max(140, Math.min(window.innerWidth - 140, box.left + box.width / 2));
    setAt({ x, y: below ? box.bottom + 10 : box.top - 10, below });
  }

  return (
    <span
      ref={wrapper} className="clay-hint"
      onPointerEnter={(event) => show(event.currentTarget)} onPointerLeave={() => setAt(null)}
      onFocus={(event) => show(event.currentTarget)} onBlur={() => setAt(null)}
    >
      {children}
      {at && layer && createPortal(
        <span id={id} role="tooltip" className={at.below ? 'clay-tip below' : 'clay-tip'} style={{ left: at.x, top: at.y }}>
          {text}
        </span>,
        layer,
      )}
    </span>
  );
}
