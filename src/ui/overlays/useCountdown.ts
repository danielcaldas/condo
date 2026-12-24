import { useEffect, useEffectEvent, useRef, useState } from 'react';

const STEP_MS = 100;
/** A longer gap means that the computer slept, not that the player did. */
const LONGEST_GAP_MS = 1000;

/**
 * Real seconds left, rounded up. It stands still while the page is hidden or `running` is false, and
 * calls `onEnd` once at zero. For another countdown, use another component or key.
 */
export function useCountdown(seconds: number, running: boolean, onEnd: () => void): number {
  const leftMs = useRef(seconds * 1000);
  const [shown, setShown] = useState(seconds);
  const end = useEffectEvent(onEnd);

  useEffect(() => {
    if (!running) return undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let last = 0;

    function stop() {
      clearInterval(timer);
      timer = undefined;
    }
    function spend() {
      const now = performance.now();
      leftMs.current -= Math.min(now - last, LONGEST_GAP_MS);
      last = now;
      setShown(Math.max(0, Math.ceil(leftMs.current / 1000)));
      if (leftMs.current > 0) return;
      stop();
      end();
    }
    function follow() {
      if (document.hidden) return stop();
      if (timer !== undefined || leftMs.current <= 0) return;
      last = performance.now();
      timer = setInterval(spend, STEP_MS);
    }

    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      stop();
    };
  }, [running]);

  return shown;
}
