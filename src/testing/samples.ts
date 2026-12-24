// Sample games for the windows, the map and the speed tests, built with the real town generator,
// helpers and formulas. There is no engine module yet, so tasks, workers and proposals are set
// directly. Everything random comes from the state's own generator: same call, same result.
import {
  ANGER, HIRING, ISSUES, MEETING, SEVERITIES, SHOPS, TASKS, TRAITS, TRAVEL, VEHICLES,
} from '../config/balance.ts';
import type {
  Actor, Building, Candidate, Department, GameState, Id, IssueType, Job, Lot, Proposal, Route, Size, Task,
  TaskKind, Tile, Trait, Worker,
} from '../contracts/types.ts';
import {
  addBuilding, addTask, createBaseState, distanceToNearestShop, districtTypeOfLot, featuresFor, isLotFree,
  lotById, newId, removeTasks, stopActor,
} from '../engine/helpers.ts';
import { issueWeights, suggestedLines, totalOf, weeklyWageCents } from '../rules/money.ts';
import { nextRandom, pickWeighted, randomInt } from '../rules/random.ts';
import { dayOf, days, weekdayOf } from '../rules/time.ts';
import { accuracyOf, workTicks } from '../rules/work.ts';
import { generateDistrict } from '../town/generator.ts';
import { roadDistance, roadPath } from '../town/roads.ts';
import { makeWorker, taskTiming, travelTicks } from './make.ts';

export type SampleName = 'early' | 'busy' | 'huge';

const random = (state: GameState) => () => nextRandom(state);
const between = (state: GameState, min: number, max: number) => randomInt(random(state), min, max);
const ctxOf = (state: GameState) => ({ state, emit: () => {} });

// Town and contracts

function openDistricts(state: GameState, count: number): void {
  while (state.town.districts.length < count) {
    state.town.districts.push(generateDistrict(state.seed, state.town.districts.length));
  }
}

function lotsIn(state: GameState, district: number, kind: Lot['kind']): Lot[] {
  return state.town.districts[district]!.lots.filter((lot) => lot.kind === kind);
}

function addShop(state: GameState, lot: Lot): void {
  state.shops.push({ id: newId(state, 'shop'), lotId: lot.id });
  state.phase = 'running';
}

function suggestedFor(state: GameState, lotId: Id, size: Size) {
  const district = districtTypeOfLot(state, lotId);
  return suggestedLines(size, featuresFor(size, district), district, distanceToNearestShop(state, lotId));
}

/** A new contract at the suggested fee. Add the shops first: the fee depends on the distance. */
function contract(state: GameState, lot: Lot, size: Size): Building {
  return addBuilding(ctxOf(state), { lotId: lot.id, size, weeklyFeeCents: totalOf(suggestedFor(state, lot.id, size)) });
}

// Tasks and anger

type TaskOptions = { issue?: IssueType; blockedBy?: Id; utility?: 'power' | 'water'; proposal?: Proposal };

function task(
  state: GameState, building: Building | null, kind: TaskKind, createdTick: number, options: TaskOptions = {},
): Task {
  const size = options.proposal?.size ?? building!.size;
  const { seconds, dueDays } = taskTiming(kind, options.issue ?? null, size);
  const added = addTask(ctxOf(state), {
    kind,
    buildingId: building?.id ?? null,
    proposalId: options.proposal?.id ?? null,
    issue: options.issue ?? null,
    utility: options.utility ?? null,
    blockedBy: options.blockedBy ?? null,
    baseSeconds: seconds,
    dueTick: createdTick + days(dueDays),
  });
  added.createdTick = createdTick;
  return added;
}

/** Email, issue or major repair: created some time ago, and not due yet. */
function fresh(state: GameState, building: Building, kind: TaskKind, options: TaskOptions = {}): Task {
  const span = days(taskTiming(kind, options.issue ?? null, building.size).dueDays);
  return task(state, building, kind, state.tick - between(state, 0, Math.min(span - 1, state.tick)), options);
}

function angerPerDay(kind: TaskKind, issue: IssueType | null): number {
  if (issue) return SEVERITIES[ISSUES[issue].severity].angerPerDayLate;
  const rule = TASKS[kind];
  return 'angerPerDayLate' in rule ? rule.angerPerDayLate : 0;
}

