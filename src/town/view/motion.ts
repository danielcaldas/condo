// How the camera moves over time: dragging, coasting, keys, smooth zoom and gliding to a place.
// Pure: the caller passes the time, so it can be tested without a browser.
import { STREET_ZOOM, zoomAround, type Camera, type Limits } from './camera.ts';
import type { Point } from './iso.ts';

/** Seconds in which a coasting map loses most of its speed. */
const COAST = 0.22;
const KEY_EASE = 0.09;
const ZOOM_EASE = 0.07;
/** View pixels per second. */
const KEY_SPEED = 900;
const TOP_SPEED = 3500;
const STOPPED = 6;
/** A tap on an arrow key moves the map this far, in view pixels. */
const KEY_STEP = 40;
/** Milliseconds: a pointer that rested this long before letting go does not throw the map. */
const REST = 70;
/** Milliseconds over which the speed of a drag is averaged. */
const SPEED_MEMORY = 35;

export interface Motion {
  readonly camera: Camera;
  /** Call when the view size, the screen or the open districts change. */
  setLimits(limits: Limits): void;
  /**
   * Takes other limits until the player moves or zooms, and then `after` again. The camera never jumps for either:
   * what they do not allow goes away gliding.
   */
  borrow(within: Limits, after: Limits): void;
  /** With reduced motion nothing coasts, eases or glides. */
  setStill(still: boolean): void;
  jump(camera: Camera): void;
  /** The pointer went down: the map stops under it. */
  grab(): void;
  /** View pixels the pointer moved, and when, in milliseconds. */
  drag(dx: number, dy: number, time: number): void;
  /** Throws the map, unless the pointer rested. `Infinity` stops it for certain. */
  release(time: number): void;
  /** Moves the view itself by view pixels, as scrolling does. */
  scroll(dx: number, dy: number): void;
  /** Zooms by `factor` around a view point. */
  zoomBy(factor: number, around: Point, smooth: boolean): void;
  /** Direction of the arrow keys held, each part -1, 0 or 1. */
  steer(x: number, y: number): void;
  /** Goes to a world point, close enough to see the street. `off`: view pixels from the middle of the view to where it shall be. */
  focus(target: Point, off?: Point): void;
  /** Goes to exactly this camera, as far as the limits allow. */
  show(camera: Camera): void;
  /** Advances by seconds. Returns whether the camera moved since the last step, for whatever reason. */
  step(seconds: number): boolean;
}

/** Speeds up and slows down again, from 0 to 1. */
const eased = (share: number): number => share * share * (3 - 2 * share);
const secondsFor = (from: Camera, to: Camera): number =>
  Math.min(0.35 + (Math.hypot(to.x - from.x, to.y - from.y) * from.zoom) / 3000, 0.9);

