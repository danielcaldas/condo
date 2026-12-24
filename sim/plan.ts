/**
 * What a competent person works out before spending money: how long the week's work takes, how much
 * of it the staff takes over, and what would take over more for the least money.
 *
 * It reads only what the windows show (buildings, distances, stars, prices, wages) and the task
 * tables, which a player knows after a few weeks.
 */
import {
  HIRING, ISSUES, PROPOSALS, SHOPS, SIZE_FEATURES, SPECIALIZATION, STARS, type StarCount, TASKS, TIME, TRAITS, TRAVEL, UPGRADES,
  type UpgradeLevel, VEHICLES,
} from '../src/config/balance.ts';
import type { Command } from '../src/contracts/api.ts';
import type {
  Candidate, Department, Feature, GameState, Lot, Size, Specialty, Tile, Worker,
} from '../src/contracts/types.ts';
import { accessOf, nearestShopAccess } from '../src/engine/core/routes.ts';
import { lotById } from '../src/engine/helpers.ts';
import { averageIssueSeconds, issueWeights, nextShopCents, weekendDayCents, weeklyWageCents } from '../src/rules/money.ts';
import { roadDistance } from '../src/town/roads.ts';
import { HUMAN } from './human.ts';
import type { Strategy } from './strategies.ts';

const DEPARTMENTS: readonly Department[] = ['office', 'cleaning', 'maintenance'];
const sum = <T>(list: readonly T[], value: (entry: T) => number) => list.reduce((total, entry) => total + value(entry), 0);

/** The player works every day. */
const OWN_WEEK = TIME.daysPerWeek * TIME.secondsPerDay;

// The tables do not change during a run, and these take a while.
const issueSeconds = new Map<string, number>();
const shares = new Map<Specialty, number>();

function averageRepair(features: readonly Feature[]): number {
  const key = features.join();
  let seconds = issueSeconds.get(key);
  if (seconds === undefined) issueSeconds.set(key, seconds = averageIssueSeconds(features, null));
  return seconds;
}

/** The share of repair time that goes into issues of this specialty. */
function specialtyShare(specialty: Specialty): number {
  let share = shares.get(specialty);
  if (share === undefined) {
    const issues = Object.entries(issueWeights([], null)) as [keyof typeof ISSUES, number][];
    const matching = issues.filter(([issue]) => ISSUES[issue].specialty === specialty);
    const seconds = (list: typeof issues) => list.reduce((total, [issue, part]) => total + part * ISSUES[issue].seconds, 0);
    shares.set(specialty, share = seconds(matching) / seconds(issues));
  }
  return share;
}

/** One department's week, for the whole company. */
export interface Need { count: number; work: number; tiles: number }
export type Needs = Record<Department, Need>;

/** What the plan needs to know about a worker, employed or not. */
export type Staff = Pick<Worker, 'stars' | 'trait' | 'speedLevel' | 'accuracyLevel' | 'specialty' | 'departments'>;

export interface Investment {
  command: Command;
  cents: number;
  /** What it costs every week from now on. */
  weeklyCents: number;
  /** Seconds of the player's week it frees. */
  gain: number;
}

/** Whatever brings work every week: a building, or a part of one that is only expected. */
interface Load { size: Size; features: readonly Feature[]; tiles: number; share: number }

const tilesToShop = (state: GameState, access: Tile): number =>
  roadDistance(state.town, access, nearestShopAccess(state, access)!);

/** How far a place is from the nearest shop. */
type Distance = (access: Tile) => number;

function currentLoads(state: GameState, distance: Distance): Load[] {
  return state.buildings.map((building) => (
    { size: building.size, features: building.features, tiles: distance(accessOf(state, building)), share: 1 }
  ));
}

/** What a company of this many buildings may be asked for. */
const sizesOffered = ({ buildings }: GameState): Size[] => (Object.keys(PROPOSALS.unlockAtBuildings) as Size[])
  .filter((size) => buildings.length >= PROPOSALS.unlockAtBuildings[size]);

/**
 * The company as it would be with one building more: what it has, every offer that waits for its
 * answer, as if accepted, and one new building of any size it may be asked for.
 */
