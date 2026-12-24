/** Which windows are open, which is in front, and where they are. */
import type { WindowDef, WindowId } from '../windows/types.ts';

export interface Place { x: number; y: number }
export interface Viewport { width: number; height: number }

export interface Desk {
  /** In opening order, which is also the order of the Tab key. */
  open: readonly WindowId[];
  /** Back to front. */
  stack: readonly WindowId[];
  /** Kept after closing, so a window opens where it was left. */
  places: Partial<Record<WindowId, Place>>;
}

export type DeskAction =
  | { type: 'open'; id: WindowId; place: Place }
  | { type: 'raise' | 'close'; id: WindowId }
  | { type: 'move'; id: WindowId; place: Place };

export const emptyDesk: Desk = { open: [], stack: [], places: {} };

/** Free for windows: the bars of the frame need the rest. */
const EDGE = { top: 96, bottom: 122, side: 24 };
/** Room for the title bar and at least one row. */
const MIN_HEIGHT = 180;
const CASCADE = 36;

export function deskReducer(desk: Desk, action: DeskAction): Desk {
  const { id } = action;
  const without = (ids: readonly WindowId[]) => ids.filter((other) => other !== id);
  switch (action.type) {
    case 'open':
      return {
        open: desk.open.includes(id) ? desk.open : [...desk.open, id],
        stack: [...without(desk.stack), id],
        places: { ...desk.places, [id]: desk.places[id] ?? action.place },
      };
    case 'raise':
      return desk.stack.at(-1) === id ? desk : { ...desk, stack: [...without(desk.stack), id] };
    case 'close':
      return desk.open.includes(id) ? { ...desk, open: without(desk.open), stack: without(desk.stack) } : desk;
    case 'move':
      return { ...desk, places: { ...desk.places, [id]: action.place } };
  }
}

/** A window ends above the computer, so that no row is out of sight. The lower it is, the shorter. */
export function maxHeight(def: Pick<WindowDef, 'height'>, viewport: Viewport, y = EDGE.top): number {
  return Math.min(def.height, viewport.height - EDGE.bottom - y);
}

/** Steps aside when another window already starts there. */
export function startPlace(def: WindowDef, viewport: Viewport, desk: Desk): Place {
  const free = {
    x: Math.max(0, viewport.width - def.width - 2 * EDGE.side),
    y: viewport.height - EDGE.top - EDGE.bottom - maxHeight(def, viewport),
  };
  let place = { x: Math.round(EDGE.side + def.start.x * free.x), y: Math.round(EDGE.top + def.start.y * free.y) };
  const taken = (at: Place) => desk.open.some((id) => {
    const other = desk.places[id];
    return other && Math.abs(other.x - at.x) < CASCADE && Math.abs(other.y - at.y) < CASCADE;
  });
  while (taken(place)) place = { x: place.x + CASCADE, y: place.y + CASCADE };
  return clampPlace(place, def, viewport);
}

/** The title bar never goes behind the top bar or the computer, which stay in front of windows. */
export function clampPlace(place: Place, def: Pick<WindowDef, 'width'>, viewport: Viewport): Place {
  const within = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
  return {
    x: within(place.x, 0, viewport.width - def.width),
    y: within(place.y, EDGE.top - 12, viewport.height - EDGE.bottom - MIN_HEIGHT),
  };
}
