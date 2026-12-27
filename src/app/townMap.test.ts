import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateTownView, TownView } from '../contracts/view.ts';
import { makeSample } from '../testing/samples.ts';
import { holdTownMap, type MapStatus } from './townMap.ts';

const fakeView = () => ({
  render: vi.fn<TownView['render']>(), highlightLots: vi.fn<TownView['highlightLots']>(),
  focusOn: vi.fn<TownView['focusOn']>(), frame: vi.fn<TownView['frame']>(), boxOf: vi.fn<TownView['boxOf']>(), select: vi.fn<TownView['select']>(), point: vi.fn<TownView['point']>(), destroy: vi.fn<TownView['destroy']>(),
});
const options = { onSelectBuilding: () => {}, onSelectLot: () => {} };
const state = makeSample('early');
const host = document.createElement('div');
const part = { left: 0, top: 80, right: 900, bottom: 700 };

let statuses: MapStatus[];
/** Answers to each request for a view, by hand. */
let asked: { give(view: TownView): Promise<void>; refuse(): Promise<void> }[];
const create: CreateTownView = (where, given) => {
  expect([where, given]).toEqual([host, options]);
  const settled = () => new Promise<void>((done) => { setTimeout(done); });
  return new Promise((resolve, reject) => {
    asked.push({
      give: (view) => { resolve(view); return settled(); },
      refuse: () => { reject(new Error('no WebGL')); return settled(); },
    });
  });
};
const open = () => {
  const map = holdTownMap(create, options, (status) => statuses.push(status));
  map.open(host);
  return map;
};

