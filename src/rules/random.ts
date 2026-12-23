// Seeded random numbers (mulberry32). The whole generator state is one 32-bit integer, so it can
// live in the game state and survive JSON.

/** Returns a value in [0, 1) and advances `state.rng` in place. */
export function nextRandom(state: { rng: number }): number {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}

/** A random source of its own, for generation outside the game state. */
export function randomFrom(seed: number): () => number {
  const state = { rng: seed };
  return () => nextRandom(state);
}

/** A whole number from `min` to `max`, both included. */
export function randomInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

/** Picks a value with probability proportional to its weight. Zero weights are never picked. */
export function pickWeighted<T>(random: () => number, entries: readonly (readonly [T, number])[]): T {
  const pickable = entries.filter(([, weight]) => weight > 0);
  let left = random() * pickable.reduce((total, [, weight]) => total + weight, 0);
  for (const [value, weight] of pickable) {
    left -= weight;
    if (left < 0) return value;
  }
  // Rounding can leave a sliver after the last entry.
  const last = pickable.at(-1);
  if (!last) throw new Error('pickWeighted: nothing can be picked');
  return last[0];
}
