/** Real time turned into fixed steps of game time. */
import { TIME } from '../config/balance.ts';

const STEP_MS = 1000 / TIME.ticksPerSecond;
/** The most game time in one frame. After a longer one the game loses time instead of rushing to catch up. */
const MOST_PER_FRAME_MS = 500;

/**
 * Calls `tick` ten times a second and `draw` after them, once per animation frame. Both stop while the
 * tab is hidden, and the time it was hidden is not made up for. `times` is how many times faster than
 * that the game goes now; a tick may change it. Returns how to stop.
 */
export function startLoop({ tick, draw, times }: { tick(): void; draw(): void; times(): number }): () => void {
  let request = 0;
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

  function follow(): void {
    cancelAnimationFrame(request);
    last = null;
    if (!document.hidden) request = requestAnimationFrame(frame);
  }

  follow();
  document.addEventListener('visibilitychange', follow);
  return () => {
    document.removeEventListener('visibilitychange', follow);
    cancelAnimationFrame(request);
  };
}
