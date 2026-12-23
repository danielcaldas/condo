/** Prices, wages and costs. Money is in whole cents. */
import {
  DISTRICTS, HIRING, ISSUES, PRICING, SHOPS, TASKS, TRAITS, TRAVEL, WEEKENDS,
} from '../config/balance.ts';
import type { Candidate, DistrictType, Feature, IssueType, ProposalLines, Size } from '../contracts/types.ts';

const CENTS_PER_EURO = 100;

/**
 * The share of each issue a building can have; the shares add up to 1.
 * Null means no district effect.
 */
export function issueWeights(
  features: readonly Feature[], district: DistrictType | null,
): Partial<Record<IssueType, number>> {
  const multipliers = district ? DISTRICTS[district].weightMultipliers : {};
  const weights = (Object.keys(ISSUES) as IssueType[])
    .filter((issue) => {
      const { needs } = ISSUES[issue];
      return needs === null || features.includes(needs);
    })
    .map((issue) => [issue, ISSUES[issue].weight * (multipliers[issue] ?? 1)] as const);
  const sum = weights.reduce((total, [, weight]) => total + weight, 0);
  return Object.fromEntries(weights.map(([issue, weight]) => [issue, weight / sum]));
}

export function averageIssueSeconds(features: readonly Feature[], district: DistrictType | null): number {
  const shares = Object.entries(issueWeights(features, district)) as [IssueType, number][];
  return shares.reduce((total, [issue, share]) => total + share * ISSUES[issue].seconds, 0);
}

/**
 * The suggested weekly fee, split like the work behind it. Lines are whole euros;
 * what rounding leaves over goes to management. Distance is to the nearest shop, in tiles.
 */
export function suggestedLines(
  size: Size, features: readonly Feature[], district: DistrictType | null, distance: number,
): ProposalLines {
  const issueRate = TASKS.issue.perWeek[size];
  const paperwork = TASKS.bill.perWeek[size] * TASKS.bill.seconds
    + TASKS.email.perWeek[size] * TASKS.email.seconds;
  const cleaning = TASKS.cleaning.weekdays.length * TASKS.cleaning.seconds[size];
  const maintenance = issueRate * averageIssueSeconds(features, district);
  const travel = (PRICING.baseTripsPerWeek + issueRate) * distance / TRAVEL.tilesPerSecond;

  const seconds = paperwork + cleaning + maintenance + travel;
  const raw = PRICING.centsPerSecond * seconds * PRICING.sizeFactor[size];
  const fee = Math.round(raw / PRICING.roundToCents) * PRICING.roundToCents;
  const line = (part: number) => Math.floor(fee * part / seconds / CENTS_PER_EURO) * CENTS_PER_EURO;

  const lines = { cleaning: line(cleaning), maintenance: line(maintenance), others: line(travel) };
  return { management: fee - lines.cleaning - lines.maintenance - lines.others, ...lines };
}

export function totalOf(lines: ProposalLines): number {
  return lines.management + lines.cleaning + lines.maintenance + lines.others;
}

/** Chance that a client accepts a total of `ratio` times the suggested fee. */
export function winChance(ratio: number, reputation: number): number {
  const midpoint = PRICING.midpointBase
    + (reputation - PRICING.reputationPivot) / PRICING.reputationDivisor;
  return 1 / (1 + Math.exp(PRICING.steepness * (ratio - midpoint)));
}

export function weeklyWageCents(worker: Pick<Candidate, 'stars'>): number {
  const { office, cleaning, maintenance } = worker.stars;
  return HIRING.baseWageCents + HIRING.wagePerStarCents * (office + cleaning + maintenance);
}

/** What one weekend day costs. */
export function weekendDayCents(worker: Pick<Candidate, 'stars' | 'trait'>): number {
  const multiplier = worker.trait && TRAITS[worker.trait].noWeekendPenalty ? 1 : WEEKENDS.payMultiplier;
  return Math.round(multiplier * weeklyWageCents(worker) / WEEKENDS.wageDaysPerWeek);
}

/** The price of one more shop for a company that has `owned` of them. The first is free. */
export function nextShopCents(owned: number): number {
  if (owned === 0) return 0;
  return Math.round(SHOPS.extraShopBaseCents * SHOPS.extraShopGrowth ** (owned - 1));
}