/** Today's Monday. Bills and cleanings appear only at the rollovers counted from it. */
function thisMonday(state: GameState): number {
  return dayOf(state.tick) - weekdayOf(dayOf(state.tick));
}

/** The anger log entry each rollover since the deadline left, and the anger to match. */
function logLateness(state: GameState, building: Building, late: Task): void {
  const amount = angerPerDay(late.kind, late.issue);
  for (let day = Math.ceil(late.dueTick / days(1)); day <= dayOf(state.tick); day += 1) {
    building.angerLog.push({ day, taskId: late.id, kind: late.kind, issue: late.issue, amount });
    building.anger = Math.min(100, building.anger + amount);
  }
  building.angerLog.sort((a, b) => a.day - b.day);
}

/** A bill or cleaning from the rollover of that day, as late as that makes it by now. */
function scheduled(
  state: GameState, building: Building, kind: 'bill' | 'cleaning', day: number, utility?: Task['utility'],
): Task {
  const added = task(state, building, kind, days(day), utility ? { utility } : {});
  logLateness(state, building, added);
  return added;
}

/** An email, issue or major repair found overdue by `lateDays` rollovers, today's included. */
function overdue(
  state: GameState, building: Building, kind: TaskKind, lateDays: number, options: TaskOptions = {},
): Task {
  const firstDay = dayOf(state.tick) - lateDays + 1;
  const { dueDays } = taskTiming(kind, options.issue ?? null, building.size);
  // Due part of the way through the day before the first rollover that found it late.
  const due = days(firstDay) - between(state, 1, days(1) - 1);
  const late = task(state, building, kind, due - days(dueDays), options);
  logLateness(state, building, late);
  return late;
}

const UTILITIES = TASKS.bill.utilities;

/** What the bills of this building's week that are not there yet pay for: null is a service. */
function billsLeft(state: GameState, building: Building, monday: number): Task['utility'][] {
  const left: Task['utility'][] = Array.from(
    { length: TASKS.bill.perWeek[building.size] }, (_, i) => UTILITIES[i] ?? null,
  );
  for (const bill of state.tasks) {
    if (bill.buildingId !== building.id || bill.kind !== 'bill' || bill.createdTick !== days(monday)) continue;
    left.splice(left.indexOf(bill.utility), 1);
  }
  return left;
}

/**
 * A utility bill from two weeks ago, still unpaid, and the outage that followed. Only for buildings
 * without a pump, where a power cut takes no water with it.
 */
function supplyCut(state: GameState, building: Building, utility: 'power' | 'water'): void {
  const bill = scheduled(state, building, 'bill', thisMonday(state) - 14, utility);
  const cutTick = bill.dueTick + days(TASKS.bill.cutAfterDaysOverdue);
  const issue = utility === 'power' ? 'powerFailure' : 'waterFailure';
  logLateness(state, building, task(state, building, 'issue', cutTick, { issue, blockedBy: bill.id }));
}

/** Called at the rollover where the anger logged after that day reached 100. */
function callMeeting(state: GameState, building: Building, afterDay = -1, anger: number = ANGER.min): void {
  let total = anger;
  const { day } = building.angerLog.find((entry) => entry.day > afterDay && (total += entry.amount) >= ANGER.meetingAt)!;
  task(state, building, 'meeting', days(day));
}

/**
 * Owners whose supply was cut last Thursday had enough by Sunday. They met that day and were won
 * over, but the bill is still unpaid: called again.
 */
function callSecondMeeting(state: GameState, building: Building): void {
  callMeeting(state, building, thisMonday(state) - 1, MEETING.angerAfterWin);
}

/** A power failure and, in a building with a pump, the water failure it causes at once. */
function powerCut(state: GameState, building: Building, lateDays: number): void {
  const due = lateDays
    ? days(dayOf(state.tick) - lateDays + 1) - between(state, 1, days(1) - 1)
    : state.tick + between(state, 1, days(SEVERITIES.severe.dueDays));
  const add = (issue: IssueType, blockedBy?: Id) => {
    const options = { issue, ...(blockedBy && { blockedBy }) };
    const added = task(state, building, 'issue', due - days(SEVERITIES.severe.dueDays), options);
    logLateness(state, building, added);
    return added;
  };
  const power = add('powerFailure');
  if (building.features.includes('pump')) add('waterFailure', power.id);
}

