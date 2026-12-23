// Overlap order. Things further down the screen are drawn later.

/**
 * Drawing order for something standing at ground position (x, y): first by tile, then by place
 * inside the tile. Whole tiles come first because everything stays above its own tile, so a wide
 * building and a tree next door can never be ordered wrongly. People and cars can use it as they move.
 */
export function depthAt(x: number, y: number): number {
  const tile = Math.floor(x) + Math.floor(y);
  return tile + (x + y - tile) / 2;
}
