import { useLayoutEffect, useRef, useState } from 'react';
import type { Id } from '../../contracts/types.ts';

/** While the pointer rests on a list nothing takes rows away, so new ones wait once there are this many. */
const MOST = 100;

/**
 * Keeps a list still while the pointer is on it: the game goes on, and a click must land on the row it
 * was meant for. Rows keep their place and group, the ones that went away included, and new ones come
 * last. Once the pointer leaves, the list is `now` again. Give the component a `key` to start afresh.
 */
export function useStill<T extends { id: Id }>(now: readonly T[]) {
  const [held, setHeld] = useState(false);
  const shown = useRef<readonly T[]>([]);
  let rows = now;
  if (held) {
    const kept = new Set(shown.current.map(({ id }) => id));
    const room = Math.max(MOST, now.length) - kept.size;
    rows = [...shown.current, ...now.filter(({ id }) => !kept.has(id)).slice(0, Math.max(0, room))];
  }
  useLayoutEffect(() => { shown.current = rows; });
  return { rows, still: { onPointerEnter: () => setHeld(true), onPointerLeave: () => setHeld(false) } };
}