/**
 * The owners met yesterday and were won over: anger fell to 40, then moved with what is still
 * overdue. The log also holds the finished faults that had brought the meeting about.
 */
function wonMeeting(state: GameState, building: Building, heldTick: number): void {
  const today = dayOf(state.tick);
  const finished = [['stuckElevator', today - 8], ['waterFailure', today - 4]] as const;
  for (const [issue, firstDay] of finished) {
    const taskId = newId(state, 'task');
    const amount = angerPerDay('issue', issue);
    for (let day = firstDay; day < dayOf(heldTick); day += 1) {
      building.angerLog.push({ day, taskId, kind: 'issue', issue, amount });
    }
  }
  building.angerLog.sort((a, b) => a.day - b.day);
  building.anger = building.angerLog
    .filter((entry) => entry.day > dayOf(heldTick))
    .reduce<number>((anger, entry) => anger + entry.amount, MEETING.angerAfterWin);
}

// People

function candidate(state: GameState, prefix: string, nameIndex: number): Candidate {
  const stars = { office: 0, cleaning: 0, maintenance: 0 };
  const departments = Object.keys(stars) as Department[];
  const { starsPerDepartment, totalStars, traitChance } = HIRING;
  for (let left = between(state, totalStars.min, totalStars.max); left > 0; left -= 1) {
    const open = departments.filter((department) => stars[department] < starsPerDepartment.max);
    stars[open[between(state, 0, open.length - 1)]!] += 1;
  }
  const traits = Object.keys(TRAITS) as Trait[];
  const trait = nextRandom(state) < traitChance ? traits[between(state, 0, traits.length - 1)]! : null;
  return { id: newId(state, prefix), nameIndex, stars, trait };
}

function marketplace(state: GameState, firstName: number): void {
  state.candidates = Array.from({ length: HIRING.candidates }, (_, i) => candidate(state, 'candidate', firstName + i));
}

function hire(state: GameState, spec: Partial<Worker>): Worker {
  const relentless = spec.trait === 'relentless';
  const worker = makeWorker({
    id: newId(state, 'worker'),
    nameIndex: state.workers.length,
    pos: { ...lotById(state, state.shops[0]!.lotId).access },
    weekend: { sat: relentless, sun: relentless },
    ...spec,
  });
  state.workers.push(worker);
  return worker;
}

// Travel and work

function nearestShop(state: GameState, from: Tile): Tile {
  const shops = state.shops.map((shop) => lotById(state, shop.lotId).access);
  return shops.reduce((best, shop) =>
    roadDistance(state.town, from, shop) < roadDistance(state.town, from, best) ? shop : best);
}

/** The road, or for workers the way through the shops when that is shorter. */
function routeBetween(state: GameState, from: Tile, to: Tile, canTeleport: boolean): Route {
  const direct = roadDistance(state.town, from, to);
  if (canTeleport) {
    const enter = nearestShop(state, from);
    const leave = nearestShop(state, to);
    const viaShops = roadDistance(state.town, from, enter) + roadDistance(state.town, to, leave);
    if (enter !== leave && viaShops < direct) {
      const first = roadPath(state.town, from, enter)!;
      return { path: [...first, ...roadPath(state.town, leave, to)!], teleportAfter: first.length - 1, distance: viaShops };
    }
  }
  return { path: roadPath(state.town, from, to)!, teleportAfter: null, distance: direct };
}

/** Sends someone walking, `done` of the way there (0 to 1). */
function walk(state: GameState, actor: Actor, to: Tile, done: number): boolean {
  const route = routeBetween(state, actor.pos, to, actor.id !== state.player.id);
  if (route.distance === 0) return false;
  const speed = TRAVEL.tilesPerSecond * VEHICLES.levels
    .slice(0, state.vehicleLevel)
    .reduce((factor, level) => factor + level.speedBonus, 1);
  const totalTicks = travelTicks(route.distance, speed);
  actor.movement = { route, elapsedTicks: Math.floor(totalTicks * done), totalTicks };
  return true;
}

