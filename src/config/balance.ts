/**
 * Every balance number and table of the game (design spec, sections 4 to 10).
 *
 * Money is in whole euro cents. Chances and speed bonuses are fractions of 1.
 * Task times are in real seconds; deadlines are in game days. Weekdays count from Monday = 0.
 * Tables are keyed by the contract unions, so a missing entry fails to compile.
 */
import type {
  Department, DistrictType, Feature, IssueType, MeetingResponse, OwnerId, Severity, Size, Specialty,
  Task, TaskKind, Trait,
} from '../contracts/types.ts';

type BySize<T> = Record<Size, T>;
type Where = { place: Task['place']; department: Department | null };

// ---------------------------------------------------------------------------
// Time, travel and town (sections 4 and 5)
// ---------------------------------------------------------------------------

export const TIME = {
  secondsPerDay: 30,
  ticksPerSecond: 10,
  ticksPerDay: 300,
  daysPerWeek: 7,
  /** Day 0 (shown to the player as day 1) is a Monday. */
  firstWeekday: 0,
} as const;

export const TRAVEL = {
  /** Along roads, before the vehicle upgrade. */
  tilesPerSecond: 5,
} as const;

/** Company-wide. `levels[n]` is the step from vehicle level n to n + 1; bonuses add up. */
export const VEHICLES = {
  levels: [
    { costCents: 40_000, speedBonus: 0.25 },
    { costCents: 90_000, speedBonus: 0.25 },
  ],
} as const;

export const SHOPS = {
  /** Lots offered for the first, free shop. */
  firstShopChoices: 3,
  /** Shop number n (n >= 2) costs extraShopBaseCents * extraShopGrowth^(n - 2). */
  extraShopBaseCents: 150_000,
  extraShopGrowth: 1.8,
  weeklyRentCents: 5_000,
} as const;

export const TOWN = {
  districtTiles: 24,
  /** Roads run at row and column 0, plus this many random rows and columns. */
  extraRoadsPerAxis: 2,
  shopLotsPerDistrict: 3,
  buildingLotsPerDistrict: 24,
} as const;

export const DISTRICT_OPENING = {
  start: 'oldQuarter' as DistrictType,
  /** Both conditions must hold. */
  thresholds: {
    riverside: { buildings: 4, reputation: 55 },
    highRises: { buildings: 10, reputation: 65 },
  } satisfies Record<Exclude<DistrictType, 'oldQuarter'>, { buildings: number; reputation: number }>,
  /** After the High Rises: one more district, of a random type, every this many buildings. */
  furtherEveryBuildings: 8,
  maxPerDay: 1,
};

export const DISTRICTS: Record<DistrictType, {
  weightMultipliers: Partial<Record<IssueType, number>>;
  /** Features buildings get here on top of SIZE_FEATURES. */
  extraFeatures: Partial<BySize<readonly Feature[]>>;
}> = {
  oldQuarter: { weightMultipliers: { leakingPipe: 2 }, extraFeatures: {} },
  riverside: { weightMultipliers: { pumpFailure: 2 }, extraFeatures: { M: ['pump'] } },
  highRises: { weightMultipliers: { stuckElevator: 2, elevatorCrash: 2, alarmFault: 2 }, extraFeatures: {} },
};

export const SIZE_FEATURES: BySize<readonly Feature[]> = {
  S: [],
  M: ['elevator'],
  L: ['elevator', 'pump', 'alarm'],
};

// ---------------------------------------------------------------------------
// Tasks and issues (sections 6 and 7)
// ---------------------------------------------------------------------------

/**
 * One entry per task kind. A task's `baseSeconds` comes from here (or ISSUES),
 * it is due `dueDays` after creation and adds `angerPerDayLate` at each day rollover while overdue.
 */
