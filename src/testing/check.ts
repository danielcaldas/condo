// What must hold in any GameState, sample or real. Throws one error listing everything that is wrong.
// The rules are those that hold after any complete engine tick: something due on this very tick may
// still be there. Anger logs may name finished tasks, so their task ids are not checked.
import {
  ANGER, CASH, HIRING, ISSUES, MEETING, PROPOSALS, REPUTATION, SELLING, SIZE_FEATURES, SPECIALIZATION, TASKS, TRAITS,
  UPGRADES, VEHICLES,
} from '../config/balance.ts';
import type {
  Actor, Candidate, Feature, GameState, Lot, Size, Task, Tile, DistrictType,
} from '../contracts/types.ts';
import { businessModule } from '../engine/business/index.ts';
import { coreModule } from '../engine/core/index.ts';
import { createEngine } from '../engine/engine.ts';
import { featuresFor } from '../engine/helpers.ts';
import { troubleModule } from '../engine/trouble/index.ts';
import { dayOf } from '../rules/time.ts';
import { generateDistrict } from '../town/generator.ts';

type Report = (problem: string) => void;

// Generating a district costs about as much as the rest of a small check, and tests check often.
const generated = new Map<string, string>();

function districtJson(seed: number, index: number): string {
  const name = `${seed} ${index}`;
  let json = generated.get(name);
  if (json === undefined) generated.set(name, json = JSON.stringify(generateDistrict(seed, index)));
  return json;
}

const key = ({ x, y }: Tile) => `${x},${y}`;
const whole = (value: number, min: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isInteger(value) && value >= min && value <= max;

/** Anything JSON would drop or change. */
function findUnsaveable(value: unknown, path: string, report: Report): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) report(`${path} is ${value}, which JSON cannot hold`);
    return;
  }
  if (Array.isArray(value)) {
    // forEach and friends skip holes, which JSON turns into null.
    for (let i = 0; i < value.length; i += 1) {
      if (i in value) findUnsaveable(value[i], `${path}[${i}]`, report);
      else report(`${path}[${i}] is a hole, which JSON cannot hold`);
    }
    return;
  }
  if (typeof value !== 'object') {
    report(`${path} is ${typeof value}, which JSON cannot hold`);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    report(`${path} is not a plain object, so it would not survive JSON`);
    return;
  }
  for (const [name, entry] of Object.entries(value)) findUnsaveable(entry, `${path}.${name}`, report);
}

/** The lists and objects the other checks walk through. */
function findMissing(state: GameState, report: Report): void {
  const list = (value: unknown, path: string): value is unknown[] => {
    if (!Array.isArray(value)) report(`${path} is missing or not a list`);
    return Array.isArray(value);
  };
  const object = (value: unknown, path: string): value is object => {
    const ok = typeof value === 'object' && value !== null;
    if (!ok) report(`${path} is missing`);
    return ok;
  };
  const each = <T>(value: T[], path: string, check: (entry: T, path: string) => void) => {
    if (list(value, path)) value.forEach((entry, i) => check(entry, `${path}[${i}]`));
  };
  const actor = ({ movement }: Actor, path: string) => {
    if (movement && object(movement.route, `${path}.movement.route`)) {
      list(movement.route.path, `${path}.movement.route.path`);
    }
  };

  if (object(state.town, 'state.town')) {
    each(state.town.districts, 'state.town.districts', (district, path) => {
      list(district.roads, `${path}.roads`);
      list(district.lots, `${path}.lots`);
    });
  }
  each(state.buildings, 'state.buildings', (building, path) => {
    list(building.features, `${path}.features`);
    list(building.angerLog, `${path}.angerLog`);
  });
  each(state.workers, 'state.workers', (worker, path) => {
    list(worker.departments, `${path}.departments`);
    actor(worker, path);
  });
  each(state.proposals, 'state.proposals', (proposal, path) => void list(proposal.features, `${path}.features`));
  for (const name of ['shops', 'tasks', 'candidates', 'weeklyProfitCents', 'relapses', 'promises'] as const) {
    list(state[name], `state.${name}`);
  }
  if (object(state.player, 'state.player')) {
    actor(state.player, 'state.player');
    object(state.player.skills, 'state.player.skills');
  }
  if (state.meeting) list(state.meeting.complaints, 'state.meeting.complaints');
}

