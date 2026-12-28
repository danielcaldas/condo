import { describe, expect, it } from 'vitest';
import * as b from './balance.ts';

describe('balance: time, travel, shops and town (spec 4 and 5)', () => {
  it('keeps the clock', () => {
    expect(b.TIME).toEqual({
      secondsPerDay: 30, ticksPerSecond: 10, ticksPerDay: 300, daysPerWeek: 7, firstWeekday: 0,
    });
    expect(b.TIME.ticksPerDay).toBe(b.TIME.secondsPerDay * b.TIME.ticksPerSecond);
  });

  it('keeps travel, shops and vehicles', () => {
    expect(b.TRAVEL.tilesPerSecond).toBe(5);
    expect(b.SHOPS).toMatchObject({
      firstShopChoices: 3, extraShopBaseCents: 150_000, extraShopGrowth: 1.8, weeklyRentCents: 5_000,
    });
    expect(b.VEHICLES.levels).toEqual([
      { costCents: 40_000, speedBonus: 0.25 },
      { costCents: 90_000, speedBonus: 0.25 },
    ]);
  });

  it('keeps the district layout and opening thresholds', () => {
    expect(b.TOWN).toEqual({
      districtTiles: 24, extraRoadsPerAxis: 2, shopLotsPerDistrict: 3, buildingLotsPerDistrict: 24,
    });
    expect(b.DISTRICT_OPENING).toEqual({
      start: 'oldQuarter',
      thresholds: { riverside: { buildings: 4, reputation: 55 }, highRises: { buildings: 10, reputation: 65 } },
      furtherEveryBuildings: 8,
      maxPerDay: 1,
    });
    expect(b.DISTRICTS).toEqual({
      oldQuarter: { weightMultipliers: { leakingPipe: 2 }, extraFeatures: {} },
      riverside: { weightMultipliers: { pumpFailure: 2 }, extraFeatures: { M: ['pump'] } },
      highRises: { weightMultipliers: { stuckElevator: 2, elevatorCrash: 2, alarmFault: 2 }, extraFeatures: {} },
    });
  });
});

describe('balance: tasks and issues (spec 6 and 7)', () => {
  it('keeps the task table', () => {
    const { bill, email, cleaning, issue, proposal, majorRepair, inspection, meeting } = b.TASKS;
    expect(bill).toMatchObject({
      place: 'shop', department: 'office', seconds: 5, overdueSeconds: 10, dueDays: 7, angerPerDayLate: 4,
      perWeek: { S: 2, M: 3, L: 4 }, weekday: 0, utilities: ['power', 'water'], cutAfterDaysOverdue: 3,
    });
    expect(email).toMatchObject({
      place: 'shop', department: 'office', seconds: 4, dueDays: 3, angerPerDayLate: 3, perWeek: { S: 1, M: 4, L: 8 },
    });
    expect(cleaning).toMatchObject({
      place: 'site', department: 'cleaning', seconds: { S: 7, M: 20, L: 40 }, weekdays: [1, 4], dueDays: 3,
      angerPerDayLate: 3,
    });
    expect(issue).toMatchObject({ place: 'site', department: 'maintenance', perWeek: { S: 0.7, M: 3, L: 6 } });
    expect(proposal).toMatchObject({
      place: 'shop', department: 'office', seconds: { S: 10, M: 20, L: 35 }, dueDays: 4, angerPerDayLate: 0,
    });
    expect(majorRepair).toMatchObject({
      place: 'shop', department: 'office', seconds: 10, chancePerPeriod: 0.25, periodDays: 28, dueDays: 7,
      angerPerDayLate: 5, commissionCents: { S: 8_000, M: 20_000, L: 50_000 },
    });
    expect(inspection).toMatchObject({ place: 'site', department: null, seconds: 10 });
    expect(meeting).toMatchObject({ place: 'site', department: null, dueDays: 2 });
  });

  it('keeps the features of each size', () => {
    expect(b.SIZE_FEATURES).toEqual({ S: [], M: ['elevator'], L: ['elevator', 'pump', 'alarm'] });
  });

  it('keeps the issue table', () => {
    const rows = Object.entries(b.ISSUES).map(([type, i]) => [type, i.severity, i.weight, i.seconds, i.specialty, i.needs]);
    expect(rows).toEqual([
      ['brokenGlass', 'minor', 25, 8, null, null],
      ['stuckDoor', 'minor', 25, 8, null, null],
      ['deadLight', 'minor', 20, 6, 'electricity', null],
      ['leakingPipe', 'moderate', 10, 18, 'water', null],
      ['alarmFault', 'moderate', 8, 15, 'electricity', 'alarm'],
      ['stuckElevator', 'moderate', 8, 25, 'electricity', 'elevator'],
      ['powerFailure', 'severe', 3, 35, 'electricity', null],
      ['waterFailure', 'severe', 3, 35, 'water', null],
      ['pumpFailure', 'severe', 3, 35, 'water', 'pump'],
      ['elevatorCrash', 'severe', 1, 45, 'electricity', 'elevator'],
      ['fire', 'severe', 0.3, 60, null, null],
    ]);
  });

  it('keeps severities and the return window', () => {
    expect(b.SEVERITIES).toEqual({
      minor: { rank: 1, dueDays: 5, angerPerDayLate: 2 },
      moderate: { rank: 2, dueDays: 3, angerPerDayLate: 5 },
      severe: { rank: 3, dueDays: 1, angerPerDayLate: 25 },
    });
    expect(b.RELAPSE_DELAY_DAYS).toEqual({ min: 3, max: 14 });
  });
});

