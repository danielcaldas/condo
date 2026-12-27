/** What covers the map, and where there is room left. In CSS pixels of the window, which the map fills. */
import type { Box } from '../contracts/view.ts';

/** Everything that may lie over the map, apart from the guide's own card. */
const COVERS = ['.top-bar', '.first-shop', '.computer > *', '.player-status', '.team-status', '.window', '.alerts .alert', '.app-notice'].join();

export const boxOf = (element: Element): Box => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom };
};

export const areaOf = ({ left, top, right, bottom }: Box): number => Math.max(0, right - left) * Math.max(0, bottom - top);

export const overlap = (a: Box, b: Box): number => areaOf({
  left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
});

export const wholeWindow = (): Box => ({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });

/** The largest rectangle inside `whole` that touches none of `covers`. */
export function largestFree(whole: Box, covers: readonly Box[]): Box {
  const edges = (from: number, to: number, all: number[]) =>
    [...new Set([from, to, ...all.filter((edge) => edge > from && edge < to)])].sort((a, b) => a - b);
  const xs = edges(whole.left, whole.right, covers.flatMap(({ left, right }) => [left, right]));
  const ys = edges(whole.top, whole.bottom, covers.flatMap(({ top, bottom }) => [top, bottom]));
  let best: Box = { left: whole.left, top: whole.top, right: whole.left, bottom: whole.top };
  for (const [i, left] of xs.entries()) {
    for (const right of xs.slice(i + 1)) {
      const between = covers.filter((cover) => cover.right > left && cover.left < right);
      for (const [j, top] of ys.entries()) {
        for (const bottom of ys.slice(j + 1)) {
          const box = { left, top, right, bottom };
          if (areaOf(box) > areaOf(best) && between.every((cover) => overlap(cover, box) === 0)) best = box;
        }
      }
    }
  }
  return best;
}

/** The part of the map the player can see best right now. */
export const freeMap = (): Box =>
  largestFree(wholeWindow(), [...document.querySelectorAll(`${COVERS}, .tutorial-card`)].map(boxOf));

/** Whether nearly all of a box on the map can be seen. The guide's card steps aside, so it does not count. */
export function isInSight(box: Box): boolean {
  const hidden = [...document.querySelectorAll(COVERS)].reduce((sum, cover) => sum + overlap(box, boxOf(cover)), 0);
  return overlap(box, wholeWindow()) - hidden > 0.85 * areaOf(box);
}