export function createMotion(start: Camera, firstLimits: Limits): Motion {
  let limits = firstLimits;
  /** What the player's next move brings back, while other limits are borrowed. */
  let after: Limits | null = null;
  /** Within the limits. Everything moves this one. */
  let camera = limits.settle(start);
  /** What is still shown beyond it, after the limits changed under the camera, going away smoothly. */
  let slack: (Camera & { elapsed: number; seconds: number }) | null = null;
  let last: Camera | null = null;
  let still = false;
  /** Of the view over the town, in view pixels per second. */
  let speed: Point = { x: 0, y: 0 };
  let steering: Point = { x: 0, y: 0 };
  let dragTime: number | null = null;
  let zooming: { to: number; around: Point } | null = null;
  let glide: { from: Camera; to: Camera; elapsed: number; seconds: number } | null = null;

  const shown = (): Camera => {
    if (!slack) return camera;
    const left = 1 - eased(slack.elapsed / slack.seconds);
    return { x: camera.x + slack.x * left, y: camera.y + slack.y * left, zoom: camera.zoom * slack.zoom ** left };
  };
  /** Takes up limits without changing what is shown. */
  const loosen = (next: Limits): void => {
    const from = shown();
    limits = next;
    camera = limits.settle(from);
    const beyond = { x: from.x - camera.x, y: from.y - camera.y, zoom: from.zoom / camera.zoom };
    const within = beyond.x === 0 && beyond.y === 0 && beyond.zoom === 1;
    slack = still || within ? null : { ...beyond, elapsed: 0, seconds: secondsFor(from, camera) };
  };
  const giveBack = (): void => {
    if (!after) return;
    const usual = after;
    after = null;
    loosen(usual);
  };
  const moveBy = (dx: number, dy: number): void => {
    camera = limits.settle({ ...camera, x: camera.x + dx / camera.zoom, y: camera.y + dy / camera.zoom });
  };
  const stop = (): void => {
    speed = { x: 0, y: 0 };
    zooming = null;
    glide = null;
  };
  const zoomTo = (zoom: number, around: Point): void => {
    camera = limits.settle(zoomAround(camera, limits.view, around, zoom));
  };
  const allowed = (zoom: number): number => Math.min(Math.max(zoom, limits.minZoom), limits.maxZoom);

  const show = (wanted: Camera): void => {
    stop();
    const to = limits.settle(wanted);
    if (still) {
      camera = to;
      slack = null;
      return;
    }
    const from = shown();
    loosen(limits);
    glide = { from: camera, to, elapsed: 0, seconds: secondsFor(from, to) };
    // In step with the glide, so that together they go straight from what is shown to the new place.
    if (slack) Object.assign(slack, { elapsed: 0, seconds: glide.seconds });
  };

  const coast = (seconds: number): void => {
    const steered = steering.x !== 0 || steering.y !== 0;
    const length = Math.hypot(steering.x, steering.y) || 1;
    const goal = { x: (steering.x / length) * KEY_SPEED, y: (steering.y / length) * KEY_SPEED };
    if (still) {
      if (steered) moveBy(goal.x * seconds, goal.y * seconds);
      return;
    }
    if (!steered && Math.hypot(speed.x, speed.y) < STOPPED) {
      speed = { x: 0, y: 0 };
      return;
    }
    // Exact for any frame length, so a slow frame does not change where the map ends up.
    const ease = steered ? KEY_EASE : COAST;
    const left = Math.exp(-seconds / ease);
    const travel = (from: number, to: number): number => to * seconds + (from - to) * ease * (1 - left);
    moveBy(travel(speed.x, goal.x), travel(speed.y, goal.y));
    speed = { x: goal.x + (speed.x - goal.x) * left, y: goal.y + (speed.y - goal.y) * left };
  };

  return {
    get camera() { return shown(); },
    setLimits(next) {
      camera = next.settle(shown());
      limits = next;
      after = null;
      slack = null;
    },
    borrow(within, usual) {
      loosen(within);
      after = usual;
    },
    setStill(next) {
      still = next;
    },
    jump(to) {
      stop();
      camera = limits.settle(to);
      slack = null;
    },
    grab() {
      stop();
      dragTime = null;
    },
    drag(dx, dy, time) {
      giveBack();
      moveBy(-dx, -dy);
      if (dragTime !== null) {
        const passed = Math.max(time - dragTime, 1);
        const weight = 1 - Math.exp(-passed / SPEED_MEMORY);
        speed.x += ((-dx / passed) * 1000 - speed.x) * weight;
        speed.y += ((-dy / passed) * 1000 - speed.y) * weight;
      }
      dragTime = time;
    },
    release(time) {
      const thrown = Math.hypot(speed.x, speed.y);
      if (still || dragTime === null || time - dragTime > REST) speed = { x: 0, y: 0 };
      else if (thrown > TOP_SPEED) speed = { x: (speed.x / thrown) * TOP_SPEED, y: (speed.y / thrown) * TOP_SPEED };
      dragTime = null;
    },
    scroll(dx, dy) {
      giveBack();
      stop();
      moveBy(dx, dy);
    },
    zoomBy(factor, around, smooth) {
      giveBack();
      const to = allowed((zooming?.to ?? camera.zoom) * factor);
      stop();
      if (smooth && !still) zooming = { to, around };
      else zoomTo(to, around);
    },
    steer(x, y) {
      const pressed = (x !== 0 && x !== steering.x) || (y !== 0 && y !== steering.y);
      if (pressed) {
        giveBack();
        glide = null;
        // Enough to notice when the key is let go before the next frame.
        const [dx, dy] = [x === steering.x ? 0 : x, y === steering.y ? 0 : y];
        if (still) moveBy(dx * KEY_STEP, dy * KEY_STEP);
        else speed = { x: speed.x + (dx * KEY_STEP) / COAST, y: speed.y + (dy * KEY_STEP) / COAST };
      }
      steering = { x, y };
    },
    focus(target, off = { x: 0, y: 0 }) {
      // From far away the camera also comes closer: the whole town fills the view, so moving alone shows nothing.
      const zoom = allowed(Math.max(camera.zoom, STREET_ZOOM));
      show({ x: target.x - off.x / zoom, y: target.y - off.y / zoom, zoom });
    },
    show,
    step(seconds) {
      if (slack) {
        slack.elapsed += seconds;
        if (still || slack.elapsed >= slack.seconds) slack = null;
      }
      if (glide && still) {
        camera = limits.settle(glide.to);
        glide = null;
      }
      if (glide) {
        glide.elapsed += seconds;
        const { from, to } = glide;
        const t = Math.min(glide.elapsed / glide.seconds, 1);
        const share = eased(t);
        camera = limits.settle({
          x: from.x + (to.x - from.x) * share,
          y: from.y + (to.y - from.y) * share,
          zoom: from.zoom * (to.zoom / from.zoom) ** share,
        });
        if (t === 1) glide = null;
      } else if (dragTime === null) {
        coast(seconds);
      }
      if (zooming) {
        const { to, around } = zooming;
        const closer = still ? to : to * (camera.zoom / to) ** Math.exp(-seconds / ZOOM_EASE);
        const done = Math.abs(closer / to - 1) < 0.001;
        zoomTo(done ? to : closer, around);
        if (done) zooming = null;
      }
      const now = shown();
      const moved = last === null || last.x !== now.x || last.y !== now.y || last.zoom !== now.zoom;
      last = now;
      return moved;
    },
  };
}