export const TASKS = {
  bill: {
    place: 'shop',
    department: 'office',
    seconds: 5,
    overdueSeconds: 10,
    dueDays: 7,
    angerPerDayLate: 4,
    perWeek: { S: 2, M: 3, L: 4 } satisfies BySize<number>,
    /** All the week's bills arrive on this weekday. */
    weekday: 0,
    /** The first bills of each week pay for these supplies, one each; the rest are for services. */
    utilities: ['power', 'water'],
    /** An unpaid power or water bill this many days overdue cuts the supply. */
    cutAfterDaysOverdue: 3,
  },
  email: {
    place: 'shop',
    department: 'office',
    seconds: 4,
    dueDays: 3,
    angerPerDayLate: 3,
    /** Average; arrivals are random. */
    perWeek: { S: 1, M: 4, L: 8 } satisfies BySize<number>,
  },
  cleaning: {
    place: 'site',
    department: 'cleaning',
    seconds: { S: 7, M: 20, L: 40 } satisfies BySize<number>,
    /** Tuesday and Friday. */
    weekdays: [1, 4],
    dueDays: 3,
    angerPerDayLate: 3,
  },
  /** Time, deadline and anger depend on the issue: see ISSUES and SEVERITIES. */
  issue: {
    place: 'site',
    department: 'maintenance',
    /** Average; arrivals are random. */
    perWeek: { S: 0.7, M: 3, L: 6 } satisfies BySize<number>,
  },
  /** Arrival rate and unlocks: see PROPOSALS. An expired request adds no anger. */
  proposal: {
    place: 'shop',
    department: 'office',
    seconds: { S: 10, M: 20, L: 35 } satisfies BySize<number>,
    dueDays: 4,
    angerPerDayLate: 0,
  },
  /** Always outsourced; arranging it earns the commission. */
  majorRepair: {
    place: 'shop',
    department: 'office',
    seconds: 10,
    /** Chance per building in each period. */
    chancePerPeriod: 0.25,
    periodDays: 28,
    dueDays: 7,
    angerPerDayLate: 5,
    commissionCents: { S: 8_000, M: 20_000, L: 50_000 } satisfies BySize<number>,
  },
  /** Created by a meeting promise; its deadline is MEETING.promiseDueDays. */
  inspection: {
    place: 'site',
    department: null,
    seconds: 10,
  },
  /** The deadline is the end of the next day. Only the player can attend. */
  meeting: {
    place: 'site',
    department: null,
    dueDays: 2,
  },
} as const satisfies Record<TaskKind, Where & Record<string, unknown>>;

export const ISSUES: Record<IssueType, {
  severity: Severity;
  /** Relative chance, before district multipliers and excluding issues the building cannot have. */
  weight: number;
  seconds: number;
  specialty: Specialty | null;
  needs: Feature | null;
}> = {
  brokenGlass: { severity: 'minor', weight: 25, seconds: 8, specialty: null, needs: null },
  stuckDoor: { severity: 'minor', weight: 25, seconds: 8, specialty: null, needs: null },
  deadLight: { severity: 'minor', weight: 20, seconds: 6, specialty: 'electricity', needs: null },
  leakingPipe: { severity: 'moderate', weight: 10, seconds: 18, specialty: 'water', needs: null },
  alarmFault: { severity: 'moderate', weight: 8, seconds: 15, specialty: 'electricity', needs: 'alarm' },
  stuckElevator: { severity: 'moderate', weight: 8, seconds: 25, specialty: 'electricity', needs: 'elevator' },
  powerFailure: { severity: 'severe', weight: 3, seconds: 35, specialty: 'electricity', needs: null },
  waterFailure: { severity: 'severe', weight: 3, seconds: 35, specialty: 'water', needs: null },
  pumpFailure: { severity: 'severe', weight: 3, seconds: 35, specialty: 'water', needs: 'pump' },
  elevatorCrash: { severity: 'severe', weight: 1, seconds: 45, specialty: 'electricity', needs: 'elevator' },
  fire: { severity: 'severe', weight: 0.3, seconds: 60, specialty: null, needs: null },
};

export const SEVERITIES: Record<Severity, {
  /** Higher is more urgent. */
  rank: number;
  dueDays: number;
  angerPerDayLate: number;
}> = {
  minor: { rank: 1, dueDays: 5, angerPerDayLate: 2 },
  moderate: { rank: 2, dueDays: 3, angerPerDayLate: 5 },
  severe: { rank: 3, dueDays: 1, angerPerDayLate: 25 },
};

/** A badly repaired issue comes back this many days later. The chance is in STARS. */
export const RELAPSE_DELAY_DAYS = { min: 3, max: 14 } as const;

// ---------------------------------------------------------------------------
// Anger and the owners' meeting (section 8)
// ---------------------------------------------------------------------------