function placeOf(state: GameState, actor: Actor, job: Task): Tile {
  if (job.place === 'shop') return nearestShop(state, actor.pos);
  return lotById(state, state.buildings.find((building) => building.id === job.buildingId)!.lotId).access;
}

function take(actor: Actor, job: Task, phase: Job['phase'], totalTicks: number, done: number): void {
  job.assignee = actor.id;
  actor.job = { taskId: job.id, phase, elapsedTicks: Math.floor(totalTicks * done), totalTicks, attempt: 1 };
}

/** A travel job counts the same ticks as the trip. */
function syncTravel(actor: Actor): void {
  const { elapsedTicks, totalTicks } = actor.movement!;
  Object.assign(actor.job!, { elapsedTicks, totalTicks });
}

/** On the way to a task. */
function travelTo(state: GameState, actor: Actor, job: Task, done: number): void {
  if (!walk(state, actor, placeOf(state, actor, job), done)) return workOn(state, actor, job, done);
  take(actor, job, 'travel', 0, 0);
  syncTravel(actor);
}

/** Already there and working. */
function workOn(state: GameState, actor: Actor, job: Task, done: number): void {
  actor.pos = { ...placeOf(state, actor, job) };
  actor.movement = null;
  const worker = state.workers.find((w) => w.id === actor.id) ?? null;
  take(actor, job, 'work', workTicks(job, worker, state.tick), done);
}

/** Nobody stands about beside free work they cover: whoever has no job covers only the rest. */
function standDown(state: GameState): void {
  const waiting = new Set(state.tasks.filter((t) => !t.assignee && !t.blockedBy).map((t) => t.department));
  for (const worker of state.workers) {
    if (worker.job || worker.absentToday) continue;
    worker.departments = worker.departments.filter((department) => !waiting.has(department));
  }
}

// Proposals

function propose(state: GameState, lot: Lot, size: Size, status: Proposal['status']): Proposal {
  const suggested = suggestedFor(state, lot.id, size);
  const createdTick = state.tick - between(state, 1, days(1));
  const proposal: Proposal = {
    id: newId(state, 'proposal'),
    clientNameIndex: 20 + state.proposals.length,
    lotId: lot.id,
    size,
    features: featuresFor(size, districtTypeOfLot(state, lot.id)),
    status,
    expiresTick: createdTick + days(TASKS.proposal.dueDays),
    suggested,
    lines: { ...suggested },
    answerTick: status === 'sent' ? state.tick + days(1) - between(state, 1, days(1) - 1) : null,
  };
  state.proposals.push(proposal);
  if (status === 'open') task(state, null, 'proposal', createdTick, { proposal });
  return proposal;
}

const freeLots = (state: GameState, district: number) =>
  lotsIn(state, district, 'building').filter((lot) => isLotFree(state, lot.id));

// The samples

/** Day 2: the first shop, the starter building and the first things to do. */
function early(): GameState {
  const state = createBaseState(2024);
  state.tick = days(1) + 90;
  addShop(state, lotsIn(state, 0, 'shop')[0]!);
  const home = state.buildings[0]!;
  scheduled(state, home, 'bill', 0, 'power');
  scheduled(state, home, 'bill', 0, 'water');
  fresh(state, home, 'email');
  scheduled(state, home, 'cleaning', 1);
  fresh(state, home, 'issue', { issue: 'brokenGlass' });
  propose(state, freeLots(state, 0)[0]!, 'S', 'open');
  marketplace(state, 0);
  return state;
}

