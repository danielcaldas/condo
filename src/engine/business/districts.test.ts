import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../contracts/api.ts';
import type { GameState } from '../../contracts/types.ts';
import { generateDistrict } from '../../town/generator.ts';
import { roadDistance } from '../../town/roads.ts';
import { company, openDistrict, startDay } from './testing.ts';

/** Gives the company this many buildings, on the building lots of the districts it has open. */
function hold(state: GameState, count: number): void {
  const lots = state.town.districts.flatMap((district) => district.lots.filter((lot) => lot.kind === 'building'));
  state.buildings = lots.slice(0, count).map((lot, i) => ({
    id: `held-${i}`, nameIndex: i, lotId: lot.id, size: 'S', features: [],
    weeklyFeeCents: 11_500, anger: 0, angerLog: [],
  }));
  expect(state.buildings).toHaveLength(count);
}

const opened = (events: GameEvent[]) => events.filter(({ type }) => type === 'districtOpened');

/** A company with `districts` districts open, this many buildings and this reputation. */
function town(districts: number, buildings: number, reputation: number) {
  const game = company(3);
  for (let index = 1; index < districts; index += 1) openDistrict(game.state, index);
  hold(game.state, buildings);
  game.state.reputation = reputation;
  return game;
}

describe('new districts', () => {
  it.each([
    ['Ribeirinha', 1, 3, 100],
    ['Ribeirinha', 1, 4, 54.5],
    ['Torres', 2, 9, 100],
    ['Torres', 2, 10, 64.5],
    ['the fourth', 3, 17, 100],
    ['the fifth', 4, 25, 100],
  ])('keeps %s shut just below its condition (%i open, %i buildings, reputation %d)', (
    _, districts, buildings, reputation,
  ) => {
    const game = town(districts, buildings, reputation);
    expect(opened(startDay(game, 1))).toEqual([]);
    expect(game.state.town.districts).toHaveLength(districts);
  });

  it.each([
    ['Ribeirinha', 1, 4, 55, 'riverside'],
    ['Torres', 2, 10, 65, 'highRises'],
    ['the fourth', 3, 18, 0, null],
    ['the fifth', 4, 26, 0, null],
  ])('opens %s as soon as its condition holds (%i open, %i buildings, reputation %d)', (
    _, index, buildings, reputation, type,
  ) => {
    const game = town(index, buildings, reputation);
    const { state } = game;
    expect(opened(startDay(game, 1))).toEqual([{ type: 'districtOpened', index }]);
    expect(state.town.seed).toBe(state.seed);
    expect(state.town.districts).toHaveLength(index + 1);
    expect(state.town.districts[index]).toEqual(generateDistrict(state.seed, index));
    if (type) expect(state.town.districts[index]!.type).toBe(type);
  });

  it('opens the 26th district at 194 buildings and not at 193', () => {
    const short = town(25, 193, 0);
    expect(opened(startDay(short, 1))).toEqual([]);
    const enough = town(25, 194, 0);
    expect(opened(startDay(enough, 1))).toEqual([{ type: 'districtOpened', index: 25 }]);
  });

  it('opens one district a day, in order', () => {
    const game = town(1, 10, 65);
    expect(opened(startDay(game, 1))).toEqual([{ type: 'districtOpened', index: 1 }]);
    expect(opened(game.send())).toEqual([]);
    expect(opened(startDay(game, 2))).toEqual([{ type: 'districtOpened', index: 2 }]);
    expect(opened(startDay(game, 3))).toEqual([]);
  });

  it('keeps a later district waiting for the earlier one', () => {
    // Enough buildings for the fourth district, but not the reputation for the second.
    const game = town(1, 18, 54);
    expect(opened(startDay(game, 1))).toEqual([]);
  });

  it('opens at the start of a day, not the moment the condition holds', () => {
    const game = town(1, 4, 55);
    expect(opened(game.send())).toEqual([]);
    expect(game.state.town.districts).toHaveLength(1);
  });

  it('never closes a district, and joins its roads to the town', () => {
    const game = town(1, 4, 55);
    const { state } = game;
    // Looked up before opening, so a stale road search would show.
    const from = state.town.districts[0]!.lots[0]!.access;
    roadDistance(state.town, from, from);
    startDay(game, 1);
    const far = state.town.districts[1]!.lots[0]!.access;
    expect(Number.isFinite(roadDistance(state.town, far, from))).toBe(true);
    state.buildings = state.buildings.slice(0, 1);
    state.reputation = 0;
    startDay(game, 2);
    expect(state.town.districts).toHaveLength(2);
  });
});
