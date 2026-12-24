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

  it('steps aside from a window that is already there', () => {
    const [first, second] = windows as [WindowDef, WindowDef];
    const twin = { ...second, start: first.start, width: first.width };
    const place = startPlace(first, small, emptyDesk);
    const desk = deskReducer(emptyDesk, { type: 'open', id: first.id, place });
    const next = startPlace({ ...twin, start: { x: 0, y: 0 } }, small, { ...desk, places: { [first.id]: { x: 24, y: 96 } } });
    expect(next).toEqual({ x: 60, y: 132 });
  });
});

it('keeps the title bar within reach', () => {
  const def = { width: 400 };
  expect(clampPlace({ x: 9999, y: 9999 }, def, small)).toEqual({ x: 880, y: 528 });
  expect(clampPlace({ x: -50, y: -50 }, def, small)).toEqual({ x: 0, y: 84 });
});

it('raises without changing the order of the Tab key', () => {
  let desk: Desk = emptyDesk;
  for (const id of ['inbox', 'shops'] as const) desk = deskReducer(desk, { type: 'open', id, place: { x: 0, y: 0 } });
  desk = deskReducer(desk, { type: 'raise', id: 'inbox' });
  expect(desk.stack).toEqual(['shops', 'inbox']);
  expect(desk.open).toEqual(['inbox', 'shops']);
});
