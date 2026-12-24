import { type MouseEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Id } from '../../contracts/types.ts';

/** While a list is held nothing takes rows away, so new ones wait once there are this many. */
const MOST = 100;
/** A pointer at rest for this long, in ms, is not about to click. */
const REST = 4_000;
/** How long, in ms, a click may still be meant for the row that was there before. */
export const MOMENT = 400;

const rowOf = (element: Element | null) => element?.closest('li') ?? null;

/** The rows in view have nothing left to click. */
function isSpent(box: HTMLElement): boolean {
  const view = box.closest('.window-body')?.getBoundingClientRect();
  if (!view) return false;
  const seen = [...box.querySelectorAll('li')].filter((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    const middle = (top + bottom) / 2;
    return middle > view.top && middle < view.bottom;
  });
  return seen.length > 0 && !seen.some((row) => row.querySelector('button:not([aria-disabled=true])'));
}

/**
 * Keeps a list still while the pointer moves over it: the game goes on, and a click must land on the
 * row it was meant for. Rows keep their place and group, the ones that went away included, and new
 * ones come last. The list is `now` again once the pointer leaves or rests, or nothing in view can be
 * clicked any more. A click just after the game put another row under the pointer, or under the
 * keyboard's focus, does nothing. Spread `still` on the element around the list, and give the
 * component a `key` to start afresh.
 */
export function useStill<T extends { id: Id }>(now: readonly T[]) {
  const [held, setHeld] = useState(false);
  const shown = useRef<readonly T[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Where the pointer was last seen, and the row under it while it is on the list. */
  const pointer = useRef({ x: NaN, y: NaN, on: false, row: null as Element | null });
  const hasFocus = useRef(false);
  /** When the game last changed the row under each. */
  const changed = useRef({ pointer: -Infinity, focus: -Infinity });

  let rows = now;
  if (held) {
    const kept = new Set(shown.current.map(({ id }) => id));
    const room = Math.max(MOST, now.length) - kept.size;
    rows = [...shown.current, ...now.filter(({ id }) => !kept.has(id)).slice(0, Math.max(0, room))];
  }

  const rowUnder = () => {
    const { x, y } = pointer.current;
    const row = rowOf(document.elementFromPoint?.(x, y) ?? null);
    return box.current?.contains(row) ? row : null;
  };

  useLayoutEffect(() => {
    shown.current = rows;
    if (held && isSpent(box.current!)) setHeld(false);
    if (!pointer.current.on) return;
    const row = rowUnder();
    if (!row || row === pointer.current.row) return;
    pointer.current.row = row;
    changed.current.pointer = performance.now();
  });

  useEffect(() => {
    // Scrolling is the player's own doing.
    const onScroll = () => { if (pointer.current.on) pointer.current.row = rowUnder(); };
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      clearTimeout(rest.current);
    };
  }, []);

  const hold = () => {
    setHeld(true);
    clearTimeout(rest.current);
    rest.current = setTimeout(() => setHeld(false), REST);
  };
  const onPointer = ({ clientX: x, clientY: y, target }: PointerEvent) => {
    const last = pointer.current;
    const row = rowOf(target as Element);
    // The browser also tells when it is the list that moved.
    if (x === last.x && y === last.y) {
      if (!last.on) changed.current.pointer = performance.now();
      pointer.current = { x, y, on: true, row };
      return;
    }
    if (row !== last.row) changed.current.pointer = -Infinity;
    pointer.current = { x, y, on: true, row };
    hold();
  };

  return {
    rows,
    still: {
      ref: box,
      onPointerEnter: onPointer,
      onPointerMove: onPointer,
      onWheel: hold,
      onPointerLeave: ({ clientX: x, clientY: y }: PointerEvent) => {
        pointer.current = { x, y, on: false, row: null };
        clearTimeout(rest.current);
        setHeld(false);
      },
      onFocus: () => {
        // Without a blur first, the control that had the focus went away.
        if (hasFocus.current) changed.current.focus = performance.now();
        hasFocus.current = true;
      },
      onBlur: () => { hasFocus.current = false; },
      onClickCapture: (event: MouseEvent) => {
        // The keyboard's clicks have no count.
        const since = performance.now() - changed.current[event.detail === 0 ? 'focus' : 'pointer'];
        if (since < MOMENT) event.stopPropagation();
      },
    },
  };
}