function loadsWithOneMore(state: GameState, distance: Distance): Load[] {
  const loads = currentLoads(state, distance);
  for (const { status, lotId, size, features } of state.proposals) {
    if (status === 'sent') loads.push({ size, features, tiles: distance(lotById(state, lotId).access), share: 1 });
  }
  // It can be anywhere in the town, so as far away as its building lots are on average.
  const lots = state.town.districts.flatMap((district) => district.lots.filter((lot) => lot.kind === 'building'));
  const tiles = sum(lots, (lot) => distance(lot.access)) / lots.length;
  const sizes = sizesOffered(state);
  return [...loads, ...sizes.map((size) => ({ size, features: SIZE_FEATURES[size], tiles, share: 1 / sizes.length }))];
}

/** The week's work for these buildings. */
export function weeklyNeeds(loads: readonly Load[]): Needs {
  const office: Need = { count: 0, work: 0, tiles: 0 };
  const cleaning: Need = { count: 0, work: 0, tiles: 0 };
  const maintenance: Need = { count: 0, work: 0, tiles: 0 };
  for (const { size, features, tiles, share } of loads) {
    // There and back.
    const trip = 2 * tiles;
    const bills = share * TASKS.bill.perWeek[size];
    const emails = share * TASKS.email.perWeek[size];
    office.count += bills + emails;
    office.work += bills * TASKS.bill.seconds + emails * TASKS.email.seconds;
    const cleanings = share * TASKS.cleaning.weekdays.length;
    cleaning.count += cleanings;
    cleaning.work += cleanings * TASKS.cleaning.seconds[size];
    cleaning.tiles += cleanings * trip;
    const issues = share * TASKS.issue.perWeek[size];
    maintenance.count += issues;
    maintenance.work += issues * averageRepair(features);
    maintenance.tiles += issues * trip;
  }
  return { office, cleaning, maintenance };
}

/** The week with one building more. Office staff also answers every request; the player stops when full. */
function needsWithOneMore(state: GameState, distance: Distance): Needs {
  const needs = weeklyNeeds(loadsWithOneMore(state, distance));
  if (!state.workers.some((worker) => worker.departments.includes('office'))) return needs;
  const sizes = sizesOffered(state);
  const requests = TIME.daysPerWeek / PROPOSALS.baseIntervalDays
    * (PROPOSALS.rateReputationOffset + state.reputation / PROPOSALS.rateReputationDivisor);
  needs.office.count += requests;
  needs.office.work += requests * sum(sizes, (size) => TASKS.proposal.seconds[size]) / sizes.length;
  return needs;
}

function tilesPerSecond(vehicleLevel: number): number {
  const bonus = VEHICLES.levels.slice(0, vehicleLevel).reduce((sum, level) => sum + level.speedBonus, 0);
  return TRAVEL.tilesPerSecond * (1 + bonus);
}

/** The pause before each task is part of the player's time. */
function playerSeconds(need: Need, speed: number): number {
  const { min, max } = HUMAN.pauseSeconds;
  return need.work + need.count * (min + max) / 2 + need.tiles / speed;
}

/** Seconds this worker needs for one second of a department's work, mistakes included. */
function timeFactor(worker: Staff, department: Department): number {
  const trait = worker.trait && TRAITS[worker.trait];
  const speed = UPGRADES.speed[worker.speedLevel as UpgradeLevel].multiplier * (1 + (trait ? trait.speedBonus : 0));
  const accuracy = Math.min(1, UPGRADES.accuracy[worker.accuracyLevel as UpgradeLevel].chance + (trait ? trait.accuracyBonus : 0));
  const skilled = department === 'maintenance' && worker.specialty
    ? 1 - (1 - SPECIALIZATION.timeFactor) * specialtyShare(worker.specialty) : 1;
  return STARS[worker.stars[department] as StarCount].timeFactor * skilled * (2 - accuracy) / speed;
}

/** Working seconds in a week. */
function secondsOf({ trait }: Staff): number {
  if (trait && TRAITS[trait].noWeekendPenalty) return TIME.daysPerWeek * TIME.secondsPerDay;
  const absent = trait && TRAITS[trait].neverAbsent ? 0 : HIRING.absenceChance;
  return 5 * TIME.secondsPerDay * (1 - absent);
}

