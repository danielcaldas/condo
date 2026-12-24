/**
 * Development only: options in the address, for playtests and the browser test. The production build
 * holds none of this.
 * - ?seed=7 gives every new company that seed. A saved game still goes first.
 * - ?sample=early|busy|huge plays a sample game. Nothing is saved, and the player's save stays as it is.
 */
import type { GameState } from '../contracts/types.ts';
import { makeSample, type SampleName } from '../testing/samples.ts';

const SAMPLES: readonly string[] = ['early', 'busy', 'huge'] satisfies SampleName[];

export function readOptions(search: string): { seed: number | null; sample: GameState | null } {
  const query = new URLSearchParams(search);
  const seed = query.get('seed') ?? '';
  const sample = query.get('sample') ?? '';
  return {
    seed: /^\d{1,9}$/.test(seed) ? Number(seed) : null,
    sample: SAMPLES.includes(sample) ? makeSample(sample as SampleName) : null,
  };
}
