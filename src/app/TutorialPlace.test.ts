import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Box } from '../contracts/view.ts';
import { layOut, type Place } from './testing.ts';
import { find, firstSeen, obstacles, placeFor } from './TutorialPlace.ts';

const nowhere = { boxOf: () => null };
const at = ([left, top, width, height]: Place): Box => ({ left, top, right: left + width, bottom: top + height });

function page(html: string, places: Record<string, Place>): void {
  document.body.innerHTML = html;
  layOut(places);
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('finding what to point at', () => {
  const ROW = '<div class="window"><div class="window-body"><b class="row"><i>text</i></b></div></div>';

  it('sees nothing of a row that is scrolled away', () => {
    page(ROW, { '.window-body': [100, 100, 300, 200], '.row': [120, 400, 80, 40] });
    document.querySelector('.row')!.scrollIntoView = () => {};
    expect(find({ css: '.row' }, nowhere)).toBeNull();
  });

  it('sees a control on the page, and no other', () => {
    page('<b class="go"></b>', { '.go': [10, 100, 80, 40] });
    expect(find({ css: '.go' }, nowhere)).toEqual({ box: at([10, 100, 80, 40]), arrow: true });
    expect(find({ css: '.stop' }, nowhere)).toBeNull();
  });

  it('does not see what is behind something else, but looks behind the guide itself', () => {
    page('<b class="go"></b><b class="over"></b>', { '.go': [10, 100, 80, 40], '.over': [40, 90, 200, 200] });
    expect(find({ css: '.go' }, nowhere)).toBeNull();
    page('<b class="go"></b><b class="tutorial"></b>', { '.go': [10, 100, 80, 40], '.tutorial': [40, 90, 200, 200] });
    expect(find({ css: '.go' }, nowhere)).not.toBeNull();
  });

  it('takes the second of two when the first is hidden, and tells them apart by their text', () => {
    page('<b class="go one">Aurora</b><b class="go two">Mirante</b><b class="over"></b>', {
      '.one': [10, 100, 80, 40], '.two': [10, 200, 80, 40], '.over': [0, 90, 200, 60],
    });
    expect(find({ css: '.go' }, nowhere)?.box.top).toBe(200);
    expect(find({ css: '.go', text: 'Mirante' }, nowhere)?.box.top).toBe(200);
    expect(find({ css: '.go', text: 'Aurora' }, nowhere)).toBeNull();
  });

  it('points at the part of a row that its window shows, with no arrow over the text', () => {
    page(ROW, { '.window-body': [100, 100, 300, 200], '.row': [120, 280, 80, 40] });
    document.querySelector('.row')!.scrollIntoView = () => {};
    expect(find({ css: '.row' }, nowhere)).toEqual({ box: at([120, 280, 80, 20]), arrow: false });
  });

  it.each([['hidden', 400, 1], ['cut off', 280, 1], ['whole', 200, 0]])('brings a row that is %s into view once at most: then the player scrolls', (_, top, times) => {
    page(ROW, { '.window-body': [100, 100, 300, 200], '.row': [120, top, 80, 40] });
    const row = document.querySelector('.row')!;
    row.scrollIntoView = vi.fn<Element['scrollIntoView']>();
    find({ css: '.row' }, nowhere);
    find({ css: '.row' }, nowhere);
    expect(row.scrollIntoView).toHaveBeenCalledTimes(times);
  });

  it('sees a building only when the map shows it', () => {
    page('<b class="window"></b>', { '.window': [100, 100, 300, 300] });
    const map = (place: Place) => ({ boxOf: (id: string) => (id === 'building-1' ? at(place) : null) });
    expect(find({ building: 'building-1' }, map([600, 300, 90, 90]))).toEqual({ box: at([600, 300, 90, 90]), arrow: true });
    expect(find({ building: 'building-1' }, map([350, 300, 90, 90]))).toBeNull();
    expect(find({ building: 'building-1' }, map([1_250, 300, 90, 90]))).toBeNull();
    expect(find({ building: 'building-2' }, map([600, 300, 90, 90]))).toBeNull();
  });

  it('prefers the earliest step that can be seen', () => {
    page('<b class="two"></b><b class="three"></b>', { '.two': [10, 100, 80, 40], '.three': [10, 200, 80, 40] });
    const steps = ['.one', '.two', '.three'].map((css) => ({ spot: { css }, say: 'tutorial.shop' as const }));
    expect(firstSeen(steps, nowhere)?.index).toBe(1);
    expect(firstSeen(steps.slice(0, 1), nowhere)).toBeNull();
  });
});

describe('the place of the card', () => {
  const SIZE = { width: 390, height: 180 };
  const covered = (place: { x: number; y: number }, box: Box) =>
    place.x < box.right && place.x + SIZE.width > box.left && place.y < box.bottom && place.y + SIZE.height > box.top;

  it('is the top left corner when nothing is in the way', () => {
    expect(placeFor(SIZE, [], null)).toEqual({ x: 18, y: 92, corner: 0 });
  });

  it('never covers what it points at, nor the arrow, wherever that is', () => {
    page('', {});
    const wrong: string[] = [];
    for (let left = 0; left <= 1_160; left += 40) {
      for (let top = 0; top <= 660; top += 20) {
        const box = at([left, top, 120, 52]);
        // The arrow is above, or below near the top of the screen.
        const arrow = at([left + 36, top < 148 ? top + 52 : top - 64, 48, 64]);
        const place = placeFor(SIZE, obstacles({ box, arrow: true }), null);
        const outside = place.x + SIZE.width > 1_280 || place.y + SIZE.height > 720;
        if (covered(place, box) || covered(place, arrow) || outside) wrong.push(`${left}, ${top}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('would rather cover an old window than the one in use', () => {
    page('<b class="window"></b><b class="window front"></b><b class="top-bar"></b>', {
      '.window': [640, 90, 640, 630], '.window.front': [0, 90, 640, 630], '.top-bar': [0, 0, 1_280, 80],
    });
    expect(placeFor(SIZE, obstacles(null), null).x).toBe(872);
  });

  it('stays where it is until another place is clearly better', () => {
    const now = { x: 872, y: 92, corner: 1 };
    expect(placeFor(SIZE, [], 1)).toEqual(now);
    // 2,500 square pixels, then all 70,200 of the card.
    expect(placeFor(SIZE, [{ box: at([872, 92, 50, 50]), weight: 6 }], 1)).toEqual(now);
    expect(placeFor(SIZE, [{ box: at([872, 92, 390, 180]), weight: 6 }], 1)).toEqual({ x: 18, y: 92, corner: 0 });
  });

  it('keeps its corner when a longer text makes it taller, or when it folds', () => {
    expect(placeFor(SIZE, [], 4)).toMatchObject({ x: 872, y: 416 });
    expect(placeFor({ width: 390, height: 210 }, [], 4)).toMatchObject({ x: 872, y: 386 });
    expect(placeFor({ width: 92, height: 92 }, [], 4)).toMatchObject({ x: 1_170, y: 504 });
  });
});

describe('the team on the page', () => {
  it('minds being covered by the guide as much as the notices do', () => {
    document.body.innerHTML = '<div class="team-status"></div>';
    layOut({ '.team-status': [700, 300, 300, 200] });
    expect(obstacles(null)).toEqual([{ box: { left: 700, top: 300, right: 1_000, bottom: 500 }, weight: 6 }]);
  });
});
