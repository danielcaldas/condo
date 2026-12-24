// Camera mathematics. Pure: no events, no PixiJS.
//
// World points are the projected pixels of iso.ts. View points are CSS pixels from the top left of the
// map. `zoom` is CSS pixels per world pixel.
import { TOWN } from '../../config/balance.ts';
import type { District } from '../../contracts/types.ts';
import type { Box } from '../../contracts/view.ts';
import { project, unproject, type Point } from './iso.ts';

export type { Box };

/** `x`, `y`: the world point in the middle of the view. */
export interface Camera { x: number; y: number; zoom: number }
export interface View { width: number; height: number }

/** A street fills the view, with its houses still easy to read. */
export const STREET_ZOOM = 0.45;
/** World pixels shown past the outermost streets; also room for the tall buildings at the top. */
const EDGE = 256;
/** View pixels kept around framed places: room for a pin above them, and for their own size. */
const AROUND = { top: 84, side: 50, bottom: 36 };

export function toWorld({ x, y, zoom }: Camera, view: View, point: Point): Point {
  return { x: x + (point.x - view.width / 2) / zoom, y: y + (point.y - view.height / 2) / zoom };
}

export function toView({ x, y, zoom }: Camera, view: View, point: Point): Point {
  return { x: (point.x - x) * zoom + view.width / 2, y: (point.y - y) * zoom + view.height / 2 };
}

export function visibleBox(camera: Camera, view: View): Box {
  const { x: left, y: top } = toWorld(camera, view, { x: 0, y: 0 });
  return { left, top, right: left + view.width / camera.zoom, bottom: top + view.height / camera.zoom };
}

/** Changes the zoom so that whatever is under `point` stays under it. */
export function zoomAround(camera: Camera, view: View, point: Point, zoom: number): Camera {
  const fixed = toWorld(camera, view, point);
  return {
    x: fixed.x - (point.x - view.width / 2) / zoom,
    y: fixed.y - (point.y - view.height / 2) / zoom,
    zoom,
  };
}

/** Where the middle of a framed place may be, for all of it to show in `free`. */
export function roomIn(free: Box): Box {
  return {
    left: free.left + AROUND.side, right: free.right - AROUND.side, top: free.top + AROUND.top, bottom: free.bottom - AROUND.bottom,
  };
}

/** The closest camera, up to the street, that shows all of these world points inside `room`, a part of the view. */
export function cameraShowing(points: readonly Point[], view: View, room: Box): Camera {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // The 1s keep a single point, or no room at all, from dividing by zero or turning the map around.
  const zoom = Math.min(
    STREET_ZOOM,
    Math.max(1, room.right - room.left) / Math.max(1, right - left),
    Math.max(1, room.bottom - room.top) / Math.max(1, bottom - top),
  );
  return {
    x: (left + right) / 2 - ((room.left + room.right) / 2 - view.width / 2) / zoom,
    y: (top + bottom) / 2 - ((room.top + room.bottom) / 2 - view.height / 2) / zoom,
    zoom,
  };
}

/** What the camera may do for a view size, a screen and the open districts. */
export interface Limits {
  view: View;
  minZoom: number;
  maxZoom: number;
  /** The nearest camera allowed. */
  settle(camera: Camera): Camera;
}

/**
 * `pixelRatio`: screen pixels per CSS pixel. The art is sharpest at one screen pixel per world pixel.
 * With something in front of the map, `free` is the part that still shows: the rules are then about that part.
 */
export function cameraLimits(
  view: View, pixelRatio: number, districts: readonly District[],
  free: Box = { left: 0, top: 0, right: view.width, bottom: view.height },
): Limits {
  const [width, height] = [free.right - free.left, free.bottom - free.top];
  const box = townBox(districts);
  const maxZoom = 1 / pixelRatio;
  const whole = Math.min(width / (box.right - box.left), height / (box.bottom - box.top));
  const minZoom = Math.min(whole, STREET_ZOOM, maxZoom);

  const settle = (camera: Camera): Camera => {
    const zoom = clamp(camera.zoom, minZoom, maxZoom);
    /** From the middle of the view to the middle of the free part. */
    const off = {
      x: ((free.left + free.right - view.width) / 2) / zoom, y: ((free.top + free.bottom - view.height) / 2) / zoom,
    };
    let middle: Point = { x: camera.x + off.x, y: camera.y + off.y };
    // Two rules: show little beyond the town, and stay over an open district. Taking turns finds a
    // place that suits both; the second always holds.
    for (let turn = 0; turn < 4; turn += 1) {
      middle = {
        x: between(middle.x, box.left, box.right, width / zoom),
        y: between(middle.y, box.top, box.bottom, height / zoom),
      };
      middle = nearestOpenGround(middle, districts);
    }
    return { x: middle.x - off.x, y: middle.y - off.y, zoom };
  };
  return { view, minZoom, maxZoom, settle };
}

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

/** Keeps a view of length `shown` inside, or centred when it is longer than the town. */
function between(middle: number, low: number, high: number, shown: number): number {
  if (shown >= high - low) return (low + high) / 2;
  return clamp(middle, low + shown / 2, high - shown / 2);
}

function townBox(districts: readonly District[]): Box {
  const size = TOWN.districtTiles;
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const { origin: { x, y } } of districts) {
    box.left = Math.min(box.left, project(x, y + size).x - EDGE);
    box.right = Math.max(box.right, project(x + size, y).x + EDGE);
    box.top = Math.min(box.top, project(x, y).y - EDGE);
    box.bottom = Math.max(box.bottom, project(x + size, y + size).y + EDGE);
  }
  return box;
}

function nearestOpenGround(point: Point, districts: readonly District[]): Point {
  const ground = unproject(point);
  let nearest = point;
  let shortest = Infinity;
  for (const { origin } of districts) {
    const x = clamp(ground.x, origin.x, origin.x + TOWN.districtTiles);
    const y = clamp(ground.y, origin.y, origin.y + TOWN.districtTiles);
    if (x === ground.x && y === ground.y) return point;
    const candidate = project(x, y);
    const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
    if (distance < shortest) [nearest, shortest] = [candidate, distance];
  }
  return nearest;
}