beforeEach(() => {
  statuses = [];
  asked = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('the town map', () => {
  it('passes everything on once it is there', async () => {
    const map = open();
    const view = fakeView();
    map.render(state);
    expect(statuses).toEqual(['loading']);
    await asked[0]!.give(view);
    map.render(state);
    map.highlightLots(['lot-2']);
    map.focusOn({ x: 3, y: 4 }, part);
    expect(view.render.mock.calls).toEqual([[state]]);
    expect(view.highlightLots).toHaveBeenLastCalledWith(['lot-2']);
    expect(view.focusOn.mock.calls).toEqual([[{ x: 3, y: 4 }, part]]);
  });

  it('is ready once its first frame is on the screen, each time it is opened', async () => {
    const map = open();
    await asked[0]!.give(fakeView());
    map.render(state);
    expect(statuses).toEqual(['loading']);
    map.render(state);
    map.render(state);
    expect(statuses).toEqual(['loading', 'ready']);
    map.open(host);
    await asked[1]!.give(fakeView());
    map.render(state);
    expect(statuses).toEqual(['loading', 'ready', 'loading']);
    map.render(state);
    expect(statuses).toEqual(['loading', 'ready', 'loading', 'ready']);
  });

  it('says that it could not open when it fails at its very first frame, and not that it was lost', async () => {
    const map = open();
    const view = fakeView();
    view.render.mockImplementation(() => { throw new Error('no shaders'); });
    await asked[0]!.give(view);
    map.render(state);
    expect(statuses).toEqual(['loading', 'failed']);
    expect(view.destroy).toHaveBeenCalledOnce();
  });

  it('hears on arrival what it missed: the last lots and the last place', async () => {
    const map = open();
    map.highlightLots(['lot-1']);
    map.highlightLots(['lot-2', 'lot-3']);
    map.focusOn({ x: 1, y: 1 }, part);
    map.focusOn({ x: 5, y: 6 }, part);
    const view = fakeView();
    await asked[0]!.give(view);
    expect(view.highlightLots.mock.calls).toEqual([[['lot-2', 'lot-3']]]);
    expect(view.focusOn.mock.calls).toEqual([[{ x: 5, y: 6 }, part]]);
  });

  it('frames places and says where buildings are, once there is a map', async () => {
    const map = open();
    const free = { left: 1, top: 2, right: 3, bottom: 4 };
    map.focusOn({ x: 1, y: 1 }, part);
    map.frame([{ x: 5, y: 6 }], free);
    expect(map.boxOf('home')).toBeNull();
    const view = fakeView();
    view.boxOf.mockImplementation((id) => (id === 'home' ? free : null));
    await asked[0]!.give(view);
    // Only the last place counts.
    expect(view.focusOn).not.toHaveBeenCalled();
    expect(view.frame.mock.calls).toEqual([[[{ x: 5, y: 6 }], free]]);
    map.frame([{ x: 7, y: 8 }], free);
    expect(view.frame).toHaveBeenLastCalledWith([{ x: 7, y: 8 }], free);
    expect(map.boxOf('home')).toEqual(free);
  });

  it('does not go back to an old place when it is opened again', async () => {
    const map = open();
    map.focusOn({ x: 5, y: 6 }, part);
    await asked[0]!.give(fakeView());
    map.focusOn({ x: 7, y: 8 }, part);
    map.open(host);
    const second = fakeView();
    await asked[1]!.give(second);
    expect(second.focusOn).not.toHaveBeenCalled();
  });

  it('passes the selection and the marks on', async () => {
    const map = open();
    const view = fakeView();
    await asked[0]!.give(view);
    map.select('building-1');
    map.select(null);
    map.point({ x: 2, y: 9 });
    expect(view.select.mock.calls.slice(1)).toEqual([['building-1'], [null]]);
    expect(view.point.mock.calls).toEqual([[{ x: 2, y: 9 }]]);
  });

  it.each([
    ['a building', ['building-1', 'building-2'], 'building-2'],
    ['none', ['building-1', null], null],
  ] as const)('tells a view that comes late the last selection: %s', async (_, chosen, last) => {
    const map = open();
    for (const id of chosen) map.select(id);
    const view = fakeView();
    await asked[0]!.give(view);
    expect(view.select.mock.calls).toEqual([[last]]);
  });

  it('tells the selection again to a view that is opened anew', async () => {
    const map = open();
    await asked[0]!.give(fakeView());
    map.select('building-1');
    map.open(host);
    const second = fakeView();
    await asked[1]!.give(second);
    expect(second.select.mock.calls).toEqual([['building-1']]);
  });

  it('does not mark later a place that nobody saw being pointed at', async () => {
    const map = open();
    map.point({ x: 2, y: 9 });
    const view = fakeView();
    await asked[0]!.give(view);
    expect(view.point).not.toHaveBeenCalled();
  });

  it('can fail, and be asked for again', async () => {
    const map = open();
    await asked[0]!.refuse();
    expect(statuses).toEqual(['loading', 'failed']);
    map.render(state);
    map.highlightLots([]);
    map.open(host);
    await asked[1]!.give(fakeView());
    map.render(state);
    map.render(state);
    expect(statuses).toEqual(['loading', 'failed', 'loading', 'ready']);
  });

  it('is given up when it fails later, and the game goes on', async () => {
    const map = open();
    const view = fakeView();
    await asked[0]!.give(view);
    map.render(state);
    map.render(state);
    view.render.mockImplementation(() => { throw new Error('lost'); });
    map.render(state);
    map.render(state);
    expect(view.render).toHaveBeenCalledTimes(3);
    expect(view.destroy).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(['loading', 'ready', 'lost']);
  });

  it('throws away a view that comes after it was closed, and says nothing', async () => {
    const map = open();
    map.close();
    const late = fakeView();
    await asked[0]!.give(late);
    expect(late.destroy).toHaveBeenCalledTimes(1);
    map.open(host);
    map.close();
    await asked[1]!.refuse();
    expect(statuses).toEqual(['loading', 'loading']);
  });

  it('destroys the view when closed', async () => {
    const map = open();
    const view = fakeView();
    await asked[0]!.give(view);
    map.close();
    map.close();
    map.render(state);
    expect(view.destroy).toHaveBeenCalledTimes(1);
    expect(view.render).not.toHaveBeenCalled();
  });
});
