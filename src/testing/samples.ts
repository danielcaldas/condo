// Sample games for the windows, the map and the speed tests, built with the real town generator,
// helpers and formulas. There is no engine module yet, so tasks, workers and proposals are set
// directly. Everything random comes from the state's own generator: same call, same result.
import {
  HIRING, ISSUES, SEVERITIES, SHOPS, TASKS, TRAITS, TRAVEL, VEHICLES,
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
import { dayOf, days } from '../rules/time.ts';
import { workTicks } from '../rules/work.ts';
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

/** Created some time ago, and not due yet. */
function fresh(state: GameState, building: Building, kind: TaskKind, options: TaskOptions = {}): Task {
  const span = days(taskTiming(kind, options.issue ?? null, building.size).dueDays);
  return task(state, building, kind, state.tick - between(state, 0, Math.min(span - 1, state.tick)), options);
}

function angerPerDay(kind: TaskKind, issue: IssueType | null): number {
  if (issue) return SEVERITIES[ISSUES[issue].severity].angerPerDayLate;
  const rule = TASKS[kind];
  return 'angerPerDayLate' in rule ? rule.angerPerDayLate : 0;
}

/**
 * A task that has been overdue for `lateDays` rollovers, today's included, with the anger log entry
 * each of them left and the building's anger to match.
 */
function overdue(
  state: GameState, building: Building, kind: TaskKind, lateDays: number, options: TaskOptions = {},
): Task {
  const firstDay = dayOf(state.tick) - lateDays + 1;
  const { dueDays } = taskTiming(kind, options.issue ?? null, building.size);
  // Due part of the way through the day before the first rollover that found it late.
  const due = days(firstDay) - between(state, 1, days(1) - 1);
  const late = task(state, building, kind, due - days(dueDays), options);
  const amount = angerPerDay(kind, late.issue);
  for (let day = firstDay; day <= dayOf(state.tick); day += 1) {
    building.angerLog.push({ day, taskId: late.id, kind, issue: late.issue, amount });
  }
  building.angerLog.sort((a, b) => a.day - b.day);
  building.anger = Math.min(100, building.anger + amount * lateDays);
  return late;
}

/** Called at today's rollover. */
function callMeeting(state: GameState, building: Building): Task {
  return task(state, building, 'meeting', days(dayOf(state.tick)));
}

/** A power failure and, in a building with a pump, the water failure it causes. */
function powerCut(state: GameState, building: Building, lateDays: number): void {
  const add = (issue: IssueType, blockedBy?: Id) => {
    const options = { issue, ...(blockedBy && { blockedBy }) };
    return lateDays ? overdue(state, building, 'issue', lateDays, options) : fresh(state, building, 'issue', options);
  };
  const power = add('powerFailure');
  if (building.features.includes('pump')) add('waterFailure', power.id);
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

/** On the way to a task. */
function travelTo(state: GameState, actor: Actor, job: Task, done: number): void {
  // Work time is only fixed on arrival.
  if (walk(state, actor, placeOf(state, actor, job), done)) take(actor, job, 'travel', 0, 0);
  else workOn(state, actor, job, done);
}

/** Already there and working. */
function workOn(state: GameState, actor: Actor, job: Task, done: number): void {
  actor.pos = { ...placeOf(state, actor, job) };
  actor.movement = null;
  const worker = state.workers.find((w) => w.id === actor.id) ?? null;
  take(actor, job, 'work', workTicks(job, worker, state.tick), done);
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
  task(state, home, 'bill', 0, { utility: 'power' });
  task(state, home, 'bill', 0, { utility: 'water' });
  fresh(state, home, 'email');
  task(state, home, 'cleaning', days(1));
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

  // Anger, building by building: 0, 0, 21, 72, 95, 50, 30 and a called meeting at 100.
  fresh(state, home, 'bill', { utility: 'power' });
  fresh(state, home, 'email');
  fresh(state, calm, 'issue', { issue: 'deadLight' });

  overdue(state, medium, 'email', 4);
  const lateCleaning = overdue(state, medium, 'cleaning', 3);
  const inspection = task(state, medium, 'inspection', state.tick - 200);
  state.promises.push({ buildingId: medium.id, taskId: inspection.id, dueTick: inspection.dueTick });

  overdue(state, large, 'cleaning', 4);
  overdue(state, large, 'issue', 12, { issue: 'leakingPipe' });
  fresh(state, large, 'email');

  overdue(state, big, 'issue', 5, { issue: 'elevatorCrash' });
  overdue(state, big, 'bill', 5);
  const toClean = fresh(state, big, 'cleaning');

  overdue(state, riverside, 'majorRepair', 6);
  overdue(state, riverside, 'bill', 5);
  const toRepair = fresh(state, riverside, 'issue', { issue: 'stuckDoor' });

  powerCut(state, pumped, 1);
  const email = fresh(state, pumped, 'email');

  overdue(state, furious, 'issue', 6, { issue: 'fire' });
  overdue(state, furious, 'bill', 3);
  overdue(state, furious, 'email', 2);
  callMeeting(state, furious);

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
  const walker = hire(state, { stars: { office: 1, cleaning: 2, maintenance: 0 }, departments: ['office', 'cleaning'] });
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

  workOn(state, clerk, email, 0.5);
  walker.pos = { ...lotById(state, calm.lotId).access };
  walk(state, walker, nearestShop(state, walker.pos), 0.3);
  travelTo(state, state.player, toClean, 0.6);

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

const HUGE = { buildings: 200, workers: 100, tasks: 1_500, districts: 10, shops: 8 };

/** An overdue task of a random sort adding at most `room` anger, or false if nothing fits. */
function annoy(state: GameState, building: Building, room: number): boolean {
  const kind = pickWeighted(random(state), [['bill', 3], ['email', 3], ['cleaning', 2], ['issue', 2]] as const);
  const issue = kind === 'issue' ? freeIssue(state, building) : null;
  if (kind === 'issue' && !issue) return true;
  const most = Math.min(6, Math.floor(room / angerPerDay(kind, issue)));
  if (most < 1) return room >= TASKS.email.angerPerDayLate;
  overdue(state, building, kind, between(state, 1, most), issue ? { issue } : {});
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
  const has = (kind: TaskKind) => state.tasks.some((t) => t.buildingId === building.id && t.kind === kind);
  const kind = pickWeighted(
    random(state), [['email', 45], ['bill', 30], ['cleaning', 10], ['issue', 12], ['majorRepair', 3]] as const,
  );
  if (kind === 'issue') {
    const issue = freeIssue(state, building);
    if (issue) return void fresh(state, building, kind, { issue });
  } else if (kind === 'bill' || kind === 'email' || !has(kind)) {
    return void fresh(state, building, kind);
  }
  fresh(state, building, 'email');
}

function manyBuildings(state: GameState): void {
  // District 0 already has the starter. Every sixth lot stays free for proposals.
  const lots = state.town.districts.flatMap((_, i) => freeLots(state, i)).filter((_, i) => i % 6 !== 5);
  for (const lot of lots.slice(0, HUGE.buildings - 1)) {
    contract(state, lot, pickWeighted(random(state), [['S', 50], ['M', 32], ['L', 18]] as const));
  }
  // The starter's fee assumed no shop.
  const home = state.buildings[0]!;
  home.weeklyFeeCents = totalOf(suggestedFor(state, home.lotId, home.size));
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
    // Late bills until the owners have had enough.
    while (building.anger < 100) overdue(state, building, 'bill', 2);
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
      if (i % 4 === 1) worker.job!.attempt = 2;
    }
  }
}

/** Week 15: the whole town, and chaos. */
function huge(): GameState {
  const state = createBaseState(31);
  state.tick = days(100) + 150;
  state.reputation = 80;
  state.vehicleLevel = VEHICLES.levels.length;
  openDistricts(state, HUGE.districts);
  for (let i = 0; i < HUGE.shops; i += 1) addShop(state, lotsIn(state, i, 'shop')[0]!);
  manyBuildings(state);
  angerThem(state);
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
 * The busy sample once the player has reached the called meeting: the clock is stopped, and two of
 * the three complaints are about things since done.
 */
export function makeMeeting(): GameState {
  const state = makeSample('busy');
  const called = state.tasks.find((t) => t.kind === 'meeting')!;
  const building = state.buildings.find((b) => b.id === called.buildingId)!;

  // The complaints are the overdue tasks that added most anger.
  const totals = new Map<Id, number>();
  for (const { taskId, amount } of building.angerLog) totals.set(taskId, (totals.get(taskId) ?? 0) + amount);
  const worst = [...totals].sort(([, a], [, b]) => b - a).slice(0, 3).map(([taskId]) => taskId);
  removeTasks(state, [called.id, ...worst.slice(1)]);

  stopActor(state, state.player);
  state.player.pos = { ...lotById(state, building.lotId).access };

  const owners = ['amelia', 'fonseca', 'vasconcelos'] as const;
  state.meeting = {
    buildingId: building.id,
    complaints: worst.map((taskId, i) => {
      const { kind, issue } = building.angerLog.find((entry) => entry.taskId === taskId)!;
      return { taskId, kind, issue, owner: owners[i]!, resolved: i > 0 };
    }),
    current: 0,
    score: 0,
  };
  return state;
}
