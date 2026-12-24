import { type KeyboardEvent, memo, type PointerEvent, useEffect, useRef } from 'react';
import { t } from '../../copy/index.ts';
import { Icon } from '../clay/index.ts';
import type { WindowDef } from '../windows/types.ts';
import type { Place } from './desk.ts';

const KEY_STEP = 24;
const ARROWS: Record<string, Place> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

export const windowElementId = (id: string) => `window-${id}`;

/** Kept apart so that moving or raising a window does not render what is in it. */
const Content = memo(({ def }: { def: WindowDef }) => <def.Content />);

export function WindowFrame({ def, x, y, level, front, maxHeight, onRaise, onClose, onMove }: {
  def: WindowDef; x: number; y: number; level: number; front: boolean; maxHeight: number;
  onRaise(): void; onClose(): void; onMove(place: Place): void;
}) {
  const box = useRef<HTMLElement>(null);
  const grabbed = useRef<Place | null>(null);
  const id = windowElementId(def.id);
  const name = t(def.title);

  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  function grab(event: PointerEvent) {
    if (event.button !== 0 || (event.target as Element).closest('button:not(.grip)')) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    grabbed.current = { x: event.clientX - x, y: event.clientY - y };
  }

  function drag(event: PointerEvent) {
    const from = grabbed.current;
    if (from) onMove({ x: event.clientX - from.x, y: event.clientY - from.y });
  }

  function nudge(event: KeyboardEvent) {
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault();
    onMove({ x: x + arrow.x * KEY_STEP, y: y + arrow.y * KEY_STEP });
  }

  return (
    <section
      ref={box} id={id} role="dialog" aria-labelledby={`${id}-title`} tabIndex={-1}
      className={`window ${def.id}-window ${def.roof}${front ? ' front' : ''}`}
      style={{ width: def.width, maxHeight, translate: `${x}px ${y}px`, zIndex: level }}
      onFocus={onRaise}
    >
      <header
        className="window-roof" onPointerDown={grab} onPointerMove={drag}
        onPointerUp={() => { grabbed.current = null; }} onPointerCancel={() => { grabbed.current = null; }}
      >
        <Icon name={def.icon} size={34} />
        <h2 id={`${id}-title`}>{def.Title ? <def.Title /> : name}</h2>
        <button
          type="button" className="window-knob grip" aria-label={t('ui.moveWindow', { window: name })}
          title={t('ui.moveHint')} onKeyDown={nudge}
        >
          <span aria-hidden="true" />
        </button>
        <button type="button" className="window-knob" aria-label={t('ui.closeWindow', { window: name })} onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="window-body"><Content def={def} /></div>
    </section>
  );
}
