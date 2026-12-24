import { describe, expect, it } from 'vitest';
import type { Candidate, GameState, Tile, Worker } from '../src/contracts/types.ts';
import { roadDistance } from '../src/town/roads.ts';
import { makeWorker } from '../src/testing/make.ts';
import { realEngine } from './play.ts';
import { bestInvestment, copesWithOneMore, leftForPlayer, weeklyCostCents, workWeek, type Needs } from './plan.ts';
import { strategyByName } from './strategies.ts';

const mixed = strategyByName('mixed');
const solo = strategyByName('solo');

const candidate = (id: string, office: number, cleaning: number, maintenance: number): Candidate =>
  ({ id, nameIndex: 0, stars: { office, cleaning, maintenance }, trait: null });

const shopOf = (state: GameState): Tile =>
  state.town.districts[0]!.lots.find(({ id }) => id === state.shops[0]!.lotId)!.access;

/** A company with this many small buildings, all on one lot, at 115 euros each. */
function company(buildings: number, cashCents: number, change: Partial<GameState> = {}): GameState {
  const engine = realEngine();
  const state = engine.create(1);
  engine.advance(state, [{ type: 'chooseFirstShop', lotId: state.town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id }]);
  const model = state.buildings[0]!;
  state.buildings = Array.from({ length: buildings }, (_, i) => ({ ...model, id: `building-${9000 + i}`, weeklyFeeCents: 11_500 }));
  return Object.assign(state, { cashCents, candidates: [], ...change });
}

describe('what staff takes over', () => {
  // One department with 100 s of work in 10 tasks: 117.5 s for the player, with a pause of 1.75 s each.
  const needs: Needs = {
    office: { count: 10, work: 100, tiles: 0 },
    cleaning: { count: 0, work: 0, tiles: 0 },
    maintenance: { count: 0, work: 0, tiles: 0 },
  };
  const left = (staff: Worker[], share = 1) => leftForPlayer(needs, staff.map(workWeek), 0, share);
  const clerk = (stars: number, change: Partial<Worker> = {}) => makeWorker({
    stars: { office: stars, cleaning: 0, maintenance: 0 }, departments: ['office'], trait: null, speedLevel: 1, accuracyLevel: 1, ...change,
  });

  it('is nothing without staff, or with staff for something else', () => {
    expect(left([])).toBeCloseTo(117.5);
    expect(left([clerk(2, { departments: ['cleaning'] })])).toBeCloseTo(117.5);
  });

  it('goes to those with one department first, so that all-rounders fill the gaps', () => {
    const both: Needs = { ...needs, cleaning: { count: 0, work: 100, tiles: 0 } };
    const allRounder = makeWorker({ stars: { office: 2, cleaning: 3, maintenance: 0 }, departments: ['office', 'cleaning'], trait: null });
    const cleaner = makeWorker({ stars: { office: 0, cleaning: 2, maintenance: 0 }, departments: ['cleaning'], trait: null });
    // 120 s of cleaning for one and 120 s of office for the other, of 142.5 s each.
    expect(leftForPlayer(both, [allRounder, cleaner].map(workWeek), 0, 1)).toBeCloseTo(0);
  });

  it('follows from stars, accuracy, speed and the time they have', () => {
    // 2 stars: 100 s x 1.2 for mistakes = 120 of 5 x 30 x 0.95 = 142.5 s.
    expect(left([clerk(2)])).toBeCloseTo(0);
    // Half the time: 71.25 of 120 s.
    expect(left([clerk(2)], 0.5)).toBeCloseTo(117.5 * (1 - 71.25 / 120));
    // 1 star takes 180 s, and 240 s with none.
    expect(left([clerk(1)])).toBeCloseTo(117.5 * (1 - 142.5 / 180));
    expect(left([clerk(0)])).toBeCloseTo(117.5 * (1 - 142.5 / 240));
    // Without mistakes and twice as fast: 75 s.
    expect(left([clerk(1, { speedLevel: 5, accuracyLevel: 5 })], 0.25)).toBeCloseTo(117.5 * (1 - 35.625 / 75));
    // Works all seven days: 210 of 240 s.
    expect(left([clerk(0, { trait: 'relentless' })])).toBeCloseTo(117.5 * (1 - 210 / 240));
  });
});

