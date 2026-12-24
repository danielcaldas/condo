import { describe, expect, it } from 'vitest';
import type { Building, GameState } from '../../contracts/types.ts';
import { generateDistrict } from '../generator.ts';
import { watchTown } from './watch.ts';

const building = (id: string, lotId: string): Building => ({ id, nameIndex: 0, lotId, size: 'S', features: [], weeklyFeeCents: 0, anger: 0, angerLog: [] });
type Seen = Pick<GameState, 'town' | 'buildings' | 'shops'>;
const start = (): Seen => ({
  town: { seed: 7, districts: [generateDistrict(7, 0)] },
  buildings: [building('b1', 'lot-0-4'), building('b2', 'lot-0-5')],
  shops: [{ id: 's1', lotId: 'lot-0-0' }],
});

describe('watching the town', () => {
  it('sees everything as new the first time, then nothing, even in a copy of the state', () => {
    const watch = watchTown();
    expect(watch(start())).toEqual({ town: true, land: true, lots: true });
    expect(watch(start())).toEqual({ town: false, land: false, lots: false });
  });

  // The engine changes the same arrays in place.
  it.each<[string, (state: Seen) => void, { town?: boolean; land: boolean; lots: boolean }]>([
    ['a new building', ({ buildings }) => buildings.push(building('b3', 'lot-0-6')), { land: false, lots: true }],
    ['a lost building', ({ buildings }) => buildings.shift(), { land: false, lots: true }],
    ['one swapped for another', ({ buildings }) => { buildings[1] = building('b9', 'lot-0-5'); }, { land: false, lots: true }],
    ['a building on another lot', ({ buildings }) => { buildings[0]!.lotId = 'lot-0-9'; }, { land: false, lots: true }],
    ['another size', ({ buildings }) => { buildings[0]!.size = 'L'; }, { land: false, lots: true }],
    ['a new shop', ({ shops }) => shops.push({ id: 's2', lotId: 'lot-0-1' }), { land: false, lots: true }],
    ['a moved shop', ({ shops }) => { shops[0]!.lotId = 'lot-0-1'; }, { land: false, lots: true }],
    ['a new district', ({ town }) => town.districts.push(generateDistrict(7, 1)), { land: true, lots: true }],
    ['another town', ({ town }) => { town.seed = 8; }, { town: true, land: true, lots: true }],
    ['anger, which the town does not show', ({ buildings }) => { buildings[0]!.anger = 50; }, { land: false, lots: false }],
  ])('notices %s made in place', (_, change, expected) => {
    const watch = watchTown();
    const state = start();
    watch(state);
    change(state);
    expect(watch(state)).toEqual({ town: false, ...expected });
    expect(watch(state)).toEqual({ town: false, land: false, lots: false });
  });
});