/** A worker's week: the seconds in it, and what each department takes, the quickest first. */
interface WorkWeek { seconds: number; factors: (readonly [Department, number])[] }

export function workWeek(worker: Staff): WorkWeek {
  const factors = worker.departments.map((department) => [department, timeFactor(worker, department)] as const)
    .sort((a, b) => a[1] - b[1]);
  return { seconds: secondsOf(worker), factors };
}

/** Seconds of work a week that the staff leaves to the player, counting on `staffShare` of their time. */
export function leftForPlayer(needs: Needs, staff: readonly WorkWeek[], vehicleLevel: number, staffShare: number): number {
  const speed = tilesPerSecond(vehicleLevel);
  const open = { office: 1, cleaning: 1, maintenance: 1 };
  // Those with a single department first: the all-rounders fill the gaps.
  for (let versatility = 1; versatility <= DEPARTMENTS.length; versatility += 1) {
    for (const worker of staff) {
      if (worker.factors.length !== versatility) continue;
      let seconds = worker.seconds * staffShare;
      for (const [department, factor] of worker.factors) {
        const all = needs[department].work * factor + needs[department].tiles / speed;
        if (all === 0 || open[department] === 0) continue;
        const share = Math.min(open[department], seconds / all);
        open[department] -= share;
        seconds -= share * all;
      }
    }
  }
  return DEPARTMENTS.reduce((total, name) => total + open[name] * playerSeconds(needs[name], speed), 0);
}

/** Wages, and the weekend pay of those who always come in. */
export function weeklyCostCents(worker: Pick<Candidate, 'stars' | 'trait'>): number {
  const weekends = worker.trait !== null && TRAITS[worker.trait].noWeekendPenalty;
  return weeklyWageCents(worker) + (weekends ? 2 * weekendDayCents(worker) : 0);
}

/** Fees less wages and rent, for a week with nothing special in it. */
export function weeklyMarginCents(state: GameState): number {
  return sum(state.buildings, (building) => building.weeklyFeeCents)
    - sum(state.workers, weeklyCostCents) - state.shops.length * SHOPS.weeklyRentCents;
}

function freeShopLots(state: GameState): Lot[] {
  const taken = new Set(state.shops.map((shop) => shop.lotId));
  return state.town.districts.flatMap((district) => district.lots.filter((lot) => lot.kind === 'shop' && !taken.has(lot.id)));
}

/** Would the work that falls to the player still fit in a week with one building more? */
export function copesWithOneMore(state: GameState): boolean {
  const needs = needsWithOneMore(state, (access) => tilesToShop(state, access));
  return leftForPlayer(needs, state.workers.map(workWeek), state.vehicleLevel, HUMAN.staffShare.coping) <= OWN_WEEK;
}

/**
 * The best use of money right now, or null when nothing is needed, affordable and worth it. It is
 * needed when the company would not cope with one building more: the test that also stops growth.
 */