describe('one building more', () => {
  it('fits in the own week beside two small buildings, and not beside three', () => {
    // 34 s of work, 13 of pauses and 22 of walks each: three need 205 s of the 210.
    expect(copesWithOneMore(company(2, 0))).toBe(true);
    expect(copesWithOneMore(company(3, 0))).toBe(false);
  });

  it('is what money is spent for: growth and spending never wait for each other', () => {
    const helper = candidate('candidate-1', 0, 2, 0);
    for (const count of [1, 2, 3, 8]) {
      const state = company(count, 100_000, { vehicleLevel: 2, candidates: [helper] });
      state.buildings.forEach((building) => { building.weeklyFeeCents = 40_000; });
      expect(bestInvestment(state, mixed, true) === null).toBe(copesWithOneMore(state));
    }
  });
});

describe('spending', () => {
  // 60 + 2 x 30 = 120 euros a week, with no star wasted.
  const helper = candidate('candidate-1', 0, 2, 0);
  /** Nothing left to spend on but people: a shop is 1,500. */
  const people = (cashCents: number, change: Partial<GameState> = {}) =>
    company(8, cashCents, { vehicleLevel: 2, candidates: [helper], ...change });

  it('waits until the work no longer fits in the week', () => {
    expect(bestInvestment(company(1, 1_000_000, { candidates: [helper] }), mixed, true)).toBeNull();
    expect(bestInvestment(company(8, 1_000_000, { candidates: [helper] }), mixed, true)).not.toBeNull();
  });

  it('prefers whoever takes over more for their wage', () => {
    // There is much less to repair than to clean, and no more than 8 x 11 s of it.
    const candidates = [candidate('candidate-1', 0, 0, 3), candidate('candidate-2', 0, 2, 0)];
    expect(bestInvestment(people(100_000, { candidates }), mixed, true)?.command).toEqual({ type: 'hire', candidateId: 'candidate-2' });
    // 210 euros for the same cleaning, as office work is not for them in this company.
    const dear = candidate('candidate-4', 3, 2, 0);
    expect(bestInvestment(people(100_000, { candidates: [dear, ...candidates] }), strategyByName('rush-cleaning'), true)?.command)
      .toEqual({ type: 'hire', candidateId: 'candidate-2' });
  });

  it('needs the cash', () => {
    expect(bestInvestment(people(11_999), mixed, true)).toBeNull();
    expect(bestInvestment(people(12_000), mixed, true)?.command.type).toBe('hire');
  });

  it('needs fees that cover the new wage too', () => {
    const paidBy = (lastFee: number) => {
      // Four people at 180 euros who do nothing.
      const idle = Array.from({ length: 4 }, (_, i) =>
        makeWorker({ id: `worker-${9000 + i}`, stars: { office: 2, cleaning: 1, maintenance: 1 }, trait: null, departments: [] }));
      const state = people(100_000, { workers: idle });
      state.buildings[7]!.weeklyFeeCents = lastFee;
      return bestInvestment(state, mixed, true)?.command.type;
    };
    // 7 x 115 + 85 = 890 = 50 rent + 720 + 120.
    expect(paidBy(8_500)).toBe('hire');
    expect(paidBy(8_400)).toBeUndefined();
  });

  it('is on vehicles too, for anybody, when there is the cash', () => {
    const large = (cashCents: number) => {
      const state = company(24, cashCents);
      state.buildings = state.buildings.map((building) => ({ ...building, size: 'L', features: ['elevator', 'pump', 'alarm'], weeklyFeeCents: 44_500 }));
      return bestInvestment(state, solo, true)?.command ?? null;
    };
    expect(large(40_000)).toEqual({ type: 'upgradeVehicles' });
    expect(large(39_999)).toBeNull();
  });

  /** Ten large buildings that pay well, and one person who does repairs as fast as anybody can. */
  function rich(cashCents: number): GameState {
    const master = makeWorker({
      id: 'worker-9001', stars: { office: 0, cleaning: 0, maintenance: 3 }, departments: ['maintenance'], trait: null,
      speedLevel: 5, accuracyLevel: 5, specialty: null,
    });
    const state = company(10, cashCents, { vehicleLevel: 2, workers: [master] });
    state.buildings = state.buildings.map((building) => ({ ...building, size: 'L', features: ['elevator', 'pump', 'alarm'], weeklyFeeCents: 200_000 }));
    return state;
  }

  it('is on a specialty, the one with more repairs, when nothing else is left to learn', () => {
    // Seconds by weight, anywhere: pipes 10 x 18 and water 3 x 35 = 285, lights 20 x 6 and power 3 x 35 = 225.
    expect(bestInvestment(rich(60_000), mixed, true)?.command).toEqual({ type: 'specialize', workerId: 'worker-9001', specialty: 'water' });
    expect(bestInvestment(rich(59_999), mixed, true)).toBeNull();
  });

  it('is on a shop near the buildings when they are far from the first', () => {
    const state = rich(150_000);
    state.workers = [];
    const lots = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'shop');
    // The buildings stand on the very lot farthest from the shop, and one free shop lot is nearest to them.
    const homes = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'building');
    const steps = (a: { access: Tile }, b: { access: Tile }) => roadDistance(state.town, a.access, b.access);
    const [first] = lots;
    const home = homes.reduce((far, lot) => (steps(lot, first!) > steps(far, first!) ? lot : far));
    const nearest = lots.slice(1).reduce((near, lot) => (steps(home, lot) < steps(home, near) ? lot : near));
    expect(steps(home, nearest)).toBeLessThan(steps(home, first!));
    state.buildings = state.buildings.map((building) => ({ ...building, lotId: home.id }));
    expect(bestInvestment(state, solo, true)?.command).toEqual({ type: 'buyShop', lotId: nearest.id });
    state.cashCents = 149_999;
    expect(bestInvestment(state, solo, true)).toBeNull();
  });

  it('leaves what Sunday will ask for', () => {
    // Wages of 5 x 180 and 50 rent against fees of 850: 100 short. Vehicles cost 400.
    const short = (cashCents: number) => {
      const idle = Array.from({ length: 5 }, (_, i) =>
        makeWorker({ id: `worker-${9000 + i}`, stars: { office: 2, cleaning: 1, maintenance: 1 }, trait: null, departments: [] }));
      const state = company(10, cashCents, { workers: idle });
      const far = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'building')
        .reduce((a, b) => (roadDistance(state.town, a.access, shopOf(state)) > roadDistance(state.town, b.access, shopOf(state)) ? a : b));
      state.buildings = state.buildings.map((building) => ({ ...building, lotId: far.id, weeklyFeeCents: 8_500 }));
      return bestInvestment(state, solo, true)?.command.type;
    };
    expect(short(50_000)).toBe('upgradeVehicles');
    expect(short(49_999)).toBeUndefined();
  });

  it('counts the weekends of those who always come in', () => {
    const stars = { office: 0, cleaning: 2, maintenance: 0 };
    expect(weeklyCostCents({ stars, trait: 'quick' })).toBe(12_000);
    // 24 euros for each day: their usual pay.
    expect(weeklyCostCents({ stars, trait: 'relentless' })).toBe(16_800);
  });

  it('is never on people for a solo company', () => {
    expect(bestInvestment(people(100_000), solo, true)).toBeNull();
  });
});