export const ANGER = {
  min: 0,
  max: 100,
  /** At a rollover with nothing overdue. */
  coolPerCalmDay: 3,
  meetingAt: 100,
  logDays: 28,
} as const;

export const MEETING = {
  maxComplaints: 3,
  answerSeconds: 12,
  timeoutScore: -1,
  /** Passing needs a total of at least the number of complaints plus this. */
  passMargin: 1,
  scores: {
    amelia: { apologise: 2, evidence: 1, promise: 1, blame: -1 },
    fonseca: { apologise: 0, evidence: 2, promise: 1, blame: -1 },
    vasconcelos: { apologise: -1, evidence: 1, promise: 2, blame: 0 },
    cardoso: { apologise: 1, evidence: 0, promise: -1, blame: 2 },
  } satisfies Record<OwnerId, Record<MeetingResponse, number>>,
  /** Replaces the owner's evidence score while the problem is still open. */
  openProblemEvidenceScore: -1,
  promiseDueDays: 2,
  brokenPromiseAnger: 40,
  angerAfterWin: 40,
  // Losing costs REPUTATION.lossPerLostBuilding.
} as const;

// ---------------------------------------------------------------------------
// Contracts and money (section 9)
// ---------------------------------------------------------------------------

/**
 * workSeconds   = bills * bill + emails * email + cleanings * cleaning + issueRate * averageIssueTime
 * travelSeconds = (baseTripsPerWeek + issueRate) * distance / TRAVEL.tilesPerSecond
 * suggestedFee  = round to roundToCents (centsPerSecond * (work + travel) * sizeFactor)
 * winChance     = 1 / (1 + e^(steepness * (ratio - midpoint)))
 * midpoint      = midpointBase + (reputation - reputationPivot) / reputationDivisor
 */
export const PRICING = {
  baseTripsPerWeek: 2,
  centsPerSecond: 200,
  roundToCents: 500,
  sizeFactor: { S: 1, M: 1.1, L: 1.2 } satisfies BySize<number>,
  /** Distance to the nearest shop used by the spec's example fees. */
  referenceDistanceTiles: 12,
  midpointBase: 1.12,
  reputationPivot: 50,
  reputationDivisor: 250,
  steepness: 7.06,
} as const;

export const PROPOSALS = {
  /** Requests per day = 1 / baseIntervalDays * (rateReputationOffset + reputation / rateReputationDivisor). */
  baseIntervalDays: 5,
  rateReputationOffset: 0.1,
  rateReputationDivisor: 100,
  maxOpen: 3,
  /** Buildings managed before requests of this size appear. */
  unlockAtBuildings: { S: 0, M: 3, L: 6 } satisfies BySize<number>,
  answerDelayDays: 1,
  defaultAutoPricePercent: 100,
  /** The percentages the player may set. */
  autoPricePercent: { min: 1, max: 500 },
} as const;

/** A new company. Its one building is in DISTRICT_OPENING.start, at the suggested fee. */
export const START = {
  cashCents: 50_000,
  reputation: 50,
  buildingSize: 'S' as Size,
};

export const CASH = {
  /** Fees, wages, weekend pay and rent are settled when this day, a Sunday, ends. */
  paydayWeekday: 6,
  /** Game over with no buildings and cash at or below this. */
  gameOverAtCents: 0,
} as const;

export const REPUTATION = {
  min: 0,
  max: 100,
  calmAngerBelow: 30,
  gainPerCalmBuildingPerWeek: 0.5,
  lossPerLostBuilding: 15,
} as const;

export const SELLING = {
  minBuildings: 5,
  /** Value = profitMultiple * average weekly profit over the last averageWeeks weeks. */
  profitMultiple: 8,
  averageWeeks: 4,
  minValueCents: 0,
} as const;

// ---------------------------------------------------------------------------
// Workers (section 10)
// ---------------------------------------------------------------------------

export const HIRING = {
  candidates: 6,
  /** The marketplace is refreshed every Monday. */
  refreshWeekday: 0,
  starsPerDepartment: { min: 0, max: 3 },
  totalStars: { min: 1, max: 5 },
  /** Weekly wage = baseWageCents + wagePerStarCents * total stars. */
  baseWageCents: 6_000,
  wagePerStarCents: 3_000,
  hiringCostWeeks: 1,
  /** Per working day. */
  absenceChance: 0.05,
  /** Chance that a candidate has a trait. A starting value, not from the spec; to be tuned. */
  traitChance: 0.3,
} as const;