/** Names the tables do not have, which the other checks could not look up. */
function findUnknown(state: GameState, report: Report): void {
  for (const { id, kind, issue } of state.tasks) {
    if (!Object.hasOwn(TASKS, kind)) report(`${id}: unknown kind "${kind}"`);
    if (issue !== null && !Object.hasOwn(ISSUES, issue)) report(`${id}: unknown issue "${issue}"`);
  }
  for (const { id, size } of [...state.buildings, ...state.proposals]) {
    if (!Object.hasOwn(SIZE_FEATURES, size)) report(`${id}: unknown size "${size}"`);
  }
  for (const { issue } of state.relapses) {
    if (!Object.hasOwn(ISSUES, issue)) report(`relapse: unknown issue "${issue}"`);
  }
}

export function checkState(state: GameState): void {
  const problems: string[] = [];
  const report: Report = (problem) => void problems.push(problem);
  const fail = () => {
    if (problems.length) throw new Error(`Broken game state:\n- ${problems.join('\n- ')}`);
  };

  // Each of these stops at once: what follows relies on it.
  for (const find of [(s: GameState) => findUnsaveable(s, 'state', report), findMissing, findUnknown]) {
    find(state, report);
    fail();
  }

  const lots = new Map<string, Lot & { district: DistrictType }>();
  const roads = new Set<string>();
  for (const district of state.town.districts) {
    for (const road of district.roads) roads.add(key(road));
    for (const lot of district.lots) lots.set(lot.id, { ...lot, district: district.type });
  }
  const buildings = new Map(state.buildings.map((building) => [building.id, building]));
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const proposals = new Map(state.proposals.map((proposal) => [proposal.id, proposal]));
  const actors = new Map<string, Actor>([state.player, ...state.workers].map((actor) => [actor.id, actor]));
  const shopTiles = new Set(state.shops.flatMap((shop) => {
    const lot = lots.get(shop.lotId);
    return lot ? [key(lot.access)] : [];
  }));
  const today = dayOf(state.tick);

  checkIds();
  checkTown();
  checkPhase();
  checkLots();
  checkTasks();
  checkActor(state.player, 'player');
  for (const worker of state.workers) checkActor(worker, worker.id);
  checkLinks();
  checkMeetings();
  checkValues();
  fail();

  /** Districts are added in order, each generated from the state's seed, and never removed. */
  function checkTown(): void {
    if (state.town.seed !== state.seed) report(`the town has seed ${state.town.seed}, the state ${state.seed}`);
    state.town.districts.forEach((district, i) => {
      if (district.index !== i) report(`district ${i} is numbered ${district.index}`);
      if (JSON.stringify(district) !== districtJson(state.seed, i)) report(`district ${i} is not the one of the seed`);
    });
  }

  /**
   * Nothing of an old company, and nothing missing: what the engine would create now. Only what the
   * player learnt goes on to the next one.
   */
  function checkNewCompany(): void {
    const { seed, cashCents } = state;
    if (cashCents < 0) report(`choosing a shop: cashCents is not 0 or more, but ${cashCents}`);
    // Through the real modules, for whatever their create hooks add.
    const fresh = createEngine([coreModule, troubleModule, businessModule]).create(seed, cashCents);
    fresh.player.skills = state.player.skills;
    const fields = new Set([...Object.keys(fresh), ...Object.keys(state)]) as Set<keyof GameState>;
    for (const field of fields) {
      if (JSON.stringify(state[field]) !== JSON.stringify(fresh[field])) {
        report(`choosing a shop: ${field} is not as in a new company`);
      }
    }
  }

  function checkPhase(): void {
    const { phase, buildings: held, cashCents } = state;
    const nothingLeft = held.length === 0 && cashCents <= CASH.gameOverAtCents;
    // Paused, the tick that would end it has not run yet.
    if (phase === 'running' && !state.paused && nothingLeft) report('no buildings and no money: should be over');
    if (phase === 'gameOver' && !nothingLeft) {
      report(`the game is over with ${held.length} buildings and ${cashCents} cents`);
    }
    if (phase === 'choosingShop') checkNewCompany();
  }

  function checkIds(): void {
    const seen = new Set<string>();
    const entries = [
      ...state.town.districts.flatMap((district) => district.lots),
      ...state.shops, ...state.buildings, ...state.tasks, state.player, ...state.workers,
      ...state.candidates, ...state.proposals,
    ];
    for (const { id } of entries) {
      if (seen.has(id)) report(`duplicate id "${id}"`);
      seen.add(id);
      // Lot ids come from the town generator, not from newId.
      const number = id.startsWith('lot-') ? null : /-(\d+)$/.exec(id);
      if (number && Number(number[1]) >= state.nextId) report(`id "${id}" is not below nextId ${state.nextId}`);
    }
  }

  function checkFeatures(who: string, lotId: string, size: Size, features: Feature[]): void {
    const lot = lots.get(lotId);
    if (!lot) return;
    const expected = featuresFor(size, lot.district);
    if ([...features].sort().join() !== [...expected].sort().join()) {
      report(`${who}: features [${features.join()}] should be [${expected.join()}] for size ${size} in ${lot.district}`);
    }
  }

  function checkLots(): void {
    const used = new Map<string, string>();
    const occupy = (who: string, lotId: string, kind: Lot['kind']) => {
      const lot = lots.get(lotId);
      if (!lot) return report(`${who}: no lot "${lotId}" in the open districts`);
      if (lot.kind !== kind) report(`${who}: lot ${lotId} is a ${lot.kind} lot`);
      const other = used.get(lotId);
      if (other) report(`lot ${lotId} is used by both ${other} and ${who}`);
      used.set(lotId, who);
    };
    for (const shop of state.shops) occupy(shop.id, shop.lotId, 'shop');
    for (const building of state.buildings) {
      occupy(building.id, building.lotId, 'building');
      checkFeatures(building.id, building.lotId, building.size, building.features);
    }
    for (const proposal of state.proposals) {
      occupy(proposal.id, proposal.lotId, 'building');
      checkFeatures(proposal.id, proposal.lotId, proposal.size, proposal.features);
    }
    for (const lot of lots.values()) {
      if (!roads.has(key(lot.access))) report(`${lot.id}: access ${key(lot.access)} is not a road`);
    }
  }

  function checkTask(task: Task): void {
    const { id, kind } = task;
    const { place, department } = TASKS[kind];
    if (task.place !== place) report(`${id}: place of a ${kind} is "${place}", not "${task.place}"`);
    if (task.department !== department) report(`${id}: department of a ${kind} is ${department}, not ${task.department}`);
    if ((kind === 'issue') !== (task.issue !== null)) report(`${id}: a ${kind} has issue type ${task.issue}`);
    if (task.utility !== null && kind !== 'bill') report(`${id}: only a bill pays for a utility`);
    if (kind === 'proposal') {
      if (task.buildingId !== null) report(`${id}: a proposal task has no building`);
      if (!proposals.has(task.proposalId!)) report(`${id}: no proposal "${task.proposalId}"`);
    } else {
      if (task.proposalId !== null) report(`${id}: only a proposal task has a proposalId`);
      if (task.buildingId === null) report(`${id}: a ${kind} needs a building`);
      else if (!buildings.has(task.buildingId)) report(`${id}: no building "${task.buildingId}"`);
    }
    const needs = task.issue && ISSUES[task.issue].needs;
    const building = buildings.get(task.buildingId!);
    if (needs && building && !building.features.includes(needs)) {
      report(`${id}: ${task.issue} needs a ${needs}, which ${building.id} has not`);
    }
    if (task.blockedBy !== null) {
      const blocker = tasks.get(task.blockedBy);
      if (task.blockedBy === id) report(`${id}: blocks itself`);
      else if (!blocker) report(`${id}: blockedBy "${task.blockedBy}", which is not a task`);
      else if (blocker.buildingId !== task.buildingId) report(`${id}: blockedBy a task of another building`);
      if (task.assignee !== null) report(`${id}: is blocked but assigned to ${task.assignee}`);
      if (blocker && blocker !== task) checkBlocker(task, blocker);
    }
    if (task.assignee !== null) {
      const actor = actors.get(task.assignee);
      if (!actor) report(`${id}: assignee: no one with id "${task.assignee}"`);
      else if (actor.job?.taskId !== id) report(`${id}: is assigned to ${actor.id}, whose job is ${actor.job?.taskId}`);
      if (kind === 'meeting' && task.assignee !== state.player.id) report(`${id}: only the player can attend a meeting`);
    }
    if (!whole(task.createdTick, 0, state.tick)) report(`${id}: createdTick ${task.createdTick} is not in 0..${state.tick}`);
    if (!whole(task.dueTick, task.createdTick)) report(`${id}: dueTick ${task.dueTick} is before createdTick`);
    if (!(task.baseSeconds >= 0)) report(`${id}: baseSeconds ${task.baseSeconds}`);
  }

  function checkBlocker(task: Task, blocker: Task): void {
    const { id, issue } = task;
    if (issue !== 'powerFailure' && issue !== 'waterFailure') {
      report(`${id}: only an outage can be blocked`);
      return;
    }
    const utility = issue === 'powerFailure' ? 'power' : 'water';
    // With a pump, whatever takes the power away takes the water too.
    const pumpDry = issue === 'waterFailure' && buildings.get(task.buildingId!)?.features.includes('pump') === true;
    const unpaid = blocker.kind === 'bill' && (blocker.utility === utility || (pumpDry && blocker.utility === 'power'));
    const powerCut = pumpDry && blocker.issue === 'powerFailure';
    if (!unpaid && !powerCut) report(`${id}: ${blocker.id} cannot block a ${issue}`);

    const seen = new Set<string>();
    for (let next: Task | undefined = blocker; next && !seen.has(next.id); next = tasks.get(next.blockedBy!)) {
      if (next === task) report(`${id}: is in a cycle of blocked tasks`);
      seen.add(next.id);
    }
  }

  /** The tiles where this task can be worked on: its building, or any shop. */
  function placesOf(task: Task): Set<string> {
    if (task.place === 'shop') return shopTiles;
    const lot = lots.get(buildings.get(task.buildingId!)?.lotId ?? '');
    return new Set(lot ? [key(lot.access)] : []);
  }

  function checkTasks(): void {
    const openIssues = new Set<string>();
    for (const task of state.tasks) {
      checkTask(task);
      if (task.issue === null) continue;
      const open = `${task.buildingId} ${task.issue}`;
      if (openIssues.has(open)) report(`${task.id}: ${task.buildingId} already has an open ${task.issue}`);
      openIssues.add(open);
    }
  }

  function checkProgress(who: string, what: string, elapsed: number, total: number): void {
    if (!whole(total, 0) || !whole(elapsed, 0, total)) report(`${who}: ${what} elapsedTicks ${elapsed} of ${total}`);
  }

  function checkRoute(actor: Actor, who: string): void {
    const { route: { path, teleportAfter, distance }, elapsedTicks, totalTicks } = actor.movement!;
    checkProgress(who, 'movement', elapsedTicks, totalTicks);
    if (path.length === 0) return report(`${who}: empty route`);
    if (teleportAfter !== null) {
      if (actor.id === state.player.id) report(`${who}: the player cannot teleport`);
      if (!whole(teleportAfter, 0, path.length - 2)) {
        report(`${who}: teleportAfter ${teleportAfter} is outside the path`);
      } else {
        if (!shopTiles.has(key(path[teleportAfter]!))) report(`${who}: the teleport does not leave from a shop`);
        if (!shopTiles.has(key(path[teleportAfter + 1]!))) report(`${who}: the teleport does not arrive at a shop`);
      }
    }
    if (key(actor.pos) !== key(path[0]!)) report(`${who}: is not at the start of the route`);
    if (!actor.job && !shopTiles.has(key(path.at(-1)!))) {
      report(`${who}: walks back on a route that does not end at a shop`);
    }
    path.forEach((tile, i) => {
      if (!roads.has(key(tile))) report(`${who}: route tile ${key(tile)} is not a road`);
      const before = path[i - 1];
      if (before && i - 1 !== teleportAfter && Math.abs(tile.x - before.x) + Math.abs(tile.y - before.y) !== 1) {
        report(`${who}: route tile ${key(tile)} is not next to ${key(before)}`);
      }
    });
    const walked = path.length - 1 - (teleportAfter === null ? 0 : 1);
    if (distance !== walked) report(`${who}: route distance ${distance}, but its path walks ${walked} tiles`);
  }

  function checkActor(actor: Actor, who: string): void {
    if (!roads.has(key(actor.pos))) report(`${who}: position ${key(actor.pos)} is not a road`);
    if (actor.movement) checkRoute(actor, who);
    const { job } = actor;
    if (!job) return;
    checkProgress(who, 'job', job.elapsedTicks, job.totalTicks);
    if (job.attempt !== 1 && job.attempt !== 2) report(`${who}: attempt ${job.attempt}`);
    if (job.phase === 'travel' && !actor.movement) report(`${who}: travelling without a route`);
    if (job.phase === 'work' && actor.movement) report(`${who}: working while moving`);
    const { movement } = actor;
    if (job.phase === 'travel' && movement
      && (job.elapsedTicks !== movement.elapsedTicks || job.totalTicks !== movement.totalTicks)) {
      report(`${who}: the travel job counts ${job.elapsedTicks} of ${job.totalTicks} ticks, not as its movement`);
    }
    const task = tasks.get(job.taskId);
    if (!task) {
      report(`${who}: job: no task "${job.taskId}"`);
      return;
    }
    if (task.assignee !== actor.id) report(`${who}: works on ${task.id}, whose assignee is ${task.assignee}`);
    if (job.phase === 'work' && !placesOf(task).has(key(actor.pos))) {
      report(`${who}: at ${key(actor.pos)}, which is not where ${task.id} is done`);
    }
    const end = movement?.route.path.at(-1);
    if (job.phase === 'travel' && end && !placesOf(task).has(key(end))) {
      report(`${who}: the route does not end at the place of ${task.id}`);
    }
  }

  /** A due tick that has passed. Something due now may not have been dealt with yet. */
  function checkDue(who: string, name: string, tick: number, late: string): void {
    if (!whole(tick, 0)) report(`${who}: ${name} ${tick} is not a whole tick`);
    else if (state.tick > tick) report(`${who}: ${late} at tick ${tick}`);
  }

  function checkLinks(): void {
    const needBuilding = (who: string, id: string) => {
      if (!buildings.has(id)) report(`${who}: no building "${id}"`);
    };
    const promisedTasks = new Set<string>();
    for (const promise of state.promises) {
      needBuilding('promise', promise.buildingId);
      checkDue('promise', 'dueTick', promise.dueTick, 'is past due,');
      if (promisedTasks.has(promise.taskId)) report(`promise: ${promise.taskId} is promised twice`);
      promisedTasks.add(promise.taskId);
      const task = tasks.get(promise.taskId);
      if (!task) report(`promise: no task "${promise.taskId}"`);
      else if (task.buildingId !== promise.buildingId) {
        report(`promise: ${task.id} belongs to ${task.buildingId}, not ${promise.buildingId}`);
      }
    }
    for (const { buildingId, issue, dueTick } of state.relapses) {
      needBuilding('relapse', buildingId);
      checkDue('relapse', 'dueTick', dueTick, 'is past due,');
      const needs = ISSUES[issue].needs;
      if (needs && buildings.get(buildingId)?.features.includes(needs) === false) {
        report(`relapse: ${buildingId} cannot have a ${issue}`);
      }
    }

    for (const proposal of state.proposals) {
      const count = state.tasks.filter((task) => task.proposalId === proposal.id).length;
      const expected = proposal.status === 'open' ? 1 : 0;
      if (count !== expected) report(`${proposal.id}: is ${proposal.status} but has ${count} task(s)`);
      if ((proposal.status === 'sent') !== (proposal.answerTick !== null)) {
        report(`${proposal.id}: is ${proposal.status} with answerTick ${proposal.answerTick}`);
      }
      if (proposal.status === 'open') checkDue(proposal.id, 'expiresTick', proposal.expiresTick, 'expired');
      else if (proposal.answerTick !== null) checkDue(proposal.id, 'answerTick', proposal.answerTick, 'the answer was due');
    }
    const requests = state.proposals.filter((proposal) => proposal.status === 'open').length;
    if (requests > PROPOSALS.maxOpen) report(`${requests} open proposals, more than ${PROPOSALS.maxOpen}`);

    const { meeting } = state;
    if (!meeting) return;
    needBuilding('meeting', meeting.buildingId);
    const { complaints, current } = meeting;
    if (!whole(complaints.length, 1, MEETING.maxComplaints)) report(`meeting: ${complaints.length} complaints`);
    if (!whole(current, 0, complaints.length - 1)) report(`meeting: current complaint ${current}`);
    if (new Set(complaints.map((c) => c.owner)).size !== complaints.length) report('meeting: an owner complains twice');
    for (const { taskId, resolved } of complaints) {
      const open = tasks.get(taskId)?.buildingId === meeting.buildingId;
      if (!resolved && !open) report(`meeting: unresolved complaint about "${taskId}", not an open task there`);
      if (resolved && open) report(`meeting: ${taskId} is marked resolved but is still open`);
    }
  }

  /** Anger is at its limit exactly while a meeting is called or open. */
  function checkMeetings(): void {
    const called = new Set<string>();
    for (const task of state.tasks.filter((t) => t.kind === 'meeting')) {
      if (called.has(task.buildingId!)) report(`${task.buildingId}: has two meeting tasks`);
      called.add(task.buildingId!);
      if (state.tick > task.dueTick) report(`${task.id}: the meeting is past its deadline`);
    }
    if (state.meeting) called.add(state.meeting.buildingId);
    for (const { id, anger } of state.buildings) {
      if (anger === ANGER.meetingAt && !called.has(id)) report(`${id}: anger ${anger} but no meeting`);
      if (anger < ANGER.meetingAt && called.has(id)) report(`${id}: has a meeting but anger ${anger}`);
    }
  }

  function checkStars(who: string, { stars }: Candidate): void {
    const { starsPerDepartment: each, totalStars: total } = HIRING;
    const values = [stars.office, stars.cleaning, stars.maintenance];
    const sum = values.reduce((a, b) => a + b, 0);
    if (!values.every((v) => whole(v, each.min, each.max)) || !whole(sum, total.min, total.max)) {
      report(`${who}: stars ${values.join('/')}`);
    }
  }

  function checkValues(): void {
    const range = (name: string, value: number, min: number, max?: number) => {
      if (!whole(value, min, max)) report(`${name} is ${value}`);
    };
    range('tick', state.tick, 0);
    // Reputation moves in halves.
    const { reputation } = state;
    if (reputation < REPUTATION.min || reputation > REPUTATION.max) report(`reputation is ${reputation}`);
    range('cashCents', state.cashCents, -Number.MAX_SAFE_INTEGER);
    range('vehicleLevel', state.vehicleLevel, 0, VEHICLES.levels.length);
    range('autoPricePercent', state.autoPricePercent, 0);
    range('overtimeCents', state.overtimeCents, 0);
    range('weekCommissionCents', state.weekCommissionCents, 0);
    const profits = state.weeklyProfitCents;
    if (profits.length > SELLING.averageWeeks || !profits.every(Number.isInteger)) {
      report(`weeklyProfitCents [${profits.join()}] is not at most ${SELLING.averageWeeks} whole amounts`);
    }
    if (state.cashCents < 0 && state.workers.length) report('there are workers despite negative cash');
    if (state.candidates.length > HIRING.candidates) report(`${state.candidates.length} candidates`);
    if (state.phase === 'running' && state.shops.length === 0) report('the game is running with no shop');

    for (const building of state.buildings) {
      range(`${building.id}: anger`, building.anger, ANGER.min, ANGER.max);
      range(`${building.id}: weeklyFeeCents`, building.weeklyFeeCents, 0);
      range(`${building.id}: nameIndex`, building.nameIndex, 0);
      for (const { day, amount } of building.angerLog) {
        if (!whole(day, 0, today) || !(amount > 0)) report(`${building.id}: angerLog day ${day}, amount ${amount}`);
        if (today - day > ANGER.logDays) report(`${building.id}: a log entry older than ${ANGER.logDays} days`);
      }
    }
    for (const department of ['office', 'cleaning', 'maintenance'] as const) {
      const points = state.player.skills[department];
      if (!(points >= 0)) report(`player: ${department} points ${points}`);
    }
    for (const candidate of state.candidates) checkStars(candidate.id, candidate);
    for (const worker of state.workers) {
      checkStars(worker.id, worker);
      if (worker.absentToday && worker.trait && TRAITS[worker.trait].neverAbsent) {
        report(`${worker.id}: is ${worker.trait} and never absent`);
      }
      range(`${worker.id}: speedLevel`, worker.speedLevel, 1, UPGRADES.maxLevel);
      range(`${worker.id}: accuracyLevel`, worker.accuracyLevel, 1, UPGRADES.maxLevel);
      if (new Set(worker.departments).size !== worker.departments.length) report(`${worker.id}: repeated department`);
      if (worker.specialty && worker.stars.maintenance < SPECIALIZATION.minMaintenanceStars) {
        report(`${worker.id}: specialist with ${worker.stars.maintenance} maintenance stars`);
      }
    }
    for (const proposal of state.proposals) {
      const amounts = [...Object.values(proposal.lines), ...Object.values(proposal.suggested)];
      if (!amounts.every((amount) => whole(amount, 0))) report(`${proposal.id}: lines must be whole cents, 0 or more`);
    }
  }
}