describe('balance: anger and meeting (spec 8)', () => {
  it('keeps anger limits', () => {
    expect(b.ANGER).toEqual({ min: 0, max: 100, coolPerCalmDay: 3, meetingAt: 100, logDays: 28 });
  });

  it('keeps the meeting rules and scores', () => {
    expect(b.MEETING).toMatchObject({
      maxComplaints: 3, answerSeconds: 12, timeoutScore: -1, passMargin: 1, openProblemEvidenceScore: -1,
      promiseDueDays: 2, brokenPromiseAnger: 40, angerAfterWin: 40,
    });
    expect(b.MEETING.scores).toEqual({
      amelia: { apologise: 2, evidence: 1, promise: 1, blame: -1 },
      fonseca: { apologise: 0, evidence: 2, promise: 1, blame: -1 },
      vasconcelos: { apologise: -1, evidence: 1, promise: 2, blame: 0 },
      cardoso: { apologise: 1, evidence: 0, promise: -1, blame: 2 },
    });
  });
});

describe('balance: contracts and money (spec 9)', () => {
  it('keeps the pricing formula', () => {
    expect(b.PRICING).toEqual({
      baseTripsPerWeek: 2, centsPerSecond: 200, roundToCents: 500, sizeFactor: { S: 1, M: 1.1, L: 1.2 },
      referenceDistanceTiles: 12, midpointBase: 1.12, reputationPivot: 50, reputationDivisor: 250, steepness: 7.06,
    });
  });

  it('keeps proposals', () => {
    expect(b.PROPOSALS).toEqual({
      baseIntervalDays: 5, rateReputationOffset: 0.1, rateReputationDivisor: 100, maxOpen: 3,
      unlockAtBuildings: { S: 0, M: 3, L: 6 }, answerDelayDays: 1, defaultAutoPricePercent: 100,
      autoPricePercent: { min: 1, max: 500 },
    });
  });

  it('keeps cash, reputation and selling', () => {
    expect(b.START).toEqual({ cashCents: 50_000, reputation: 50, buildingSize: 'S' });
    expect(b.CASH).toEqual({ paydayWeekday: 6, gameOverAtCents: 0 });
    expect(b.REPUTATION).toEqual({
      min: 0, max: 100, calmAngerBelow: 30, gainPerCalmBuildingPerWeek: 0.5, lossPerLostBuilding: 15,
    });
    expect(b.SELLING).toEqual({ minBuildings: 5, profitMultiple: 8, averageWeeks: 4, minValueCents: 0 });
  });
});

describe('balance: workers (spec 10)', () => {
  it('keeps hiring', () => {
    expect(b.HIRING).toEqual({
      candidates: 6, refreshWeekday: 0, starsPerDepartment: { min: 0, max: 3 }, totalStars: { min: 1, max: 5 },
      baseWageCents: 6_000, wagePerStarCents: 3_000, hiringCostWeeks: 1,
      absenceChance: 0.05, traitChance: 0.3,
    });
  });

  it('keeps stars, the player and traits', () => {
    expect(b.STARS).toEqual({
      0: { timeFactor: 2, returnChance: 0.4 },
      1: { timeFactor: 1.5, returnChance: 0.25 },
      2: { timeFactor: 1, returnChance: 0.1 },
      3: { timeFactor: 0.8, returnChance: 0.05 },
    });
    expect(b.PLAYER).toEqual({ accuracy: 1 });
    expect(b.TRAITS).toEqual({
      relentless: { neverAbsent: true, noWeekendPenalty: true, speedBonus: 0, accuracyBonus: 0 },
      quick: { neverAbsent: false, noWeekendPenalty: false, speedBonus: 0.1, accuracyBonus: 0 },
      careful: { neverAbsent: false, noWeekendPenalty: false, speedBonus: 0, accuracyBonus: 0.05 },
    });
  });

  it('keeps the skills of the player, slower than before at the start and faster later', () => {
    expect(b.SKILLS).toEqual({
      maxLevel: 5,
      pointsPerSecond: 1,
      levels: {
        1: { fromPoints: 0, timeFactor: 1.25, returnChance: 0.15 },
        2: { fromPoints: 12, timeFactor: 1.1, returnChance: 0.12 },
        3: { fromPoints: 80, timeFactor: 1, returnChance: 0.1 },
        4: { fromPoints: 250, timeFactor: 0.9, returnChance: 0.07 },
        5: { fromPoints: 700, timeFactor: 0.8, returnChance: 0.05 },
      },
    });
  });

  it('keeps upgrades, specialization and weekends', () => {
    expect(b.UPGRADES.maxLevel).toBe(5);
    expect(Object.values(b.UPGRADES.speed)).toEqual([
      { multiplier: 1, costCents: 0 },
      { multiplier: 1.25, costCents: 15_000 },
      { multiplier: 1.5, costCents: 27_000 },
      { multiplier: 1.75, costCents: 48_600 },
      { multiplier: 2, costCents: 87_500 },
    ]);
    expect(Object.values(b.UPGRADES.accuracy)).toEqual([
      { chance: 0.8, costCents: 0 },
      { chance: 0.85, costCents: 4_000 },
      { chance: 0.9, costCents: 6_400 },
      { chance: 0.95, costCents: 10_200 },
      { chance: 1, costCents: 16_400 },
    ]);
    expect(b.SPECIALIZATION).toEqual({
      minMaintenanceStars: 2, costCents: 60_000, timeFactor: 0.7, returnChance: 0.02,
    });
    expect(b.WEEKENDS).toEqual({
      weekdays: { sat: 5, sun: 6 }, payMultiplier: 1.5, wageDaysPerWeek: 5, speedFactor: 0.5, starsFactor: 0.5,
    });
  });
});
