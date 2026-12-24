// What time the map shows. The engine moves in ticks of a tenth of a second; the map follows about one
// tick behind, so that it always knows where everybody is going next and never has to guess.
import { TIME } from '../../../config/balance.ts';

/** Ticks behind the engine that the map aims for. */
const DELAY = 1;
/** How strongly it corrects itself. Small enough that nobody sees the speed change. */
const PULL = 0.1;
/** Further behind than this, after a slow frame, it hurries. */
const LATE = 3;
const HURRY = 0.5;
/** Further behind than this it is another moment of the game, not a slow frame. */
const LOST = 20;

export interface Clock {
  /**
   * The tick to draw, a fraction included. It never runs ahead of the engine nor back in time, and
   * comes to rest on the engine's own tick when that stops. `jumped` says the time is a new one: the
   * first, that of a loaded game or of a new company.
   */
  read(tick: number, seconds: number): { shown: number; jumped: boolean };
}

export function createClock(): Clock {
  let shown: number | null = null;
  let last = 0;
  return {
    read(tick, seconds) {
      const jumped = shown === null || tick < last || tick - shown > LOST;
      last = tick;
      if (shown === null || jumped) return { shown: shown = tick, jumped: true };
      const behind = tick - shown;
      const rate = 1 + PULL * (behind - DELAY) + HURRY * Math.max(0, behind - LATE);
      shown = Math.min(tick, shown + seconds * TIME.ticksPerSecond * rate);
      return { shown, jumped: false };
    },
  };
}