/** Wednesday of week 6: a small company with more to do than it can manage. */
function busy(): GameState {
  const state = createBaseState(1998);
  state.tick = days(37) + 140;
  state.reputation = 60;
  state.vehicleLevel = 1;
  openDistricts(state, 2);

  const shopA = lotsIn(state, 0, 'shop')[0]!;
  const roadsFromA = (lot: Lot) => roadDistance(state.town, lot.access, shopA.access);
  const shopB = lotsIn(state, 1, 'shop').reduce((best, lot) => (roadsFromA(lot) > roadsFromA(best) ? lot : best));
  addShop(state, shopA);
  addShop(state, shopB);

  const oldQuarter = freeLots(state, 0);
  // Close to the second shop, but not on its doorstep: there is still road to walk after a teleport.
  const roadsFromB = (lot: Lot) => roadDistance(state.town, lot.access, shopB.access);
  const nearB = freeLots(state, 1).filter((lot) => roadsFromB(lot) >= 2)
    .sort((a, b) => roadsFromB(a) - roadsFromB(b));
  const [home, calm, medium, large, big] = [
    state.buildings[0]!,
    contract(state, oldQuarter[0]!, 'S'),
    contract(state, oldQuarter[1]!, 'M'),
    contract(state, oldQuarter[2]!, 'L'),
    contract(state, oldQuarter[3]!, 'M'),
  ];
  const [riverside, pumped, furious] = [
    contract(state, nearB[0]!, 'M'),
    contract(state, nearB[1]!, 'L'),
    contract(state, nearB[2]!, 'S'),
  ];

  // Anger, building by building: 0, 0, 46, 78, 93, 42, 50 and a called meeting at 100.
  const monday = thisMonday(state);
  const tuesday = monday + 1;
  scheduled(state, home, 'bill', monday, 'power');
  fresh(state, home, 'email');
  scheduled(state, calm, 'bill', monday, 'water');
  fresh(state, calm, 'issue', { issue: 'deadLight' });

  overdue(state, medium, 'email', 4);
  const lateCleaning = scheduled(state, medium, 'cleaning', monday - 3);
  const held = state.tick - 200;
  wonMeeting(state, medium, held);
  const inspection = task(state, medium, 'inspection', held);
  state.promises.push({ buildingId: medium.id, taskId: inspection.id, dueTick: inspection.dueTick });

  scheduled(state, large, 'cleaning', monday - 6);
  overdue(state, large, 'issue', 12, { issue: 'leakingPipe' });
  fresh(state, large, 'email');

  overdue(state, big, 'issue', 3, { issue: 'elevatorCrash' });
  scheduled(state, big, 'bill', monday - 7);
  overdue(state, big, 'email', 2);
  const toClean = scheduled(state, big, 'cleaning', tuesday);

  overdue(state, riverside, 'majorRepair', 6);
  scheduled(state, riverside, 'bill', monday - 7);
  const toRepair = fresh(state, riverside, 'issue', { issue: 'stuckDoor' });

  powerCut(state, pumped, 1);
  const email = fresh(state, pumped, 'email');

  supplyCut(state, furious, 'power');
  overdue(state, furious, 'issue', 3, { issue: 'leakingPipe' });
  callSecondMeeting(state, furious);

  state.relapses.push({ buildingId: calm.id, issue: 'stuckDoor', dueTick: state.tick + days(5) });

  const cleaner = hire(state, {
    trait: 'relentless', stars: { office: 1, cleaning: 3, maintenance: 1 }, departments: ['cleaning'],
    speedLevel: 3, accuracyLevel: 2,
  });
  const electrician = hire(state, {
    trait: 'quick', stars: { office: 0, cleaning: 1, maintenance: 3 }, departments: ['maintenance'],
    speedLevel: 4, accuracyLevel: 4, specialty: 'electricity',
  });
  const clerk = hire(state, {
    trait: 'careful', stars: { office: 3, cleaning: 0, maintenance: 1 }, departments: ['office'],
    speedLevel: 2, accuracyLevel: 3,
  });
  const walker = hire(state, { stars: { office: 1, cleaning: 2, maintenance: 0 } });
  hire(state, { stars: { office: 2, cleaning: 1, maintenance: 1 }, absentToday: true, speedLevel: 2 });
  hire(state, { stars: { office: 1, cleaning: 1, maintenance: 2 }, speedLevel: 5, accuracyLevel: 5 });

  workOn(state, cleaner, lateCleaning, 0.4);

  // The electrician is far from the first shop and needed near the second: through both shops.
  const start = oldQuarter.slice(4).find((lot) => {
    const route = routeBetween(state, lot.access, lotById(state, riverside.lotId).access, true);
    return route.teleportAfter !== null && route.teleportAfter >= 2 && route.distance - route.teleportAfter >= 2;
  })!;
  electrician.pos = { ...start.access };
  travelTo(state, electrician, toRepair, 0);
  const { movement } = electrician;
  const { teleportAfter, distance } = movement!.route;
  // Just past the jump.
  movement!.elapsedTicks = Math.ceil(movement!.totalTicks * (teleportAfter! + 0.5) / distance);
  syncTravel(electrician);

  workOn(state, clerk, email, 0.5);
  walker.pos = { ...lotById(state, calm.lotId).access };
  walk(state, walker, nearestShop(state, walker.pos), 0.3);
  travelTo(state, state.player, toClean, 0.6);
  standDown(state);

  propose(state, freeLots(state, 1)[0]!, 'M', 'open');
  propose(state, freeLots(state, 0)[0]!, 'S', 'sent').lines.management += 1_000;
  marketplace(state, 10);

  const weekly = state.buildings.reduce((sum, b) => sum + b.weeklyFeeCents, 0)
    - state.workers.reduce((sum, w) => sum + weeklyWageCents(w), 0)
    - state.shops.length * SHOPS.weeklyRentCents;
  state.weeklyProfitCents = [0.7, 0.8, 0.9, 1].map((share) => Math.round(weekly * share));
  state.weekCommissionCents = TASKS.majorRepair.commissionCents.M;
  state.cashCents = Math.abs(weekly) * 3 + state.weekCommissionCents;
  return state;
}

