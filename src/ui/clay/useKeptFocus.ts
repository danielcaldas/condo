import { type FocusEvent, type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * Keeps the keyboard's place when the focused control goes away: `next` gives what takes the focus.
 * The component must render whenever its content changes. Spread the result on the element of `box`.
 */
export function useKeptFocus(box: RefObject<HTMLElement | null>, next: (gone: Element) => HTMLElement | null | undefined) {
  const last = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const gone = last.current;
    if (!gone || gone.isConnected) return;
    last.current = null;
    if (document.activeElement === document.body) next(gone)?.focus();
  });
  return {
    // What is drawn in the top layer reports here too, but is not inside.
    onFocus: ({ target }: FocusEvent) => { if (box.current?.contains(target)) last.current = target; },
    onBlur: () => { last.current = null; },
  };
}
