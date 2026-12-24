// Camera mathematics. Pure: no events, no PixiJS.
//
// World points are the projected pixels of iso.ts. View points are CSS pixels from the top left of the
// map. `zoom` is CSS pixels per world pixel.
import { TOWN } from '../../config/balance.ts';
import type { District } from '../../contracts/types.ts';
import { project, unproject, type Point } from './iso.ts';

/** `x`, `y`: the world point in the middle of the view. */
export interface Camera { x: number; y: number; zoom: number }
export interface View { width: number; height: number }
export interface Box { left: number; top: number; right: number; bottom: number }

/** A street fills the view, with its houses still easy to read. */
export const STREET_ZOOM = 0.45;
/** World pixels shown past the outermost streets; also room for the tall buildings at the top. */
const EDGE = 256;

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

/** What the camera may do for a view size, a screen and the open districts. */
export interface Limits {
  view: View;
  minZoom: number;
  maxZoom: number;
  /** The nearest camera allowed. */
  settle(camera: Camera): Camera;
}

/** `pixelRatio`: screen pixels per CSS pixel. The art is sharpest at one screen pixel per world pixel. */
export function cameraLimits(view: View, pixelRatio: number, districts: readonly District[]): Limits {
  const box = townBox(districts);
  const maxZoom = 1 / pixelRatio;
  const whole = Math.min(view.width / (box.right - box.left), view.height / (box.bottom - box.top));
  const minZoom = Math.min(whole, STREET_ZOOM, maxZoom);

  const settle = (camera: Camera): Camera => {
    const zoom = clamp(camera.zoom, minZoom, maxZoom);
    let middle: Point = camera;
    // Two rules: show little beyond the town, and stay over an open district. Taking turns finds a
    // place that suits both; the second always holds.
    for (let turn = 0; turn < 4; turn += 1) {
      middle = {
        x: between(middle.x, box.left, box.right, view.width / zoom),
        y: between(middle.y, box.top, box.bottom, view.height / zoom),
      };
      middle = nearestOpenGround(middle, districts);
    }
    return { x: middle.x, y: middle.y, zoom };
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
