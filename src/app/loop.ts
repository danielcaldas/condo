/** Real time turned into fixed steps of game time. */
import { TIME } from '../config/balance.ts';

const STEP_MS = 1000 / TIME.ticksPerSecond;
/** After a longer frame the game loses time instead of rushing to catch up. */
const LONGEST_FRAME_MS = 500;

/**
 * Calls `tick` ten times a second and `draw` after them, once per animation frame. Both stop while the
 * tab is hidden, and the time it was hidden is not made up for. Returns how to stop.
 */
export function startLoop({ tick, draw }: { tick(): void; draw(): void }): () => void {
  let request = 0;
  let last: number | null = null;
  let owed = 0;

  function frame(now: number): void {
    // Asked for first: an error below must not end the game.
    request = requestAnimationFrame(frame);
    owed += Math.min(now - (last ?? now), LONGEST_FRAME_MS);
    last = now;
    while (owed >= STEP_MS) {
      owed -= STEP_MS;
      tick();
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