export function bestInvestment(state: GameState, strategy: Strategy, coping: boolean): Investment | null {
  const needs = needsWithOneMore(state, (access) => tilesToShop(state, access));
  const { workers, vehicleLevel, cashCents } = state;
  const staffShare = coping ? HUMAN.staffShare.coping : HUMAN.staffShare.notCoping;
  const staff = workers.map(workWeek);
  const left = leftForPlayer(needs, staff, vehicleLevel, staffShare);
  if (left <= OWN_WEEK) return null;

  const margin = weeklyMarginCents(state);
  // Cash that Sunday will ask for.
  const spare = cashCents - Math.max(0, -margin);
  /** What a second of work brings in. */
  const now = weeklyNeeds(currentLoads(state, (access) => tilesToShop(state, access)));
  const rate = sum(state.buildings, (building) => building.weeklyFeeCents)
    / Math.max(1, sum(DEPARTMENTS, (name) => playerSeconds(now[name], tilesPerSecond(vehicleLevel))));

  let best: Investment | null = null;
  let bestReturn: number = HUMAN.paybackShown;
  const consider = (command: Command, cents: number, weeklyCents: number, gain: number) => {
    const back = gain * rate * HUMAN.paybackWeeks / (cents + weeklyCents * HUMAN.paybackWeeks);
    if (back < bestReturn) return;
    best = { command, cents, weeklyCents, gain };
    bestReturn = back;
  };

  for (const candidate of state.candidates) {
    const departments = strategy.hiresFor.filter((name) => candidate.stars[name] > 0);
    const cents = weeklyWageCents(candidate) * HIRING.hiringCostWeeks;
    const weeklyCents = weeklyCostCents(candidate);
    if (departments.length === 0 || cents > spare || weeklyCents > margin) continue;
    const hired: Staff = { ...candidate, departments, speedLevel: 1, accuracyLevel: 1, specialty: null };
    consider({ type: 'hire', candidateId: candidate.id }, cents, weeklyCents,
      left - leftForPlayer(needs, [...staff, workWeek(hired)], vehicleLevel, staffShare));
  }
  for (const [i, worker] of workers.entries()) {
    const improved = (change: Partial<Staff>) =>
      left - leftForPlayer(needs, staff.with(i, workWeek({ ...worker, ...change })), vehicleLevel, staffShare);
    for (const [stat, key] of [['speed', 'speedLevel'], ['accuracy', 'accuracyLevel']] as const) {
      const level = worker[key] + 1;
      if (level > UPGRADES.maxLevel) continue;
      const { costCents } = UPGRADES[stat][level as UpgradeLevel];
      if (costCents <= spare) consider({ type: 'upgrade', workerId: worker.id, stat }, costCents, 0, improved({ [key]: level }));
    }
    const mayLearn = worker.specialty === null && worker.stars.maintenance >= SPECIALIZATION.minMaintenanceStars
      && worker.departments.includes('maintenance') && SPECIALIZATION.costCents <= spare;
    if (!mayLearn) continue;
    for (const specialty of ['electricity', 'water'] as const) {
      consider({ type: 'specialize', workerId: worker.id, specialty }, SPECIALIZATION.costCents, 0, improved({ specialty }));
    }
  }

  const vehicles = VEHICLES.levels[vehicleLevel];
  if (vehicles && vehicles.costCents <= spare) {
    consider({ type: 'upgradeVehicles' }, vehicles.costCents, 0, left - leftForPlayer(needs, staff, vehicleLevel + 1, staffShare));
  }
  const shopCents = nextShopCents(state.shops.length);
  if (shopCents <= spare && SHOPS.weeklyRentCents <= margin) {
    for (const lot of freeShopLots(state)) {
      const nearer = needsWithOneMore(state, (access) =>
        Math.min(tilesToShop(state, access), roadDistance(state.town, access, lot.access)));
      consider({ type: 'buyShop', lotId: lot.id }, shopCents, SHOPS.weeklyRentCents, left - leftForPlayer(nearer, staff, vehicleLevel, staffShare));
    }
  }
  return best;
}

/** The shop lot with the shortest way to the places where buildings can be. */
export function bestFirstShop(state: GameState): Lot {
  const [district] = state.town.districts;
  const homes: Tile[] = district!.lots.filter((lot) => lot.kind === 'building').map((lot) => lot.access);
  const shops = district!.lots.filter((lot) => lot.kind === 'shop');
  const total = (shop: Lot) => sum(homes, (home) => roadDistance(state.town, home, shop.access));
  return shops.reduce((best, shop) => (total(shop) < total(best) ? shop : best));
}

/** Whoever saves the player least for their wage. */
export function leastUseful(state: GameState): Worker | null {
  const needs = weeklyNeeds(currentLoads(state, (access) => tilesToShop(state, access)));
  const { vehicleLevel, workers } = state;
  const staff = workers.map(workWeek);
  const left = leftForPlayer(needs, staff, vehicleLevel, HUMAN.staffShare.coping);
  let least: Worker | null = null;
  let lowest = Infinity;
  workers.forEach((worker, i) => {
    const without = leftForPlayer(needs, staff.toSpliced(i, 1), vehicleLevel, HUMAN.staffShare.coping);
    const value = (without - left) / weeklyCostCents(worker);
    if (value < lowest) [least, lowest] = [worker, value];
  });
  return least;
}
