import { describe, expect, it } from 'vitest';
import type { Candidate, DistrictType, Feature, ProposalLines, Size } from '../contracts/types.ts';
import {
  averageIssueSeconds, issueWeights, nextShopCents, suggestedLines, totalOf, weekendDayCents,
  weeklyWageCents, winChance,
} from './money.ts';

const S: Feature[] = [];
const M: Feature[] = ['elevator'];
const L: Feature[] = ['elevator', 'pump', 'alarm'];

/** Raw weights of a building with no special features; they add up to 86.3. */
const BASIC = {
  brokenGlass: 25,
  stuckDoor: 25,
  deadLight: 20,
  leakingPipe: 10,
  powerFailure: 3,
  waterFailure: 3,
  fire: 0.3,
};

function expectShares(actual: Record<string, number>, raw: Record<string, number>, sum: number): void {
  expect(Object.keys(actual).sort()).toEqual(Object.keys(raw).sort());
  for (const [issue, weight] of Object.entries(raw)) expect(actual[issue]).toBeCloseTo(weight / sum, 10);
}

describe('issueWeights', () => {
  it('leaves out issues that need a missing feature, and renormalizes', () => {
    expectShares(issueWeights(S, null), BASIC, 86.3);
    expectShares(issueWeights(M, null), { ...BASIC, stuckElevator: 8, elevatorCrash: 1 }, 95.3);
    expectShares(
      issueWeights(L, null),
      { ...BASIC, stuckElevator: 8, elevatorCrash: 1, alarmFault: 8, pumpFailure: 3 },
      106.3,
    );
  });

  it('doubles leaks in the old quarter', () => {
    expectShares(issueWeights(S, 'oldQuarter'), { ...BASIC, leakingPipe: 20 }, 96.3);
  });

  it('doubles pump failures by the riverside', () => {
    expectShares(
      issueWeights(['elevator', 'pump'], 'riverside'),
      { ...BASIC, stuckElevator: 8, elevatorCrash: 1, pumpFailure: 6 },
      101.3,
    );
  });

  it('doubles elevator and alarm issues among the high rises', () => {
    expectShares(
      issueWeights(L, 'highRises'),
      { ...BASIC, stuckElevator: 16, elevatorCrash: 2, alarmFault: 16, pumpFailure: 3 },
      123.3,
    );
  });

  it('does not add an issue through a district when the feature is missing', () => {
    expectShares(issueWeights(S, 'highRises'), BASIC, 86.3);
    expectShares(issueWeights(S, 'riverside'), BASIC, 86.3);
  });
});

describe('averageIssueSeconds', () => {
  it('weighs the time of each possible issue', () => {
    expect(averageIssueSeconds(S, null)).toBeCloseTo(928 / 86.3, 10);
    expect(averageIssueSeconds(M, null)).toBeCloseTo(1173 / 95.3, 10);
    expect(averageIssueSeconds(L, null)).toBeCloseTo(1398 / 106.3, 10);
  });

  it('uses the district weights', () => {
    expect(averageIssueSeconds(S, 'oldQuarter')).toBeCloseTo(1108 / 96.3, 10);
    expect(averageIssueSeconds(L, 'highRises')).toBeCloseTo(1763 / 123.3, 10);
  });
});

const euros = (management: number, cleaning: number, maintenance: number, others: number): ProposalLines => ({
  management: management * 100,
  cleaning: cleaning * 100,
  maintenance: maintenance * 100,
  others: others * 100,
});

