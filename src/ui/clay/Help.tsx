import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../copy/index.ts';
import { useLayer } from './ClayRoot.tsx';
import './Help.css';

/**
 * A "?" that explains what `about` names. It looks and places itself like a `Hint`, but also opens on
 * a click and closes on Escape, which a `Hint` cannot. Never put it inside something that is a button.
 */
export function Help({ about, text }: { about: string; text: string }) {
  const id = useId();
  const layer = useLayer();
  const button = useRef<HTMLButtonElement>(null);
  /** Apart, so that a pointer that only passes over does not close what focus or a click opened. */
  const [hovered, setHovered] = useState(false);
  const [held, setHeld] = useState(false);
  const open = (hovered || held) && layer !== null;
  /** Counts what may have moved the "?", to place the bubble again: a paused game renders nothing. */
  const [, setMoved] = useState(0);

  function close() {
    setHovered(false);
    setHeld(false);
  }

  useEffect(() => {
    if (!open) return undefined;
    // Before anything else hears it: the key closes this and not the window or dialog behind.
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    const follow = () => setMoved((count) => count + 1);
    document.addEventListener('keydown', onEscape, true);
    // A scroll does not bubble: caught on the way down, whatever it is that scrolls.
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      document.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open]);

  function place() {
    const box = button.current!.getBoundingClientRect();
    // Some of these texts are long: near the top there is no room above.
    const below = box.top < 200;
    const x = Math.max(140, Math.min(window.innerWidth - 140, box.left + box.width / 2));
    return { left: x, top: below ? box.bottom + 8 : box.top - 8, below };
  }

  let tip = null;
  if (open) {
    const { below, ...at } = place();
    tip = createPortal(<span id={id} role="tooltip" className={below ? 'clay-tip below' : 'clay-tip'} style={at}>{text}</span>, layer);
  }

  return (
    <>
      <button
        ref={button} type="button" className="clay-help" aria-label={t('help.about', { about })}
        aria-describedby={open ? id : undefined}
        onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
        onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
        // Safari does not focus a button that is clicked, and without focus nothing would close it.
        onClick={() => { button.current!.focus(); setHeld(true); }}
      >
        <span aria-hidden="true">?</span>
      </button>
      {tip}
    </>
  );
}
