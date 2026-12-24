import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from 'react';
import { windows } from '../windows/index.ts';
import type { WindowId } from '../windows/types.ts';
import { deskReducer, emptyDesk, PAGE_NOTICE, startPlace, type Viewport } from './desk.ts';
import { windowElementId } from './WindowFrame.tsx';

export const COMPUTER_BUTTON = 'computer-button';

function watchSize(listener: () => void): () => void {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

function useViewport(): Viewport {
  const width = useSyncExternalStore(watchSize, () => window.innerWidth);
  const height = useSyncExternalStore(watchSize, () => window.innerHeight);
  return { width, height };
}

/** The open windows, with focus moving in on opening and back out on closing. */
export function useDesk(hasPageNotice: boolean) {
  const { width, height } = useViewport();
  const viewport = { width, height: hasPageNotice ? height - PAGE_NOTICE : height };
  const [desk, dispatch] = useReducer(deskReducer, emptyDesk);
  /** What had the focus when each window opened, or was given another building. */
  const openers = useRef(new Map<WindowId, Element>());
  const latest = useRef({ desk, viewport });
  useEffect(() => { latest.current = { desk, viewport }; });

  const openWindow = useCallback((id: WindowId) => {
    const now = latest.current;
    const element = document.getElementById(windowElementId(id));
    const from = document.activeElement;
    // A program that only brings its window forward opened nothing, and the one of the building goes away with it.
    const raises = element && from?.closest('#programs');
    if (from && from !== document.body && !element?.contains(from) && !raises) openers.current.set(id, from);
    const def = windows.find((other) => other.id === id)!;
    dispatch({ type: 'open', id, place: startPlace(def, now.viewport, now.desk) });
    // A window that is not there yet takes the focus itself when it appears.
    element?.focus({ preventScroll: true });
  }, []);

  const closeWindow = useCallback((id: WindowId) => {
    const element = document.getElementById(windowElementId(id));
    const focused = document.activeElement;
    if (element && (focused === document.body || element.contains(focused))) {
      const opener = openers.current.get(id);
      const next = latest.current.desk.stack.filter((other) => other !== id).at(-1);
      const target = opener?.isConnected ? opener
        : document.getElementById(next ? windowElementId(next) : COMPUTER_BUTTON);
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    }
    openers.current.delete(id);
    dispatch({ type: 'close', id });
  }, []);

  return { desk, viewport, dispatch, openWindow, closeWindow };
}
