import { describe, expect, it } from 'vitest';
import { windows } from '../windows/index.ts';
import type { WindowDef } from '../windows/types.ts';
import { clampPlace, type Desk, deskReducer, emptyDesk, maxHeight, startPlace } from './desk.ts';

const small = { width: 1280, height: 720 };

describe('starting places', () => {
  it.each(windows.map((def) => [def.id, def] as const))('keeps %s clear of the bars at 1280 by 720', (_, def) => {
    const { x, y } = startPlace(def, small, emptyDesk);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + def.width).toBeLessThanOrEqual(1280);
    // The plaques end 76 px from the top; the computer starts 111 px from the bottom.
    expect(y).toBeGreaterThan(76);
    expect(y + maxHeight(def, small)).toBeLessThan(720 - 111);
  });

  it('keeps stepping aside until the place is free', () => {
    const def: WindowDef = { ...windows[0]!, start: { x: 0, y: 0 } };
    const places = { inbox: { x: 24, y: 96 }, shops: { x: 60, y: 132 }, jobs: { x: 600, y: 96 } };
    const desk: Desk = { open: ['inbox', 'shops', 'jobs'], stack: ['inbox', 'shops', 'jobs'], places };
    expect(startPlace(def, small, desk)).toEqual({ x: 96, y: 168 });
    // A closed window leaves its place free.
    expect(startPlace(def, small, { ...desk, open: ['shops'] })).toEqual({ x: 24, y: 96 });
  });
});

it('keeps a window clear of the bars, wherever it is dragged', () => {
  const def = { width: 400 };
  expect(clampPlace({ x: 9999, y: 9999 }, def, small)).toEqual({ x: 880, y: 418 });
  expect(clampPlace({ x: -50, y: -50 }, def, small)).toEqual({ x: 0, y: 84 });
});

it('gets shorter the lower a window is, so that it ends above the computer', () => {
  // The computer needs the lowest 122 px of the 720.
  expect(maxHeight({ height: 640 }, small, 96)).toBe(502);
  expect(maxHeight({ height: 640 }, small, 418)).toBe(180);
  expect(maxHeight({ height: 300 }, small, 96)).toBe(300);
});

it('raises without changing the order of the Tab key', () => {
  let desk: Desk = emptyDesk;
  for (const id of ['inbox', 'shops'] as const) desk = deskReducer(desk, { type: 'open', id, place: { x: 0, y: 0 } });
  desk = deskReducer(desk, { type: 'raise', id: 'inbox' });
  expect(desk.stack).toEqual(['shops', 'inbox']);
  expect(desk.open).toEqual(['inbox', 'shops']);
});
