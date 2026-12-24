import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef } from 'react';
import { COMPUTER_BUTTON } from '../frame/useDesk.ts';
import './scene.css';

/**
 * A full screen over everything. It keeps the focus and gives it back at the end. Focus starts on
 * the text, never on a button: a key meant for the screen before presses nothing here. Double clicks and held keys do nothing here: they were meant for the screen before.
 */
export function Scene({ className, label, describedBy, opener, onEscape, children }: {
  className: string;
  /** Id of the title. */
  label: string;
  describedBy?: string;
  /** What had the focus, when that is known better than by looking now. */
  opener?: Element | null;
  onEscape?: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cameFrom = useRef(opener);

  useEffect(() => {
    cameFrom.current ??= document.activeElement;
    const before = cameFrom.current;
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    return () => {
      // Someone else may have taken it already, such as a question that was waiting under a meeting.
      if (document.activeElement !== document.body) return;
      const target = before?.isConnected && before !== document.body ? before
        : document.getElementById(COMPUTER_BUTTON) ?? document.querySelector('.first-shop button');
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    };
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      // Handled here: the windows behind must not close.
      event.preventDefault();
      onEscape?.();
    }
    if (event.key !== 'Tab') return;
    const buttons = [...box.current!.querySelectorAll<HTMLElement>('button')];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const last = buttons.length - 1;
    if (event.shiftKey ? at > 0 : at < last) return;
    event.preventDefault();
    buttons[event.shiftKey ? last : 0]?.focus();
  }

  function ignoreHeld(event: KeyboardEvent) {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  }
  function ignoreDouble(event: MouseEvent) {
    if (event.detail > 1) event.stopPropagation();
  }
  /** Clicking the text would take the focus out. */
  function keepFocus(event: MouseEvent) {
    if (!(event.target as Element).closest('button')) event.preventDefault();
  }

  return (
    <div
      ref={box} tabIndex={-1} className={`scene ${className}`} role="dialog" aria-modal="true"
      aria-labelledby={label} aria-describedby={describedBy}
      onKeyDownCapture={ignoreHeld} onKeyDown={onKeyDown} onClickCapture={ignoreDouble} onMouseDown={keepFocus}
    >
      {children}
    </div>
  );
}
