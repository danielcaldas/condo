/** Which windows are open, which is in front, and where they are. */
import { windows } from '../windows/index.ts';
import type { WindowDef, WindowId } from '../windows/types.ts';

export interface Place { x: number; y: number }
export interface Viewport { width: number; height: number }

export interface Desk {
  /** In opening order, which is also the order of the Tab key. */
  open: readonly WindowId[];
  /** Back to front. */
  stack: readonly WindowId[];
  /** Kept after closing. */
  places: Partial<Record<WindowId, Place>>;
  /** Moved by the player, so they always open where they were left. */
  moved: readonly WindowId[];
}

export type DeskAction =
  | { type: 'open'; id: WindowId; place: Place }
  | { type: 'raise' | 'close'; id: WindowId }
  | { type: 'move'; id: WindowId; place: Place };

export const emptyDesk: Desk = { open: [], stack: [], places: {}, moved: [] };

/** Free for windows. The frame needs the rest: the top bar, and at the bottom the computer and the row of notices. */
const EDGE = { top: 88, bottom: 168, side: 16 };
/** What a notice of the page takes from the windows, over the row of the game's own notices. See .page-notice. */
export const PAGE_NOTICE = 52;
const GAP = 8;
/** Room for the title bar and at least one row. */
const MIN_HEIGHT = 180;
/** As much of a title bar as it takes to read it and click it. */
const ROOF = 46;
/** The icon and the name on it. Hiding them costs more than any step down. */
const NAME = { width: 200, weight: 60 };
/** How far down a window may open to leave the titles under it in sight. Any lower, it would be too short. */
const STEPS = [0, ROOF, 2 * ROOF];

export function deskReducer(desk: Desk, action: DeskAction): Desk {
  const { id } = action;
  const without = (ids: readonly WindowId[]) => ids.filter((other) => other !== id);
  switch (action.type) {
    case 'open':
      return {
        open: desk.open.includes(id) ? desk.open : [...desk.open, id],
        stack: [...without(desk.stack), id],
        places: desk.open.includes(id) ? desk.places : { ...desk.places, [id]: action.place },
        moved: desk.moved,
      };
    case 'raise':
      return desk.stack.at(-1) === id ? desk : { ...desk, stack: [...without(desk.stack), id] };
    case 'close':
      return desk.open.includes(id) ? { ...desk, open: without(desk.open), stack: without(desk.stack) } : desk;
    case 'move':
      return { ...desk, places: { ...desk.places, [id]: action.place }, moved: [...without(desk.moved), id] };
  }
}

/** A window ends above the notices, so that no row is out of sight. The lower it is, the shorter. */
export function maxHeight(def: Pick<WindowDef, 'height'>, viewport: Viewport, y = EDGE.top): number {
  return Math.min(def.height, viewport.height - EDGE.bottom - y);
}

const shared = (from: number, to: number, otherFrom: number, otherTo: number) => Math.max(0, Math.min(to, otherTo) - Math.max(from, otherFrom));

/**
 * Where it hides the least of the open windows: first of all their names, then the one in use. Among places as
 * good as each other, the nearest to where it was last time, or to where it likes to start.
 */
export function startPlace(def: WindowDef, viewport: Viewport, desk: Desk): Place {
  const before = desk.places[def.id];
  if (before && desk.moved.includes(def.id)) return before;
  const last = Math.max(EDGE.side, viewport.width - def.width - EDGE.side);
  const tallest = maxHeight(def, viewport);
  const wanted = before ?? {
    x: Math.round(EDGE.side + def.start.x * (last - EDGE.side)),
    y: Math.round(EDGE.top + def.start.y * (viewport.height - EDGE.top - EDGE.bottom - tallest)),
  };
  const others = desk.open.filter((id) => id !== def.id).map((id) => {
    const other = windows.find((each) => each.id === id)!;
    const { x, y } = clampPlace(desk.places[id]!, other, viewport);
    return { left: x, right: x + other.width, top: y, bottom: y + maxHeight(other, viewport, y), front: desk.stack.at(-1) === id };
  });

  /** In square pixels, some of which count more than others. */
  function cost({ x, y }: Place): number {
    const height = maxHeight(def, viewport, y);
    const hidden = others.reduce((sum, { left, right, top, bottom, front }) => {
      const width = shared(x, x + def.width, left, right);
      const name = shared(x, x + def.width, left, left + NAME.width);
      const roof = shared(y, y + height, top, top + ROOF);
      return sum + width * shared(y, y + height, top, bottom) * (front ? 2 : 1) + roof * (width * 4 + name * NAME.weight);
    }, 0);
    return hidden + def.width * (tallest - height) * 3 + Math.abs(x - wanted.x) + Math.abs(y - wanted.y);
  }

  const xs = [wanted.x, EDGE.side, last, ...others.flatMap(({ left, right }) => [left - GAP - def.width, right + GAP])]
    .filter((x) => x >= EDGE.side && x <= last);
  const ys = [wanted.y, ...STEPS.map((step) => EDGE.top + step)];
  return ys.flatMap((y) => xs.map((x) => ({ x, y }))).reduce((best, place) => (cost(place) < cost(best) ? place : best));
}

/** The title bar never goes behind the top bar, the notices or the computer, which stay in front of windows. */
export function clampPlace(place: Place, def: Pick<WindowDef, 'width'>, viewport: Viewport): Place {
  const within = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
  return {
    x: within(place.x, 0, viewport.width - def.width),
    y: within(place.y, EDGE.top, viewport.height - EDGE.bottom - MIN_HEIGHT),
  };
}
