// Who comes out to complain, and how cross they are. Pure.
import { ANGER, REPUTATION } from '../../../config/balance.ts';
import type { Size } from '../../../contracts/types.ts';

/** Arms folded, a raised fist, or a pan and a wooden spoon. */
export type Mood = 'cross' | 'shout' | 'rage';

/** The most who come out, by how many live there. */
const MOST: Record<Size, number> = { S: 5, M: 9, L: 14 };
/** Anger a neighbour adds to their own before the next step. */
const STEP = 22;

/** One for each neighbour outside, the first out being the crossest. At 100 all have lost it. */
export function moodsAt(anger: number, size: Size): Mood[] {
  const from = REPUTATION.calmAngerBelow;
  if (anger < from) return [];
  const most = MOST[size];
  if (anger >= ANGER.meetingAt) return Array.from({ length: most }, () => 'rage');
  // The last one comes out just before the meeting.
  const apart = (ANGER.meetingAt - from) / most;
  const out = Math.floor((anger - from) / apart) + 1;
  return Array.from({ length: Math.min(out, most) }, (_, i) => {
    const heat = anger - from - i * apart;
    return heat < STEP ? 'cross' : heat < 2 * STEP ? 'shout' : 'rage';
  });
}
