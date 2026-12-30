/** Real time turned into fixed steps of game time. */
import { TIME } from '../config/balance.ts';

const STEP_MS = 1000 / TIME.ticksPerSecond;
/** The most game time in one frame. After a longer one the game loses time instead of rushing to catch up. */
const MOST_PER_FRAME_MS = 500;
/** How often a game that goes on in a hidden tab catches up. */
const HIDDEN_MS = 1000;
/** Browsers may wake a hidden tab only once a minute. A longer gap means that the computer slept. */
const MOST_PER_WAKE_MS = 65_000;

/**
 * Calls `tick` ten times a second and `draw` after them, once per animation frame. Both stop while the
 * tab is hidden, and the time it was hidden is not made up for; when `goesOn` says so as it is hidden, only
 * `draw` stops. `times` is how many times faster than that the game goes now; a tick may change it.
 * Returns how to stop.
 */
export function startLoop({ tick, draw, times, goesOn = () => false }: {
  tick(): void; draw(): void; times(): number; goesOn?(): boolean;
}): () => void {
  let request = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let last: number | null = null;
  let owed = 0;

  function frame(now: number): void {
    // Asked for first: an error below must not end the game.
    request = requestAnimationFrame(frame);
    const speed = times();
    owed += Math.min((now - (last ?? now)) * speed, MOST_PER_FRAME_MS);
    last = now;
    while (owed >= STEP_MS) {
      owed -= STEP_MS;
      tick();
      // Something happened that ends the hurry. The rest of this frame would still be hurried time.
      if (times() < speed) owed = 0;
    }
    draw();
  }

  function catchUp(): void {
    const now = performance.now();
    owed += Math.min(now - (last ?? now), MOST_PER_WAKE_MS);
    last = now;
    while (owed >= STEP_MS) {
      owed -= STEP_MS;
      tick();
    }
  }

  function rest(): void {
    cancelAnimationFrame(request);
    clearInterval(timer);
    timer = undefined;
  }

  function follow(): void {
    if (timer !== undefined) catchUp();
    rest();
    last = null;
    if (!document.hidden) {
      request = requestAnimationFrame(frame);
    } else if (goesOn()) {
      last = performance.now();
      timer = setInterval(catchUp, HIDDEN_MS);
    }
  }

  follow();
  document.addEventListener('visibilitychange', follow);
  return () => {
    document.removeEventListener('visibilitychange', follow);
    rest();
  };
}