// Districts open at 4 and 10 buildings, then every 8: 26 by the 200th.
const HUGE = { buildings: 200, workers: 100, tasks: 1_500, districts: 26, shops: 8, cuts: 2 };

/** One overdue task of a random sort adding at most `room` anger. False when nothing fits. */
function annoy(state: GameState, building: Building, room: number): boolean {
  const monday = thisMonday(state);
  const today = dayOf(state.tick);
  const options: (readonly [() => void, number])[] = [];
  const offer = (anger: number, weight: number, add: () => void) => {
    if (anger <= room) options.push([add, weight]);
  };
  const lateBy = (day: number, kind: 'bill' | 'cleaning') =>
    TASKS[kind].angerPerDayLate * (today - day - TASKS[kind].dueDays + 1);

  // Last week's bills are not late enough to cut anything; older ones still unpaid are for services.
  for (const day of [monday - 7, monday - 14]) {
    const left = billsLeft(state, building, day).filter((utility) => day === monday - 7 || !utility);
    if (left.length) offer(lateBy(day, 'bill'), 2, () => scheduled(state, building, 'bill', day, left[0]));
  }
  for (const day of [monday - 3, monday - 6, monday - 10]) {
    if (state.tasks.some((t) => t.buildingId === building.id && t.kind === 'cleaning' && t.createdTick === days(day))) {
      continue;
    }
    offer(lateBy(day, 'cleaning'), 1, () => scheduled(state, building, 'cleaning', day));
  }
  for (const [kind, issue] of [['email', null], ['issue', freeIssue(state, building)]] as const) {
    if (kind === 'issue' && !issue) continue;
    const most = Math.min(6, Math.floor(room / angerPerDay(kind, issue)));
    if (most >= 1) offer(0, 3, () => overdue(state, building, kind, between(state, 1, most), issue ? { issue } : {}));
  }
  if (!options.length) return false;
  pickWeighted(random(state), options)();
  return true;
}

/** An issue the building can have and has not. Power failures are added apart, with their water. */
function freeIssue(state: GameState, building: Building): IssueType | null {
  const weights = issueWeights(building.features, districtTypeOfLot(state, building.lotId));
  const taken = new Set(state.tasks.filter((t) => t.buildingId === building.id).map((t) => t.issue));
  const open = (Object.entries(weights) as [IssueType, number][])
    .filter(([issue]) => !taken.has(issue) && issue !== 'powerFailure' && issue !== 'waterFailure');
  return open.length ? pickWeighted(random(state), open) : null;
}

