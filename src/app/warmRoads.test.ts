import { afterEach, describe, expect, it, vi } from 'vitest';
import { lotById } from '../engine/helpers.ts';
import { makeSample } from '../testing/samples.ts';
import { generateDistrict } from '../town/generator.ts';
import * as roads from '../town/roads.ts';
import { newCompany } from './store.ts';
import { createRoadWarmer } from './warmRoads.ts';

vi.mock('../town/roads.ts', { spy: true });
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const searched = () => vi.mocked(roads.roadDistance).mock.calls.map(([, , { x, y }]) => `${x},${y}`);
const places = (state: ReturnType<typeof makeSample>) =>
  [...state.shops, ...state.buildings].map(({ lotId }) => lotById(state, lotId).access).map(({ x, y }) => `${x},${y}`);

describe('warming the road searches', () => {
  it('does every shop and building, one a frame when time is short, shops first', () => {
    const state = makeSample('busy');
    const wanted = places(state);
    vi.clearAllMocks();
    const warm = createRoadWarmer(0);
    for (let i = 1; i <= wanted.length; i += 1) {
      warm(state);
      expect(searched()).toHaveLength(i);
    }
    expect(searched().slice(0, state.shops.length).sort()).toEqual(wanted.slice(0, state.shops.length).sort());
    expect(searched().sort()).toEqual([...wanted].sort());
    warm(state);
    expect(searched()).toHaveLength(wanted.length);
  });

  it('stops for this frame once its time is up', () => {
    const state = makeSample('busy');
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now += 1);
    vi.clearAllMocks();
    const warm = createRoadWarmer(3);
    warm(state);
    expect(searched()).toHaveLength(3);
    warm(state);
    expect(searched()).toHaveLength(6);
  });

  it('starts again when a district opens, and when the town is another one', () => {
    const state = makeSample('early');
    const warm = createRoadWarmer(1e9);
    warm(state);
    vi.clearAllMocks();
    state.town.districts.push(generateDistrict(state.seed, state.town.districts.length));
    warm(state);
    expect(searched().sort()).toEqual(places(state).sort());

    const next = newCompany(3);
    vi.clearAllMocks();
    warm(next);
    expect(searched()).toEqual(places(next));
  });
});
