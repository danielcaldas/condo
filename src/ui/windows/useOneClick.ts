import { useRef } from 'react';

/** Longer than a double click, shorter than reading the next price. */
const ONE_CLICK_MS = 500;

/**
 * Runs an action, unless one ran a moment ago. For a button that turns into another one when the game
 * answers, often between the two halves of a double click: the second would do what nobody has read yet.
 */
export function useOneClick(): (action: () => void) => void {
  const last = useRef(-Infinity);
  return (action) => {
    const now = performance.now();
    if (now - last.current <= ONE_CLICK_MS) return;
    last.current = now;
    action();
  };
}
