import { describe, expect, it } from 'vitest';
import type { Candidate, Trait } from '../../contracts/types.ts';
import { peopleNames } from '../../copy/names.ts';
import { addWorker, company, lotsOf, newCompany, startDay } from './testing.ts';

const ids = (candidates: Candidate[]) => candidates.map(({ id }) => id);
const totalStars = ({ stars }: Candidate) => stars.office + stars.cleaning + stars.maintenance;

/** The candidates of `weeks` Mondays in a row. */
function sample(weeks: number): Candidate[] {
  const made = company(5);
  return Array.from({ length: weeks }, (_, week) => {
    startDay(made, (week + 1) * 7);
    return made.state.candidates;
  }).flat();
}

describe('marketplace', () => {
  it('has 6 candidates from day 0, which starts with the first shop', () => {
    const { state, send } = newCompany();
    expect(state.candidates).toEqual([]);
    send({ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id });
    expect(state.candidates).toHaveLength(6);
    expect(new Set(ids(state.candidates)).size).toBe(6);
  });

  it('keeps them all week and replaces whoever is left on each Monday', () => {
    const made = company();
    const { state } = made;
    let week = ids(state.candidates);
    for (const monday of [7, 14, 21]) {
      // Someone has gone since the refresh.
      state.candidates = state.candidates.slice(1);
      week = week.slice(1);
      for (let day = monday - 6; day < monday; day += 1) {
        startDay(made, day);
        expect(ids(state.candidates)).toEqual(week);
      }
      startDay(made, monday);
      expect(state.candidates).toHaveLength(6);
      expect(ids(state.candidates).filter((id) => week.includes(id))).toEqual([]);
      week = ids(state.candidates);
    }
  });

  it('gives 1 to 5 stars in total, equally often, spread over the departments with at most 3 each', () => {
    const candidates = sample(1000);
    expect(candidates).toHaveLength(6000);
    for (const total of [1, 2, 3, 4, 5]) {
      const count = candidates.filter((entry) => totalStars(entry) === total).length;
      expect(Math.abs(count - 1200)).toBeLessThan(150);
    }
    expect(candidates.filter((entry) => totalStars(entry) < 1 || totalStars(entry) > 5)).toEqual([]);
    for (const department of ['office', 'cleaning', 'maintenance'] as const) {
      const stars = candidates.map((entry) => entry.stars[department]);
      expect(new Set(stars)).toEqual(new Set([0, 1, 2, 3]));
      // An average of 3 stars in total, shared by 3 departments.
      expect(Math.abs(stars.reduce((sum, value) => sum + value, 0) / 6000 - 1)).toBeLessThan(0.05);
    }
  });

  it('gives a trait to 3 in 10, each trait as often as the others', () => {
    const candidates = sample(1000);
    expect(Math.abs(candidates.filter((entry) => entry.trait === null).length - 4200)).toBeLessThan(150);
    for (const trait of ['relentless', 'quick', 'careful'] satisfies Trait[]) {
      expect(Math.abs(candidates.filter((entry) => entry.trait === trait).length - 600)).toBeLessThan(100);
    }
  });

  it('gives a trait the same chance in every place of the list', () => {
    const candidates = sample(1000);
    for (let place = 0; place < 6; place += 1) {
      const there = candidates.filter((_, index) => index % 6 === place);
      expect(Math.abs(there.filter((entry) => entry.trait === null).length - 700)).toBeLessThan(70);
      for (const trait of ['relentless', 'quick', 'careful'] satisfies Trait[]) {
        expect(Math.abs(there.filter((entry) => entry.trait === trait).length - 100)).toBeLessThan(45);
      }
    }
  });

  // Each of 3 stars falls in any department: 27 ways, of which 6 are 1/1/1, 18 are 2/1/0 and 3 are 3/0/0.
  it('spreads each star at random', () => {
    const three = sample(1000).filter((entry) => totalStars(entry) === 3);
    const share = (spread: string) => three.filter(
      ({ stars }) => Object.values(stars).sort((a, b) => b - a).join('/') === spread,
    ).length / three.length;
    expect(Math.abs(share('1/1/1') - 6 / 27)).toBeLessThan(0.05);
    expect(Math.abs(share('2/1/0') - 18 / 27)).toBeLessThan(0.05);
    expect(Math.abs(share('3/0/0') - 3 / 27)).toBeLessThan(0.05);
  });

  it('uses no name twice in a week', () => {
    const candidates = sample(300);
    for (let week = 0; week < 300; week += 1) {
      const names = candidates.slice(week * 6, week * 6 + 6).map((entry) => entry.nameIndex);
      expect(new Set(names).size).toBe(6);
      expect(names.every((name) => Number.isInteger(name) && name >= 0 && name < peopleNames.length)).toBe(true);
    }
    expect(new Set(candidates.map((entry) => entry.nameIndex)).size).toBe(40);
  });

  // 40 names: the workers hold the first `employed` of them.
  it.each([
    { employed: 34, fromUnused: 6 },
    { employed: 37, fromUnused: 3 },
    { employed: 40, fromUnused: 0 },
  ])('takes unused names first: $employed workers leave $fromUnused of them', ({ employed, fromUnused }) => {
    const made = company();
    const { state } = made;
    for (let nameIndex = 0; nameIndex < employed; nameIndex += 1) addWorker(state, { nameIndex });
    // Twenty paydays, and nobody may quit.
    state.cashCents = 100_000_000;
    for (let week = 1; week <= 20; week += 1) {
      startDay(made, week * 7);
      const names = state.candidates.map((entry) => entry.nameIndex);
      expect(new Set(names).size).toBe(6);
      expect(names.filter((name) => name >= employed)).toHaveLength(fromUnused);
    }
  });
});
