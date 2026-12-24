// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { listenToMap, wheelReader } from './input.ts';
import type { Motion } from './motion.ts';

const scroll = (deltaY: number, timeStamp: number, more: object = {}) => ({ deltaX: 0, deltaY, deltaMode: 0, ctrlKey: false, timeStamp, ...more });

describe('reading the wheel', () => {
  it('zooms with a mouse wheel: up is closer', () => {
    for (const [first, more] of [[-100, {}], [-3, { deltaMode: 1 }], [-4.000244140625, {}], [-120, {}]] as const) {
      const meaning = wheelReader()(scroll(first, 0, more));
      expect(meaning.kind).toBe('zoom');
      if (meaning.kind === 'zoom') expect(meaning.factor).toBeGreaterThan(1);
    }
    expect(wheelReader()(scroll(100, 0))).toEqual({ kind: 'zoom', factor: 0.8, smooth: true });
  });

  it('slides with two fingers, for the whole gesture however fast it gets', () => {
    const read = wheelReader();
    expect(read(scroll(2, 0, { deltaX: -1 }))).toEqual({ kind: 'pan', x: -1, y: 2 });
    expect(read(scroll(180, 16))).toEqual({ kind: 'pan', x: 0, y: 180 });
    expect(read(scroll(100, 200))).toEqual({ kind: 'pan', x: 0, y: 100 });
    // After a pause another device may be in use.
    expect(read(scroll(100, 900)).kind).toBe('zoom');
  });

  it('zooms with a pinch, at once and in proportion', () => {
    const meaning = wheelReader()(scroll(-10, 0, { ctrlKey: true }));
    expect(meaning).toEqual({ kind: 'zoom', factor: Math.exp(0.1), smooth: false });
  });
});

describe('listening to the map', () => {
  const calls: string[] = [];
  const log = (name: string) => (...values: unknown[]): void => { calls.push([name, ...values.map((value) => JSON.stringify(value))].join(' ')); };
  const motion = Object.fromEntries(['grab', 'drag', 'release', 'scroll', 'zoomBy', 'steer'].map((name) => [name, log(name)])) as unknown as Motion;
  let canvas: HTMLCanvasElement;
  let stop: () => void;
  const pointer = (type: string, clientX: number, clientY: number, more: object = {}): void => {
    canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, button: 0, clientX, clientY, ...more }));
  };
  const key = (type: string, name: string, more: object = {}): boolean => canvas.dispatchEvent(new KeyboardEvent(type, { key: name, cancelable: true, ...more }));
  const said = (name: string): string[] => calls.filter((call) => call.startsWith(name));

  beforeEach(() => {
    calls.length = 0;
    canvas = document.createElement('canvas');
    canvas.setPointerCapture = () => {};
    // The map does not start at the corner of the page.
    canvas.getBoundingClientRect = () => ({ left: 100, top: 50 }) as DOMRect;
    stop = listenToMap(canvas, motion, { click: log('click'), hover: log('hover'), dragging: log('dragging') });
  });

  it('takes a press that shakes a little for a click', () => {
    pointer('pointerdown', 300, 250);
    pointer('pointermove', 303, 252);
    pointer('pointerup', 303, 252);
    expect(said('click')).toEqual(['click {"x":203,"y":202}']);
    expect(said('drag')).toEqual([]);
  });

  it('takes a longer way for a drag, without a click, even when it ends where it began', () => {
    pointer('pointerdown', 300, 250);
    pointer('pointermove', 304, 250);
    pointer('pointermove', 312, 247);
    pointer('pointermove', 300, 250);
    pointer('pointerup', 300, 250);
    expect(said('click')).toEqual([]);
    // Nothing of the way is lost to the threshold.
    expect(said('drag ').map((call) => call.split(' ').slice(1, 3))).toEqual([['12', '-3'], ['-12', '3']]);
    expect(said('dragging')).toEqual(['dragging true', 'dragging false']);
    expect(said('release')).toHaveLength(1);
  });

  it('ignores other buttons and other pointers', () => {
    pointer('pointerdown', 300, 250, { button: 2 });
    pointer('pointerup', 300, 250, { button: 2 });
    pointer('pointerdown', 300, 250);
    pointer('pointermove', 400, 250, { pointerId: 2 });
    pointer('pointerup', 400, 250, { pointerId: 2 });
    expect([...said('click'), ...said('drag')]).toEqual([]);
  });

  it('gives up a cancelled press', () => {
    pointer('pointerdown', 300, 250);
    pointer('pointercancel', 300, 250);
    pointer('pointerup', 300, 250);
    expect(said('click')).toEqual([]);
  });

  it('reports where the pointer rests, and that it left', () => {
    pointer('pointermove', 150, 60);
    pointer('pointerleave', 0, 0);
    expect(calls).toEqual(['hover {"x":50,"y":10}', 'hover null']);
  });

  it('steers with the arrows held together, and lets go with each', () => {
    key('keydown', 'ArrowRight');
    key('keydown', 'ArrowUp');
    key('keyup', 'ArrowRight');
    canvas.dispatchEvent(new Event('blur'));
    expect(calls).toEqual(['steer 1 0', 'steer 1 -1', 'steer 0 -1', 'steer 0 0']);
  });

  it('zooms with + and - around the middle, and leaves the browser its shortcuts', () => {
    Object.defineProperties(canvas, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    expect(key('keydown', '+')).toBe(false);
    key('keydown', '-');
    expect(said('zoomBy')).toEqual(['zoomBy 1.25 {"x":400,"y":300} true', 'zoomBy 0.8 {"x":400,"y":300} true']);
    calls.length = 0;
    expect(key('keydown', '+', { metaKey: true })).toBe(true);
    expect(key('keydown', 'Tab')).toBe(true);
    expect(said('zoomBy')).toEqual([]);
  });

  it('keeps the page from scrolling, and zooms around the pointer', () => {
    const event = new WheelEvent('wheel', { deltaY: 100, clientX: 300, clientY: 250, cancelable: true });
    canvas.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(calls).toEqual(['zoomBy 0.8 {"x":200,"y":200} true']);
  });

  it('hears nothing once stopped', () => {
    stop();
    pointer('pointerdown', 300, 250);
    pointer('pointerup', 300, 250);
    key('keydown', 'ArrowUp');
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }));
    canvas.dispatchEvent(new Event('blur'));
    expect(calls).toEqual([]);
  });
});
