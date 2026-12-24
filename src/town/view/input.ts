// Turns mouse, trackpad and keyboard events on the map into camera moves, clicks and pointer positions.
import type { Point } from './iso.ts';
import type { Motion } from './motion.ts';

/** View pixels a pointer may shake during a click. */
export const DRAG_START = 5;
/** Zoom of one key press or one notch of a mouse wheel. */
const ZOOM_STEP = 1.25;
/** Milliseconds without wheel events after which the next one may come from another device. */
const WHEEL_PAUSE = 250;

export interface MapListener {
  click(point: Point): void;
  /** Where the pointer rests, or null while it is elsewhere or dragging. */
  hover(point: Point | null): void;
  /** The map is held and moves with the pointer. */
  dragging(active: boolean): void;
}

const ARROWS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

type Scroll = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'timeStamp'>;
export type WheelMeaning = { kind: 'pan'; x: number; y: number } | { kind: 'zoom'; factor: number; smooth: boolean };

/**
 * On a Mac two fingers on the trackpad slide the map and a pinch zooms, as in other map apps; a mouse
 * wheel zooms. Browsers report all of them as wheel events and do not say which device it was, so
 * the first event of a gesture decides: a trackpad starts softly, a wheel jumps a whole notch.
 */
export function wheelReader(): (event: Scroll) => WheelMeaning {
  let last = -Infinity;
  let wheel = false;
  return ({ deltaX, deltaY, deltaMode, ctrlKey, timeStamp }) => {
    // Lines and pages, as Firefox reports for a mouse.
    const pixels = deltaMode === 0 ? 1 : deltaMode === 1 ? 33 : 400;
    const [x, y] = [deltaX * pixels, deltaY * pixels];
    // A pinch arrives as a wheel with ctrl held.
    if (ctrlKey) return { kind: 'zoom', factor: Math.exp(-Math.max(-30, Math.min(30, y)) / 100), smooth: Math.abs(y) > 30 };
    if (timeStamp - last > WHEEL_PAUSE) {
      // Chrome on a Mac reports a slow notch of a mouse wheel as exactly this many pixels.
      const macNotch = y !== 0 && Math.abs(y) % 4.000244140625 === 0;
      wheel = x === 0 && (deltaMode !== 0 || macNotch || Math.abs(y) >= 50);
    }
    last = timeStamp;
    if (!wheel || x !== 0) return { kind: 'pan', x, y };
    const notches = Math.sign(y) * Math.max(0.25, Math.min(1, Math.abs(y) / 100));
    return { kind: 'zoom', factor: ZOOM_STEP ** -notches, smooth: true };
  };
}

/** Starts listening; the returned function stops. */
export function listenToMap(canvas: HTMLCanvasElement, motion: Motion, listener: MapListener): () => void {
  const listening = new AbortController();
  const { signal } = listening;
  const pointIn = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  };
  const middle = (): Point => ({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });

  let press: { pointer: number; at: Point; dragging: boolean } | null = null;
  const letGo = (time: number): void => {
    if (press?.dragging) {
      motion.release(time);
      listener.dragging(false);
    }
    press = null;
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || press) return;
    press = { pointer: event.pointerId, at: pointIn(event), dragging: false };
    motion.grab();
    canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    const at = pointIn(event);
    if (!press) {
      listener.hover(at);
      return;
    }
    if (event.pointerId !== press.pointer) return;
    const [dx, dy] = [at.x - press.at.x, at.y - press.at.y];
    if (!press.dragging) {
      if (Math.hypot(dx, dy) < DRAG_START) return;
      press.dragging = true;
      listener.hover(null);
      listener.dragging(true);
    }
    motion.drag(dx, dy, event.timeStamp);
    press.at = at;
  }, { signal });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId !== press?.pointer) return;
    const at = pointIn(event);
    const clicked = !press.dragging;
    letGo(event.timeStamp);
    if (clicked) listener.click(at);
    listener.hover(at);
  }, { signal });
  // Taken away by the browser, not let go by the player: the map stops, as after a long rest.
  canvas.addEventListener('pointercancel', (event) => {
    if (event.pointerId === press?.pointer) letGo(Infinity);
  }, { signal });
  canvas.addEventListener('pointerleave', () => { if (!press) listener.hover(null); }, { signal });

  const readWheel = wheelReader();
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const meaning = readWheel(event);
    if (meaning.kind === 'pan') motion.scroll(meaning.x, meaning.y);
    else motion.zoomBy(meaning.factor, pointIn(event), meaning.smooth);
  }, { signal, passive: false });
  // Safari reports a pinch in events of its own, with the scale since the pinch began.
  let scale = 1;
  const onPinch = (event: Event): void => {
    event.preventDefault();
    const pinch = event as Event & { scale: number; clientX: number; clientY: number };
    if (event.type === 'gesturechange') motion.zoomBy(pinch.scale / scale, pointIn(pinch), false);
    scale = pinch.scale;
  };
  for (const type of ['gesturestart', 'gesturechange']) canvas.addEventListener(type, onPinch, { signal, passive: false });

  const held = new Set<string>();
  const steer = (): void => {
    let [x, y] = [0, 0];
    for (const key of held) {
      x += ARROWS[key]![0];
      y += ARROWS[key]![1];
    }
    motion.steer(x, y);
  };
  const dropKeys = (): void => {
    held.clear();
    steer();
  };
  canvas.addEventListener('keydown', (event) => {
    // Shortcuts of the browser stay its own. A Mac also never reports a key let go while cmd is down.
    if (event.metaKey || event.ctrlKey || event.altKey) {
      dropKeys();
      return;
    }
    if (ARROWS[event.key]) {
      held.add(event.key);
      steer();
    } else if (event.key === '+' || event.key === '=') motion.zoomBy(ZOOM_STEP, middle(), true);
    else if (event.key === '-' || event.key === '_') motion.zoomBy(1 / ZOOM_STEP, middle(), true);
    else return;
    event.preventDefault();
  }, { signal });
  canvas.addEventListener('keyup', ({ key }) => { if (held.delete(key)) steer(); }, { signal });
  canvas.addEventListener('blur', dropKeys, { signal });

  return () => listening.abort();
}
