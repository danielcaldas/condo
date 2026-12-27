/** Where the guide points and where its card goes. It looks at the page as it is, so it can never point at something that is not there. */
import type { Box } from '../contracts/view.ts';
import type { Spot, Step } from './TutorialAdvice.ts';
import { areaOf, boxOf, isInSight, overlap, wholeWindow } from './screen.ts';
import type { TownMapHolder } from './townMap.ts';

const middle = ({ left, top, right, bottom }: Box) => [(left + right) / 2, (top + bottom) / 2] as const;

/** What the player would click there. The guide's own card does not count: it steps aside. */
function hit(box: Box): Element | null {
  const [x, y] = middle(box);
  return document.elementsFromPoint(x, y).find((element) => !element.closest('.tutorial')) ?? null;
}

const clipped = (a: Box, b: Box): Box => ({
  left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
});

/** Once each: after that the player scrolls where they like. */
const scrolledTo = new WeakSet<Element>();

function boxOfElement(element: Element): Box | null {
  const box = boxOf(element);
  const body = element.closest('.window-body');
  if (body && overlap(box, boxOf(body)) < 0.9 * areaOf(box)) {
    if (!scrolledTo.has(element)) element.scrollIntoView({ block: 'center' });
    scrolledTo.add(element);
  }
  const seen = body ? clipped(boxOf(element), boxOf(body)) : box;
  if (seen.right <= seen.left || seen.bottom <= seen.top) return null;
  const top = hit(seen);
  return top && (element.contains(top) || top.contains(element)) ? seen : null;
}

export interface Sight {
  box: Box;
  /** Not in a window: there it would hide what the player has to read. */
  arrow: boolean;
}

/** Where a spot can be seen and clicked, or null. */
export function find(spot: Spot, map: Pick<TownMapHolder, 'boxOf'>): Sight | null {
  if ('building' in spot) {
    const box = map.boxOf(spot.building);
    return box && isInSight(box) ? { box, arrow: true } : null;
  }
  for (const element of document.querySelectorAll(spot.css)) {
    if (spot.text && !element.textContent?.includes(spot.text)) continue;
    const box = boxOfElement(element);
    if (box) return { box, arrow: !element.closest('.window') };
  }
  return null;
}

export function firstSeen(steps: readonly Step[], map: Pick<TownMapHolder, 'boxOf'>): { index: number; sight: Sight } | null {
  for (const [index, { spot }] of steps.entries()) {
    const sight = find(spot, map);
    if (sight) return { index, sight };
  }
  return null;
}

/** Room for the arrow next to what it points at. */
const ARROW = 64;
const RING = 12;
/** Above it, unless that is off the screen or behind the top bar. */
export const arrowGoesBelow = ({ top }: Box): boolean => top < ARROW + 84;

/** With how much each thing minds being covered. */
const MINDS = [
  ['.window.front', 10], ['.window:not(.front)', 2], ['.alerts .alert', 6], ['.player-status', 20], ['.team-status', 6], ['.computer > *', 6],
  ['.top-bar', 6], ['.first-shop', 6], ['.app-notice', 6],
] as const;
const EDGE = { side: 18, top: 92, bars: 124, bottom: 16 };
/** A better place must be better by this much: a card that keeps moving cannot be read. */
const WORTH_MOVING = 20_000;

export interface Obstacle { box: Box; weight: number }

export function obstacles(target: Sight | null): Obstacle[] {
  const all: Obstacle[] = MINDS.flatMap(([css, weight]) =>
    [...document.querySelectorAll(css)].map((element) => ({ box: boxOf(element), weight })));
  if (target) {
    const { box, arrow } = target;
    const below = arrowGoesBelow(box);
    const top = box.top - (arrow && !below ? ARROW : RING);
    const bottom = box.bottom + (arrow && below ? ARROW : RING);
    all.push({ box: { left: box.left - RING, right: box.right + RING, top, bottom }, weight: 1000 });
  }
  return all;
}

export interface Place {
  x: number;
  y: number;
  /** Which of the places it is, whatever the size of the card. */
  corner: number;
}

/** The corner or side where a card of this size is least in the way. `now` is the corner it is in. */
export function placeFor(size: { width: number; height: number }, things: readonly Obstacle[], now: number | null): Place {
  const { right, bottom } = wholeWindow();
  const xs = [EDGE.side, right - size.width - EDGE.side, Math.round((right - size.width) / 2)];
  const ys = [EDGE.top, bottom - size.height - EDGE.bars, bottom - size.height - EDGE.bottom];
  const cost = ({ x, y }: Place) => things.reduce((sum, { box, weight }) =>
    sum + weight * overlap(box, { left: x, top: y, right: x + size.width, bottom: y + size.height }), 0);
  const places = ys.flatMap((y) => xs.map((x) => ({ x, y }))).map((place, corner) => ({ ...place, corner }));
  const best = places.reduce((least, place) => (cost(place) < cost(least) ? place : least));
  const same = now === null ? undefined : places[now];
  return same && cost(same) <= cost(best) + WORTH_MOVING ? same : best;
}