describe('suggestedLines', () => {
  it.each([
    ['S', S, 115],
    ['M', M, 230],
    ['L', L, 445],
  ] as const)('suggests the fee of the spec for size %s at 12 tiles', (size, features, fee) => {
    expect(totalOf(suggestedLines(size, features, null, 12))).toBe(fee * 100);
  });

  it('splits the fee by the parts of the formula, the remainder going to management', () => {
    // S: management 18s, cleaning 20s, maintenance 10.753s, travel 9s
    expect(suggestedLines('S', S, null, 12)).toEqual(euros(38, 39, 21, 17));
    // M: management 31s, cleaning 40s, maintenance 22.155s, travel 11.4s
    expect(suggestedLines('M', M, null, 12)).toEqual(euros(70, 87, 48, 25));
    // L: management 52s, cleaning 80s, maintenance 39.454s, travel 15s
    expect(suggestedLines('L', L, null, 12)).toEqual(euros(126, 190, 94, 35));
  });

  it('has nothing for travel next to a shop', () => {
    expect(suggestedLines('S', S, null, 0)).toEqual(euros(37, 41, 22, 0));
  });

  it('asks more for a building far from a shop', () => {
    expect(suggestedLines('S', S, null, 40)).toEqual(euros(39, 40, 21, 60));
  });

  it('uses the issues of the district', () => {
    expect(suggestedLines('S', S, 'oldQuarter', 12)).toEqual(euros(37, 39, 22, 17));
    expect(totalOf(suggestedLines('L', L, 'highRises', 12))).toBe(45_500);
  });

  it.each([
    ['S', S, 0, 100], ['S', S, 40, 160],
    ['M', M, 0, 205], ['M', M, 40, 290],
    ['L', L, 0, 410], ['L', L, 40, 530],
  ] as const)('adds up to the fee for size %s, case %#', (size, features, distance, fee) => {
    expect(totalOf(suggestedLines(size, features, null, distance))).toBe(fee * 100);
  });

  it('always has whole euro lines adding up to a multiple of 5 euros', () => {
    const sizes: [Size, Feature[]][] = [['S', S], ['M', M], ['L', L]];
    const districts: (DistrictType | null)[] = [null, 'oldQuarter', 'riverside', 'highRises'];
    for (const [size, features] of sizes) {
      for (const district of districts) {
        for (let distance = 0; distance <= 100; distance++) {
          const lines = suggestedLines(size, features, district, distance);
          for (const line of Object.values(lines)) {
            expect(line % 100).toBe(0);
            expect(line).toBeGreaterThanOrEqual(0);
          }
          expect(totalOf(lines) % 500).toBe(0);
        }
      }
    }
  });
});

describe('totalOf', () => {
  it('adds the four lines', () => {
    expect(totalOf({ management: 100, cleaning: 200, maintenance: 300, others: 400 })).toBe(1000);
  });
});

describe('winChance', () => {
  it.each([[0.8, 0.91], [1, 0.7], [1.3, 0.22]])('at ratio %f and reputation 50 is about %f', (ratio, chance) => {
    expect(winChance(ratio, 50)).toBeCloseTo(chance, 2);
  });

  it('is even at the midpoint, which moves with reputation', () => {
    expect(winChance(1.12, 50)).toBeCloseTo(0.5, 10);
    expect(winChance(0.92, 0)).toBeCloseTo(0.5, 10);
    expect(winChance(1.32, 100)).toBeCloseTo(0.5, 10);
  });
});

const hire = (office: number, cleaning: number, maintenance: number, trait: Candidate['trait'] = null) => ({
  stars: { office, cleaning, maintenance },
  trait,
});

describe('weeklyWageCents', () => {
  it('is 60 euros plus 30 per star', () => {
    expect(weeklyWageCents(hire(1, 0, 0))).toBe(9_000);
    expect(weeklyWageCents(hire(2, 1, 1))).toBe(18_000);
    expect(weeklyWageCents(hire(3, 2, 0, 'relentless'))).toBe(21_000);
  });
});

describe('weekendDayCents', () => {
  it('pays one and a half fifths of the weekly wage', () => {
    expect(weekendDayCents(hire(1, 0, 0))).toBe(2_700);
    expect(weekendDayCents(hire(3, 2, 0))).toBe(6_300);
    expect(weekendDayCents(hire(3, 2, 0, 'quick'))).toBe(6_300);
  });

  it('pays a relentless worker one fifth', () => {
    expect(weekendDayCents(hire(3, 2, 0, 'relentless'))).toBe(4_200);
  });
});

describe('nextShopCents', () => {
  it('gives the first shop for free', () => {
    expect(nextShopCents(0)).toBe(0);
  });

  it('costs 1,500 euros for the second shop, then 1.8 times more each', () => {
    expect([1, 2, 3, 4].map(nextShopCents)).toEqual([150_000, 270_000, 486_000, 874_800]);
  });
});
