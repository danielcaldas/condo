import { describe, expect, it } from 'vitest';
import type { DistrictType, IssueType, Size, Task } from '../../contracts/types.ts';
import { addBuildings, collectArrivals, collectAtLeast, fakeTask, FEATURES, game, issuesOf } from './testkit.ts';

/** 7 days of 300 ticks. */
const WEEK = 2100;

/** Weights from spec section 7, for a building with no special features. They add up to 86.3. */
const BASIC = {
  brokenGlass: 25,
  stuckDoor: 25,
  deadLight: 20,
  leakingPipe: 10,
  powerFailure: 3,
  waterFailure: 3,
  fire: 0.3,
};

function countByType(tasks: Task[]): Partial<Record<IssueType, number>> {
  const counts: Partial<Record<IssueType, number>> = {};
  for (const { issue } of tasks) counts[issue!] = (counts[issue!] ?? 0) + 1;
  return counts;
}

/** Same types, and each share within 1 percentage point of its weight. */
function expectShares(arrived: Task[], weights: Partial<Record<IssueType, number>>): void {
  const counts = countByType(arrived);
  expect(Object.keys(counts).sort()).toEqual(Object.keys(weights).sort());
  const sum = Object.values(weights).reduce((total, weight) => total + weight, 0);
  for (const [issue, weight] of Object.entries(weights) as [IssueType, number][]) {
    const off = Math.abs(counts[issue]! / arrived.length - weight / sum);
    expect(off, issue).toBeLessThan(0.01);
  }
}

describe('issue arrivals', () => {
  it.each([
    ['S', 1], ['M', 1.8], ['L', 3],
  ] as [Size, number][])('come to a %s building %f times a week', (size, perWeek) => {
    const play = game();
    addBuildings(play.state, 100, size);
    const weeks = 20;
    const arrived = collectArrivals(play, weeks * WEEK);
    const expected = perWeek * 100 * weeks;
    expect(arrived.length).toBeGreaterThan(expected * 0.93);
    expect(arrived.length).toBeLessThan(expected * 1.07);
  }, 30_000);

  it('come to each building on its own', () => {
    const play = game();
    const buildings = addBuildings(play.state, 4, 'S');
    const arrived = collectArrivals(play, 100 * WEEK);
    for (const { id } of buildings) {
      const mine = arrived.filter((task) => task.buildingId === id).length;
      expect(mine).toBeGreaterThan(70);
      expect(mine).toBeLessThan(130);
    }
    expect(arrived.every((task) => task.kind === 'issue')).toBe(true);
  }, 30_000);

  it.each([
    ['oldQuarter', 'L', { ...BASIC, leakingPipe: 20, stuckElevator: 8, elevatorCrash: 1, alarmFault: 8, pumpFailure: 3 }],
    ['riverside', 'M', { ...BASIC, stuckElevator: 8, elevatorCrash: 1, pumpFailure: 6 }],
    ['highRises', 'L', { ...BASIC, stuckElevator: 16, elevatorCrash: 2, alarmFault: 16, pumpFailure: 3 }],
  ] as [DistrictType, Size, Partial<Record<IssueType, number>>][])(
    'follow the weights in the %s over 20,000 draws',
    (district, size, weights) => {
      const play = game();
      // Riverside medium buildings also have a pump.
      addBuildings(
        play.state, 1000, size, district, district === 'riverside' ? ['elevator', 'pump'] : FEATURES[size],
      );
      expectShares(collectAtLeast(play, 20_000), weights);
    },
    30_000,
  );

  it.each([
    ['S', BASIC],
    ['M', { ...BASIC, stuckElevator: 8, elevatorCrash: 1 }],
  ] as [Size, Partial<Record<IssueType, number>>][])(
    'never bring a %s building an issue it has no feature for',
    (size, weights) => {
      const play = game();
      // The riverside leaves the basic weights alone for buildings without a pump.
      addBuildings(play.state, 1000, size, 'riverside');
      expectShares(collectAtLeast(play, 20_000), weights);
    },
    30_000,
  );

  it('leave out an open type, keeping the rate and the other weights', () => {
    const play = game();
    const buildings = addBuildings(play.state, 1000, 'S', 'riverside');
    const open = buildings.map(({ id }) => fakeTask(play.state, { buildingId: id, issue: 'brokenGlass' }));
    const ticks = 10 * WEEK;
    const arrived = collectArrivals(play, ticks, open);
    const { brokenGlass: _, ...others } = BASIC;
    expectShares(arrived, others);
    // 1,000 small buildings for 10 weeks: the open type's share is not lost.
    expect(arrived.length).toBeGreaterThan(9_600);
    expect(arrived.length).toBeLessThan(10_400);
  }, 30_000);

  it('have the work time and deadline of their type', () => {
    const play = game();
    addBuildings(play.state, 1000, 'L');
    // Seconds from the spec's issue table; 5, 3 and 1 days of 300 ticks by severity.
    const expected: Record<IssueType, [number, number]> = {
      brokenGlass: [8, 1500], stuckDoor: [8, 1500], deadLight: [6, 1500],
      leakingPipe: [18, 900], alarmFault: [15, 900], stuckElevator: [25, 900],
      powerFailure: [35, 300], waterFailure: [35, 300], pumpFailure: [35, 300],
      elevatorCrash: [45, 300], fire: [60, 300],
    };
    const arrived = collectAtLeast(play, 5000);
    expect(Object.keys(countByType(arrived)).sort()).toEqual(Object.keys(expected).sort());
    for (const task of arrived) {
      expect([task.baseSeconds, task.dueTick - task.createdTick], task.issue!).toEqual(expected[task.issue!]);
    }
  }, 30_000);

  it('never open the same type twice in a building', () => {
    const play = game();
    const [first, second] = addBuildings(play.state, 2, 'S');
    for (let tick = 0; tick < 60 * WEEK; tick += 1) play.send();
    for (const { id } of [first!, second!]) {
      expect(issuesOf(play.state, id).sort()).toEqual(Object.keys(BASIC).sort());
    }
  }, 30_000);
});
