import { describe, expect, it } from 'vitest';
import { windows } from '../windows/index.ts';
import type { WindowId } from '../windows/types.ts';
import { clampPlace, type Desk, deskReducer, emptyDesk, maxHeight, startPlace, type Viewport } from './desk.ts';

const small = { width: 1280, height: 720 };
const wide = { width: 1920, height: 1080 };
/** Where a window is, before its content is known: it may be shorter. */
interface Box { left: number; right: number; top: number; bottom: number }

const defOf = (id: WindowId) => windows.find((def) => def.id === id)!;
function open(desk: Desk, id: WindowId, viewport: Viewport): Desk {
  return deskReducer(desk, { type: 'open', id, place: startPlace(defOf(id), viewport, desk) });
}
const openAll = (ids: readonly WindowId[], viewport: Viewport, desk = emptyDesk) => ids.reduce((now, id) => open(now, id, viewport), desk);
function boxOf(desk: Desk, id: WindowId, viewport: Viewport): Box {
  const { x, y } = desk.places[id]!;
  return { left: x, right: x + defOf(id).width, top: y, bottom: y + maxHeight(defOf(id), viewport, y) };
}
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('opening a window', () => {
  it.each(windows.map((def) => [def.id, def] as const))('keeps %s clear of the bars and the notices at 1280 by 720', (_, def) => {
    const { x, y } = startPlace(def, small, emptyDesk);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + def.width).toBeLessThanOrEqual(1280);
    // The plaques end 76 px from the top; the notices start 163 px from the bottom.
    expect(y).toBeGreaterThan(76);
    expect(y + maxHeight(def, small)).toBeLessThan(720 - 163);
  });

  it.each<[WindowId, WindowId]>([
    ['inbox', 'building'], ['buildings', 'building'], ['proposals', 'building'], ['finances', 'inbox'], ['shops', 'building'], ['inbox', 'buildings'],
  ])('puts %s and %s side by side at 1280 by 720, whichever comes first', (one, other) => {
    for (const ids of [[one, other], [other, one]]) {
      const desk = openAll(ids, small);
      expect(overlap(boxOf(desk, one, small), boxOf(desk, other, small))).toBe(false);
      expect([desk.places[one]!.y, desk.places[other]!.y]).toEqual([88, 88]);
      for (const id of ids) expect(boxOf(desk, id, small).right).toBeLessThanOrEqual(1280);
    }
  });

  it('puts three side by side when they fit', () => {
    const ids = ['inbox', 'building', 'proposals'] as const;
    const [a, b, c] = ids.map((id) => boxOf(openAll(ids, wide), id, wide)) as [Box, Box, Box];
    expect([overlap(a, b), overlap(a, c), overlap(b, c)]).toEqual([false, false, false]);
  });

  it('covers an older window, not the one in use, and leaves its title to be seen', () => {
    const before = openAll(['inbox', 'buildings'], small);
    const desk = open(before, 'building', small);
    const opened = boxOf(desk, 'building', small);
    expect(overlap(opened, boxOf(desk, 'buildings', small))).toBe(false);
    const covered = boxOf(desk, 'inbox', small);
    expect(overlap(opened, covered)).toBe(true);
    expect(opened.top - covered.top).toBeGreaterThanOrEqual(40);

    // The other way round when the inbox is the one in use.
    const other = open(deskReducer(before, { type: 'raise', id: 'inbox' }), 'building', small);
    expect(overlap(boxOf(other, 'building', small), boxOf(other, 'inbox', small))).toBe(false);
  });

  it('leaves the name of the older window in sight, whichever two are open at 1280 by 720', () => {
    const wrong: string[] = [];
    for (const { id: older } of windows) {
      for (const { id: newer } of windows) {
        if (older === newer) continue;
        const desk = openAll([older, newer], small);
        const { left, top } = boxOf(desk, older, small);
        // The icon and the name take the first 200 px of the title bar, and 40 of its height.
        const name = { left, right: left + 200, top, bottom: top + 40 };
        if (overlap(name, boxOf(desk, newer, small))) wrong.push(`${newer} over ${older}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('leaves both names in sight when a building opens over two others', () => {
    const desk = openAll(['finances', 'buildings', 'building'], small);
    const opened = boxOf(desk, 'building', small);
    for (const id of ['finances', 'buildings'] as const) {
      const { left, top } = boxOf(desk, id, small);
      expect(overlap(opened, { left, right: left + 200, top, bottom: top + 40 })).toBe(false);
    }
  });

  it('counts a window where it is after the browser got smaller', () => {
    let desk = openAll(['inbox'], wide);
    // Far to the right on the wide screen: 660 to 1280 on the small one.
    desk = deskReducer(desk, { type: 'move', id: 'inbox', place: { x: 1300, y: 88 } });
    desk = open(desk, 'finances', small);
    expect(desk.places.finances!.x + 440).toBeLessThanOrEqual(660);
  });

  it('never makes a window too short to use, however many are open', () => {
    const desk = openAll(windows.map(({ id }) => id), small);
    for (const { id } of windows) {
      const { top, bottom, left, right } = boxOf(desk, id, small);
      expect(bottom - top).toBeGreaterThanOrEqual(360);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(1280);
    }
  });

  it('puts it exactly where the player left it, even over another', () => {
    let desk = openAll(['inbox'], small);
    desk = deskReducer(desk, { type: 'move', id: 'inbox', place: { x: 300, y: 130 } });
    desk = deskReducer(desk, { type: 'close', id: 'inbox' });
    desk = openAll(['building', 'inbox'], small, desk);
    expect(desk.places.inbox).toEqual({ x: 300, y: 130 });
  });

  it('leaves an open window where it is, and brings it forward', () => {
    const before = openAll(['inbox', 'buildings', 'building'], small);
    // It is under the building, so a new place would be another.
    const desk = open(before, 'inbox', small);
    expect(desk.places).toEqual(before.places);
    expect(desk.stack).toEqual(['buildings', 'building', 'inbox']);
  });

  it('gives up no height unless it leaves a title in sight', () => {
    let desk = openAll(['inbox', 'buildings', 'building'], small);
    expect(desk.places.building!.y).toBe(134);
    for (const id of ['inbox', 'building'] as const) desk = deskReducer(desk, { type: 'close', id });
    expect(open(desk, 'building', small).places.building!.y).toBe(88);
  });

  it('goes back to where it was when nobody moved it, unless that is taken', () => {
    let desk = openAll(['inbox', 'buildings'], small);
    const { x } = desk.places.buildings!;
    expect(x).toBeGreaterThan(640);
    for (const id of ['inbox', 'buildings'] as const) desk = deskReducer(desk, { type: 'close', id });
    expect(open(desk, 'buildings', small).places.buildings!.x).toBe(x);
    desk = openAll(['building', 'buildings'], small, desk);
    expect(overlap(boxOf(desk, 'building', small), boxOf(desk, 'buildings', small))).toBe(false);
  });
});

it('keeps a window clear of the bars, wherever it is dragged', () => {
  const def = { width: 400 };
  expect(clampPlace({ x: 9999, y: 9999 }, def, small)).toEqual({ x: 880, y: 372 });
  expect(clampPlace({ x: -50, y: -50 }, def, small)).toEqual({ x: 0, y: 88 });
});

it('gets shorter the lower a window is, so that it ends above the notices', () => {
  // The computer and the notices need the lowest 168 px of the 720.
  expect(maxHeight({ height: 640 }, small, 88)).toBe(464);
  expect(maxHeight({ height: 640 }, small, 372)).toBe(180);
  expect(maxHeight({ height: 300 }, small, 88)).toBe(300);
});

it('raises without changing the order of the Tab key', () => {
  let desk: Desk = emptyDesk;
  for (const id of ['inbox', 'shops'] as const) desk = deskReducer(desk, { type: 'open', id, place: { x: 0, y: 0 } });
  desk = deskReducer(desk, { type: 'raise', id: 'inbox' });
  expect(desk.stack).toEqual(['shops', 'inbox']);
  expect(desk.open).toEqual(['inbox', 'shops']);
});
