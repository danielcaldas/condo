import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLayer } from './ClayRoot.tsx';
import { useKeptFocus } from './useKeptFocus.ts';

/**
 * A box over everything, closed with Escape. Render it only while it is open. Focus starts on its
 * first button, stays inside, and goes back when it closes.
 */
export function Dialog({ title, role = 'dialog', describedBy, className = '', onClose, children }: {
  title: string; role?: 'dialog' | 'alertdialog'; describedBy?: string; className?: string; onClose(): void; children: ReactNode;
}) {
  const id = useId();
  const layer = useLayer();
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const kept = useKeptFocus(box, () => box.current?.querySelector('button'));

  // Again when the layer comes back after a meeting; the opener stays the one from before it.
  useEffect(() => {
    if (!layer) return undefined;
    opener.current ??= document.activeElement;
    const before = opener.current;
    box.current?.querySelector('button')?.focus();
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus(); };
  }, [layer]);

  function onKeyDown(event: KeyboardEvent) {
    // Handled here: the window behind must not close as well.
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const buttons = [...box.current!.querySelectorAll<HTMLElement>('button, input')];
    const edge = event.shiftKey ? buttons[0] : buttons.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? buttons.at(-1) : buttons[0])?.focus();
  }

  /** Clicking the text or the veil would take the focus out of the dialog. */
  function keepFocus(event: MouseEvent) {
    if (!(event.target as Element).closest('button, input')) event.preventDefault();
  }

  return layer && createPortal(
    <div className="clay-veil" onMouseDown={keepFocus}>
      <div
        ref={box} className={`clay-dialog ${className}`} role={role} aria-modal="true"
        aria-labelledby={`${id}-title`} aria-describedby={describedBy} onKeyDown={onKeyDown} {...kept}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        {children}
      </div>
    </div>,
    layer,
  );
}
