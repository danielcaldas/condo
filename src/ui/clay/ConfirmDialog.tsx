import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../copy/index.ts';
import { Button } from './Button.tsx';
import { useLayer } from './ClayRoot.tsx';

/** Render it only while the question is open. Focus starts on Cancel and goes back when it closes. */
export function ConfirmDialog({ title, children, confirm, danger, onConfirm, onCancel }: {
  title: string; children: ReactNode; confirm: string; danger?: boolean; onConfirm(): void; onCancel(): void;
}) {
  const id = useId();
  const layer = useLayer();
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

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
      onCancel();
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
        ref={box} className="clay-dialog" role="alertdialog" aria-modal="true"
        aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} onKeyDown={onKeyDown}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        <div id={`${id}-text`}>{children}</div>
        <div className="clay-actions">
          <Button onClick={onCancel}>{t('ui.cancel')}</Button>
          <Button tone={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirm}</Button>
        </div>
      </div>
    </div>,
    layer,
  );
}