/** One more thing to do that is not late. */
function chore(state: GameState, building: Building): void {
  const has = (kind: TaskKind, createdTick?: number) => state.tasks.some((t) =>
    t.buildingId === building.id && t.kind === kind && (createdTick === undefined || t.createdTick === createdTick));
  const kind = pickWeighted(
    random(state), [['email', 45], ['bill', 30], ['cleaning', 10], ['issue', 12], ['majorRepair', 3]] as const,
  );
  const monday = thisMonday(state);
  if (kind === 'bill') {
    const left = billsLeft(state, building, monday);
    if (left.length) return void scheduled(state, building, kind, monday, left[0]);
  } else if (kind === 'cleaning') {
    if (!has(kind, days(monday + 1))) return void scheduled(state, building, kind, monday + 1);
  } else if (kind === 'issue') {
    const issue = freeIssue(state, building);
    if (issue) return void fresh(state, building, kind, { issue });
  } else if (kind === 'email' || !has(kind)) {
    return void fresh(state, building, kind);
  }
  fresh(state, building, 'email');
}

function manyBuildings(state: GameState): void {
  const lots = state.town.districts.map((_, i) => freeLots(state, i));
  // District 0 already has the starter. The rest are spread over the town, a district at a time.
  for (let i = 1; i < HUGE.buildings; i += 1) {
    const lot = lots[i % HUGE.districts]!.shift()!;
    contract(state, lot, pickWeighted(random(state), [['S', 50], ['M', 32], ['L', 18]] as const));
  }
}

function angerThem(state: GameState): void {
  for (const building of state.buildings) {
    const mood = pickWeighted(
      random(state), [['calm', 55], ['mild', 23], ['cross', 13], ['furious', 6], ['meeting', 3]] as const,
    );
    if (mood === 'calm') continue;
    const [min, max] = { mild: [3, 45], cross: [55, 89], furious: [92, 99], meeting: [99, 99] }[mood] as [number, number];
    const target = between(state, min, max);
    while (building.anger < target && annoy(state, building, target - building.anger));
    if (mood !== 'meeting') continue;
    // Emails late since yesterday until the owners have had enough, so they met yesterday or today.
    while (building.anger < 100) overdue(state, building, 'email', 2);
    callMeeting(state, building);
  }
}

function manyWorkers(state: GameState): void {
  const cycle = [
    'travelSite', 'workSite', 'travelShop', 'workShop', 'workSite', 'idle', 'travelSite', 'returning', 'workShop',
  ] as const;
  const spots = [...state.shops, ...state.buildings].map((entry) => lotById(state, entry.lotId).access);
  const anywhere = () => ({ ...spots[between(state, 0, spots.length - 1)]! });

  for (let i = 0; i < HUGE.workers; i += 1) {
    const { stars, trait } = candidate(state, 'applicant', i);
    const doing = i % 20 === 19 ? 'absent' : cycle[i % cycle.length]!;
    const best = Math.max(...Object.values(stars));
    const worker = hire(state, {
      stars,
      // Nobody relentless is ever absent.
      trait: doing === 'absent' && trait === 'relentless' ? null : trait,
      departments: (Object.keys(stars) as Department[]).filter((d) => stars[d] >= Math.min(2, best)),
      speedLevel: between(state, 1, 5),
      accuracyLevel: between(state, 1, 5),
      specialty: stars.maintenance >= 2 && i % 3 === 0 ? (i % 2 ? 'water' : 'electricity') : null,
      absentToday: doing === 'absent',
      pos: { ...nearestShop(state, anywhere()) },
    });
    if (doing === 'absent' || doing === 'idle') continue;
    if (doing === 'returning') {
      worker.pos = anywhere();
      walk(state, worker, nearestShop(state, worker.pos), nextRandom(state) * 0.9);
      continue;
    }
    const place = doing.endsWith('Shop') ? 'shop' : 'site';
    const free = state.tasks.filter((t) =>
      t.place === place && !t.assignee && !t.blockedBy && t.department !== null);
    const own = free.filter((t) => worker.departments.includes(t.department!));
    const pool = own.length ? own : free;
    const job = pool[between(state, 0, pool.length - 1)]!;
    if (doing.startsWith('travel')) {
      worker.pos = anywhere();
      travelTo(state, worker, job, nextRandom(state) * 0.9);
    } else {
      workOn(state, worker, job, nextRandom(state) * 0.9);
      if (i % 4 === 1 && accuracyOf(worker) < 1) worker.job!.attempt = 2;
    }
  }
}