export type StarCount = 0 | 1 | 2 | 3;

/** By stars in the task's department. returnChance applies to repaired issues. */
export const STARS: Record<StarCount, { timeFactor: number; returnChance: number }> = {
  0: { timeFactor: 2, returnChance: 0.4 },
  1: { timeFactor: 1.5, returnChance: 0.25 },
  2: { timeFactor: 1, returnChance: 0.1 },
  3: { timeFactor: 0.8, returnChance: 0.05 },
};

/** The player never fails the accuracy check. How fast they work depends on their skills. */
export const PLAYER: { accuracy: number } = { accuracy: 1 };

export type SkillLevel = 1 | 2 | 3 | 4 | 5;

/**
 * The player's skill in each department. A finished task gives pointsPerSecond for each second of its
 * baseSeconds. timeFactor applies to tasks of the department, returnChance to repaired issues (maintenance).
 * Level 3 is the pace of samples, tests and old saves. All levels are alike until learning is in the game.
 */
export const SKILLS: {
  maxLevel: SkillLevel;
  pointsPerSecond: number;
  levels: Record<SkillLevel, { fromPoints: number; timeFactor: number; returnChance: number }>;
} = {
  maxLevel: 5,
  pointsPerSecond: 1,
  levels: {
    1: { fromPoints: 0, timeFactor: 1, returnChance: 0.1 },
    2: { fromPoints: 12, timeFactor: 1, returnChance: 0.1 },
    3: { fromPoints: 80, timeFactor: 1, returnChance: 0.1 },
    4: { fromPoints: 250, timeFactor: 1, returnChance: 0.1 },
    5: { fromPoints: 700, timeFactor: 1, returnChance: 0.1 },
  },
};

export const TRAITS: Record<Trait, {
  neverAbsent: boolean;
  /** Full weekend ability at normal pay, with both weekend days on by default. */
  noWeekendPenalty: boolean;
  speedBonus: number;
  accuracyBonus: number;
}> = {
  relentless: { neverAbsent: true, noWeekendPenalty: true, speedBonus: 0, accuracyBonus: 0 },
  quick: { neverAbsent: false, noWeekendPenalty: false, speedBonus: 0.1, accuracyBonus: 0 },
  careful: { neverAbsent: false, noWeekendPenalty: false, speedBonus: 0, accuracyBonus: 0.05 },
};

export type UpgradeLevel = 1 | 2 | 3 | 4 | 5;

/**
 * costCents is the price of reaching that level from the one below.
 * Speed divides task time (not travel). Accuracy is the chance a task succeeds first time, capped at 1.
 */
export const UPGRADES: {
  maxLevel: UpgradeLevel;
  speed: Record<UpgradeLevel, { multiplier: number; costCents: number }>;
  accuracy: Record<UpgradeLevel, { chance: number; costCents: number }>;
} = {
  maxLevel: 5,
  speed: {
    1: { multiplier: 1, costCents: 0 },
    2: { multiplier: 1.25, costCents: 15_000 },
    3: { multiplier: 1.5, costCents: 27_000 },
    4: { multiplier: 1.75, costCents: 48_600 },
    5: { multiplier: 2, costCents: 87_500 },
  },
  accuracy: {
    1: { chance: 0.8, costCents: 0 },
    2: { chance: 0.85, costCents: 4_000 },
    3: { chance: 0.9, costCents: 6_400 },
    4: { chance: 0.95, costCents: 10_200 },
    5: { chance: 1, costCents: 16_400 },
  },
};

/** Permanent. timeFactor and returnChance apply to issues of the chosen specialty. */
export const SPECIALIZATION = {
  minMaintenanceStars: 2,
  costCents: 60_000,
  timeFactor: 0.7,
  returnChance: 0.02,
} as const;

/** Penalties do not apply to traits with noWeekendPenalty. Accuracy is unchanged. */
export const WEEKENDS = {
  weekdays: { sat: 5, sun: 6 },
  /** A weekend day pays payMultiplier * weekly wage / wageDaysPerWeek. */
  payMultiplier: 1.5,
  wageDaysPerWeek: 5,
  speedFactor: 0.5,
  /** Applied to stars for the return chance only, rounded down. No specialist bonus. */
  starsFactor: 0.5,
} as const;