/** Week 15: the whole town, and chaos. */
function huge(): GameState {
  const state = createBaseState(31);
  state.tick = days(800) + 150;
  state.reputation = 80;
  state.vehicleLevel = VEHICLES.levels.length;
  openDistricts(state, HUGE.districts);
  for (let i = 0; i < HUGE.shops; i += 1) addShop(state, lotsIn(state, i * 3, 'shop')[0]!);
  manyBuildings(state);
  angerThem(state);
  state.buildings.filter((b) => !b.features.includes('pump') && !b.angerLog.length)
    .slice(0, HUGE.cuts)
    .forEach((building, i) => {
      supplyCut(state, building, UTILITIES[i]!);
      callSecondMeeting(state, building);
    });
  state.buildings.filter((b) => b.features.includes('pump') && !b.angerLog.length)
    .slice(0, 4)
    .forEach((building) => powerCut(state, building, 0));

  const sizes = { S: 2, M: 3, L: 5 };
  const busiest = state.buildings.map((building) => [building, sizes[building.size]] as const);
  const openProposals = 3;
  while (state.tasks.length < HUGE.tasks - openProposals) chore(state, pickWeighted(random(state), busiest));
  manyWorkers(state);
  const emails = state.tasks.find((t) => t.kind === 'email' && !t.assignee)!;
  workOn(state, state.player, emails, 0.5);
  standDown(state);

  const spare = state.town.districts.flatMap((_, i) => freeLots(state, i));
  (['S', 'M', 'L'] as const).forEach((size, i) => propose(state, spare[i]!, size, 'open'));
  propose(state, spare[openProposals]!, 'L', 'sent');
  marketplace(state, HUGE.workers);

  const weekly = state.buildings.reduce((sum, b) => sum + b.weeklyFeeCents, 0)
    - state.workers.reduce((sum, w) => sum + weeklyWageCents(w), 0)
    - state.shops.length * SHOPS.weeklyRentCents;
  state.weeklyProfitCents = [0.85, 1.1, 0.95, 1].map((share) => Math.round(weekly * share));
  state.cashCents = Math.abs(weekly) * 4;
  return state;
}

/** A new running game on every call, always the same for the same name. */
export function makeSample(name: SampleName): GameState {
  return { early, busy, huge }[name]();
}

/**
 * The busy sample once the player has reached the called meeting: the clock is stopped, and the two
 * worst of the three complaints are about things since done.
 */
export function makeMeeting(): GameState {
  const state = makeSample('busy');
  const called = state.tasks.find((t) => t.kind === 'meeting')!;
  const building = state.buildings.find((b) => b.id === called.buildingId)!;

  // The complaints are the overdue tasks that added most anger.
  const totals = new Map<Id, number>();
  for (const { taskId, amount } of building.angerLog) totals.set(taskId, (totals.get(taskId) ?? 0) + amount);
  const worst = [...totals].sort(([, a], [, b]) => b - a).slice(0, 3).map(([taskId]) => taskId);
  // Paying the bill also ended the cut it caused. The third problem is still open.
  const done = worst.slice(0, 2);
  removeTasks(state, [called.id, ...done]);

  stopActor(state, state.player);
  state.player.pos = { ...lotById(state, building.lotId).access };

  const owners = ['amelia', 'fonseca', 'vasconcelos'] as const;
  state.meeting = {
    buildingId: building.id,
    complaints: worst.map((taskId, i) => {
      const { kind, issue } = building.angerLog.find((entry) => entry.taskId === taskId)!;
      return { taskId, kind, issue, owner: owners[i]!, resolved: done.includes(taskId) };
    }),
    current: 0,
    score: 0,
  };
  return state;
}
