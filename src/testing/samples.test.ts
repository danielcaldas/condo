import { describe, expect, it } from 'vitest';
import type { Actor, Building, GameState, Task, Worker } from '../contracts/types.ts';
import { accuracyOf, isOnDuty } from '../rules/work.ts';
import { roadDistance } from '../town/roads.ts';
import { checkState } from './check.ts';
import { makeMeeting, makeSample } from './samples.ts';

const overdue = (state: GameState) => state.tasks.filter((task) => state.tick >= task.dueTick);
const kinds = (tasks: Task[]) => new Set(tasks.map((task) => task.kind));
const tasksOf = (state: GameState, building: Building) => state.tasks.filter((task) => task.buildingId === building.id);
const taskOfActor = (state: GameState, actor: Actor) => state.tasks.find((task) => task.id === actor.job?.taskId)!;
const logged = (building: Building) => building.angerLog.reduce((sum, entry) => sum + entry.amount, 0);
const districtTypes = (state: GameState) => new Set(state.town.districts.map((district) => district.type));
const phaseOf = (actor: Actor) => actor.job?.phase ?? (actor.movement ? 'returning' : 'idle');

/** Someone working stands at the door of the place their task is done. */
function expectWorkersAtTheirPlace(state: GameState): void {
  const lots = state.town.districts.flatMap((district) => district.lots);
  const access = (lotId: string) => lots.find((lot) => lot.id === lotId)!.access;
  for (const actor of [state.player, ...state.workers]) {
    if (actor.job?.phase !== 'work') continue;
    const task = taskOfActor(state, actor);
    const places = task.place === 'shop'
      ? state.shops.map((shop) => access(shop.lotId))
      : [access(state.buildings.find((b) => b.id === task.buildingId)!.lotId)];
    expect(places).toContainEqual(actor.pos);
  }
}

const day = (tick: number) => Math.floor(tick / 300);
const lotOf = (state: GameState, lotId: string) =>
  state.town.districts.flatMap((district) => district.lots).find((lot) => lot.id === lotId)!;
const buildingOf = (state: GameState, task: Task) => state.buildings.find((b) => b.id === task.buildingId)!;
const promised = (state: GameState, building: Building) => state.promises.some((p) => p.buildingId === building.id);

/**
 * The anger after the rollover of that day, from the log. Where an unpaid bill cut the supply, the
 * owners met on Sunday already, and it went on from 40.
 */
function angerOn(state: GameState, building: Building, last: number): number {
  const cut = tasksOf(state, building).some((task) =>
    task.blockedBy && state.tasks.some(({ id, kind }) => id === task.blockedBy && kind === 'bill'));
  const sunday = day(state.tick) - day(state.tick) % 7 - 1;
  return building.angerLog
    .filter((entry) => entry.day <= last && (!cut || entry.day > sunday))
    .reduce((sum, entry) => sum + entry.amount, cut ? 40 : 0);
}

/** Seconds of work by task kind (spec sections 6 to 8). */
function expectedSeconds(state: GameState, task: Task): number {
  const size = task.proposalId
    ? state.proposals.find((p) => p.id === task.proposalId)!.size
    : buildingOf(state, task).size;
  if (task.kind === 'cleaning') return { S: 7, M: 20, L: 40 }[size];
  if (task.kind === 'proposal') return { S: 10, M: 20, L: 35 }[size];
  if (task.issue) {
    return ({
      brokenGlass: 8, stuckDoor: 8, deadLight: 6, leakingPipe: 18, alarmFault: 15, stuckElevator: 25,
      powerFailure: 35, waterFailure: 35, pumpFailure: 35, elevatorCrash: 45, fire: 60,
    })[task.issue];
  }
  return { bill: 5, email: 4, majorRepair: 10, inspection: 10, meeting: 0, issue: 0 }[task.kind];
}

/** Ticks from creation to deadline. */
function expectedDue(task: Task): number {
  if (task.issue) {
    if (['brokenGlass', 'stuckDoor', 'deadLight'].includes(task.issue)) return 1500;
    return ['leakingPipe', 'alarmFault', 'stuckElevator'].includes(task.issue) ? 900 : 300;
  }
  return {
    bill: 2100, email: 900, cleaning: 900, majorRepair: 2100, proposal: 1200, inspection: 600, meeting: 600, issue: 0,
  }[task.kind];
}

describe.each(['early', 'busy', 'huge'] as const)('tasks in %s', (name) => {
  const state = makeSample(name);
  const bills = state.tasks.filter((t) => t.kind === 'bill');

  it('take the time and have the deadline of their kind', () => {
    for (const task of state.tasks) {
      expect([task.kind, task.baseSeconds]).toEqual([task.kind, expectedSeconds(state, task)]);
      expect([task.kind, task.dueTick - task.createdTick]).toEqual([task.kind, expectedDue(task)]);
    }
  });

  it('has bills from Monday rollovers and cleanings from Tuesday and Friday ones', () => {
    for (const bill of bills) expect(bill.createdTick % 2100).toBe(0);
    for (const cleaning of state.tasks.filter((t) => t.kind === 'cleaning')) {
      expect([300, 1200]).toContain(cleaning.createdTick % 2100);
    }
    const once = state.tasks.filter((t) => t.kind === 'cleaning').map((t) => `${t.buildingId} ${t.createdTick}`);
    expect(new Set(once).size).toBe(once.length);
  });

  it('has at most a week of bills, the first two for power and water', () => {
    const weeks = new Map<string, Task[]>();
    for (const bill of bills) {
      const week = `${bill.buildingId} ${bill.createdTick}`;
      weeks.set(week, [...(weeks.get(week) ?? []), bill]);
    }
    for (const week of weeks.values()) {
      const size = buildingOf(state, week[0]!).size;
      const count = (utility: Task['utility']) => week.filter((bill) => bill.utility === utility).length;
      expect(count('power')).toBeLessThanOrEqual(1);
      expect(count('water')).toBeLessThanOrEqual(1);
      expect(count(null)).toBeLessThanOrEqual({ S: 0, M: 1, L: 2 }[size]);
    }
  });

  it('cuts the supply of every utility bill three days overdue, and of no other', () => {
    for (const bill of bills.filter((b) => b.utility)) {
      const cuts = state.tasks.filter((t) => t.blockedBy === bill.id);
      if (state.tick - bill.dueTick < 900) {
        expect(cuts).toEqual([]);
        continue;
      }
      expect(cuts.map((t) => [t.issue, t.buildingId, t.createdTick]))
        .toEqual([[`${bill.utility}Failure`, bill.buildingId, bill.dueTick + 900]]);
    }
  });

  it('gives a water failure the tick of the power failure that caused it', () => {
    for (const water of state.tasks.filter((t) => t.issue === 'waterFailure' && t.blockedBy)) {
      const blocker = state.tasks.find((t) => t.id === water.blockedBy)!;
      if (blocker.issue === 'powerFailure') expect(water.createdTick).toBe(blocker.createdTick);
    }
  });

  it('times a travel job like its movement, and starts the route where the person is', () => {
    for (const actor of [state.player, ...state.workers]) {
      if (!actor.movement) continue;
      expect(actor.pos).toEqual(actor.movement.route.path[0]);
      if (!actor.job) continue;
      const { elapsedTicks, totalTicks } = actor.movement;
      expect(actor.job).toMatchObject({ elapsedTicks, totalTicks });
    }
  });

  it('leaves nobody idle or walking back beside free work they cover', () => {
    const free = new Set(state.tasks.filter((t) => !t.assignee && !t.blockedBy).map((t) => t.department));
    for (const worker of state.workers.filter((w) => !w.job && !w.absentToday)) {
      expect(worker.departments.filter((department) => free.has(department))).toEqual([]);
    }
  });

  it('gives relentless workers both weekend days, and only them', () => {
    for (const worker of state.workers) {
      const on = worker.trait === 'relentless';
      expect(worker.weekend).toEqual({ sat: on, sun: on });
    }
  });
});

describe.each(['early', 'busy', 'huge'] as const)('makeSample(%s)', (name) => {
  it('is a coherent running game', () => {
    const state = makeSample(name);
    expect(() => checkState(state)).not.toThrow();
    expect(state).toMatchObject({ phase: 'running', paused: false, meeting: null });
    expectWorkersAtTheirPlace(state);
  });

  it('is the same every time, as a fresh object', () => {
    const first = makeSample(name);
    const second = makeSample(name);
    expect(second).toEqual(first);
    first.buildings[0]!.anger = 77;
    first.town.districts[0]!.lots.length = 0;
    expect(makeSample(name)).toEqual(second);
  });
});

describe('early', () => {
  const state = makeSample('early');

  it('has the starting cash and the starter fee', () => {
    expect(state.cashCents).toBe(50_000);
    expect(state.buildings[0]!.weeklyFeeCents).toBe(8_500);
    expect(state.proposals[0]!.expiresTick).toBe(state.tasks.find((t) => t.kind === 'proposal')!.createdTick + 1200);
  });

  it('is the second day with one shop and the starter building', () => {
    expect(Math.floor(state.tick / 300)).toBe(1);
    expect(state.shops).toHaveLength(1);
    expect(state.buildings.map((b) => b.size)).toEqual(['S']);
    expect(state.workers).toEqual([]);
    expect(state.candidates).toHaveLength(6);
    expect(state.proposals.map((p) => p.status)).toEqual(['open']);
  });

  it('has bills, an email, a cleaning, a minor issue and the proposal to do', () => {
    expect(state.tasks.map((task) => task.kind).sort())
      .toEqual(['bill', 'bill', 'cleaning', 'email', 'issue', 'proposal']);
    expect(['brokenGlass', 'stuckDoor', 'deadLight']).toContain(state.tasks.find((t) => t.issue)!.issue);
    expect(overdue(state)).toEqual([]);
  });
});

describe('busy', () => {
  const state = makeSample('busy');
  const travellers = [state.player, ...state.workers].filter((actor) => actor.movement);

  /** Work seconds a week by size and district, from the tables of spec sections 6 and 7. */
  const work: Record<string, number> = {
    'S oldQuarter': 36.054, 'M oldQuarter': 109.547, 'L oldQuarter': 213.410,
    'S riverside': 35.527, 'M riverside': 111.958, 'L riverside': 214.507,
  };
  /** The price formula of spec section 9, in cents. */
  function fee(lotId: string, size: 'S' | 'M' | 'L', tiles?: number): number {
    const lot = lotOf(state, lotId);
    const district = state.town.districts.find((d) => d.lots.some((l) => l.id === lotId))!;
    const distance = tiles
      ?? Math.min(...state.shops.map((s) => roadDistance(state.town, lot.access, lotOf(state, s.lotId).access)));
    const travel = (2 + { S: 0.7, M: 3, L: 6 }[size]) * distance / 5;
    return Math.round(2 * (work[`${size} ${district.type}`]! + travel) * { S: 1, M: 1.1, L: 1.2 }[size] / 5) * 500;
  }

  it('charges the suggested fee, the starter at the 12-tile distance', () => {
    const [home, ...others] = state.buildings;
    expect(home!.weeklyFeeCents).toBe(8_500);
    for (const b of others) expect(b.weeklyFeeCents).toBe(fee(b.lotId, b.size));
    for (const proposal of state.proposals) {
      const { management, cleaning, maintenance, others: rest } = proposal.suggested;
      expect(management + cleaning + maintenance + rest).toBe(fee(proposal.lotId, proposal.size));
    }
  });

  it('keeps books that add up', () => {
    // Wages for 5, 4, 4, 3, 4 and 4 stars, and two shops.
    const costs = 21_000 + 18_000 + 18_000 + 15_000 + 18_000 + 18_000 + 2 * 5_000;
    const weekly = state.buildings.reduce((sum, b) => sum + b.weeklyFeeCents, 0) - costs;
    expect(state.weeklyProfitCents).toEqual([0.7, 0.8, 0.9, 1].map((share) => Math.round(weekly * share)));
    expect(state.weekCommissionCents).toBe(20_000);
    expect(state.cashCents).toBe(weekly * 3 + 20_000);
    expect(state.overtimeCents).toBe(0);
  });

  it('walks at 6.25 tiles a second with the first vehicle upgrade', () => {
    expect(state.vehicleLevel).toBe(1);
    for (const { movement } of travellers) expect(movement!.totalTicks).toBe(Math.max(1, Math.round(movement!.route.distance * 10 / 6.25)));
  });

  it('sets expiry, answer, promise and relapse ticks', () => {
    for (const proposal of state.proposals) {
      expect(proposal.expiresTick).toBeGreaterThan(state.tick);
      expect(proposal.expiresTick - 1200).toBeLessThanOrEqual(state.tick);
    }
    const asked = state.tasks.find((t) => t.kind === 'proposal')!;
    expect(state.proposals.find((p) => p.status === 'open')!.expiresTick).toBe(asked.createdTick + 1200);
    const { answerTick } = state.proposals.find((p) => p.status === 'sent')!;
    expect(answerTick!).toBeGreaterThan(state.tick);
    expect(answerTick!).toBeLessThanOrEqual(state.tick + 300);
    const [promise] = state.promises;
    const inspection = state.tasks.find((t) => t.id === promise!.taskId)!;
    expect(promise!.dueTick).toBe(inspection.createdTick + 600);
    expect(promise!.dueTick).toBeGreaterThan(state.tick);
    expect(state.relapses.map((r) => r.dueTick - state.tick)).toEqual([1500]);
  });

  it('has a supply cut for an unpaid bill', () => {
    const cut = state.tasks.find((t) => t.blockedBy && state.tasks.some((b) => b.id === t.blockedBy && b.kind === 'bill'))!;
    const bill = state.tasks.find((t) => t.id === cut.blockedBy)!;
    expect(state.tick - bill.dueTick).toBeGreaterThanOrEqual(900);
    expect(cut.issue).toBe(`${bill.utility}Failure`);
  });

  it('shows the anger left by a won meeting and what came after', () => {
    const building = state.buildings.find((b) => promised(state, b))!;
    const held = state.tasks.find((t) => t.id === state.promises[0]!.taskId)!.createdTick;
    const since = building.angerLog.filter((e) => e.day > day(held));
    expect(building.anger).toBe(40 + since.reduce((sum, e) => sum + e.amount, 0));
    expect(building.anger).toBe(46);
    expect(logged(building) - since.reduce((sum, e) => sum + e.amount, 0)).toBeGreaterThanOrEqual(100);
  });

  it('called the meeting at the rollover where anger reached 100', () => {
    const meeting = state.tasks.find((t) => t.kind === 'meeting')!;
    expect(meeting.createdTick % 300).toBe(0);
    expect(angerOn(state, buildingOf(state, meeting), day(meeting.createdTick))).toBeGreaterThanOrEqual(100);
    expect(angerOn(state, buildingOf(state, meeting), day(meeting.createdTick) - 1)).toBeLessThan(100);
  });

  it('had a meeting on Sunday, three days after the supply was cut, where nobody paid since', () => {
    const { angerLog } = buildingOf(state, state.tasks.find((t) => t.kind === 'meeting')!);
    const upTo = (last: number) => angerLog.filter((e) => e.day <= last).reduce((sum, e) => sum + e.amount, 0);
    // Day 37 is a Wednesday. The bill was late from day 28, the outage from day 32: 4 x 6 + 25 x 2, then 29 more.
    expect([upTo(33), upTo(34)]).toEqual([74, 103]);
  });

  it('has its mid-teleport worker just past the jump', () => {
    const { movement } = state.workers.find((w) => w.movement?.route.teleportAfter != null)!;
    const { route, elapsedTicks, totalTicks } = movement!;
    const walked = route.distance * elapsedTicks / totalTicks;
    expect(walked).toBeGreaterThan(route.teleportAfter!);
    expect(walked).toBeLessThanOrEqual(route.teleportAfter! + 1);
  });

  it('is in week 6 with 8 buildings of all sizes and 2 shops', () => {
    expect(Math.floor(state.tick / 300 / 7)).toBe(5);
    expect(state.buildings).toHaveLength(8);
    expect(new Set(state.buildings.map((b) => b.size))).toEqual(new Set(['S', 'M', 'L']));
    expect(state.shops).toHaveLength(2);
    expect(state.weeklyProfitCents).toHaveLength(4);
    expect(state.candidates).toHaveLength(6);
  });

  it('has a varied team', () => {
    const { workers } = state;
    expect(workers.length).toBeGreaterThanOrEqual(4);
    expect(workers.length).toBeLessThanOrEqual(6);
    expect(new Set(workers.map((w) => w.trait))).toEqual(new Set(['relentless', 'quick', 'careful', null]));
    expect(workers.some((w) => w.specialty)).toBe(true);
    expect(workers.filter((w) => w.absentToday)).toHaveLength(1);
    expect(new Set(workers.map((w) => w.speedLevel)).size).toBeGreaterThan(2);
    expect(new Set(workers.map((w) => w.accuracyLevel)).size).toBeGreaterThan(2);
  });

  it('has people travelling, working, idle and going back', () => {
    expect(new Set(state.workers.map(phaseOf))).toEqual(new Set(['travel', 'work', 'idle', 'returning']));
    expect(phaseOf(state.player)).toBe('travel');
    expect(state.player.movement!.route.teleportAfter).toBeNull();
  });

  it('has one route with a teleport, part of the way through, with road on both sides', () => {
    const jumps = travellers.filter((a) => a.movement!.route.teleportAfter !== null);
    expect(jumps).toHaveLength(1);
    const { route, elapsedTicks, totalTicks } = jumps[0]!.movement!;
    expect(route.teleportAfter!).toBeGreaterThan(0);
    expect(route.distance).toBeGreaterThan(route.teleportAfter!);
    expect(elapsedTicks).toBeGreaterThan(0);
    expect(elapsedTicks).toBeLessThan(totalTicks);
  });

  it('has overdue tasks of several kinds and a severe issue', () => {
    expect(kinds(overdue(state))).toEqual(new Set(['bill', 'email', 'cleaning', 'issue', 'majorRepair']));
    expect(state.tasks.some((t) => t.issue === 'elevatorCrash')).toBe(true);
  });

  it('has a power failure that blocks a water failure where there is a pump', () => {
    const water = state.tasks.find((t) => t.issue === 'waterFailure' && t.blockedBy)!;
    const power = state.tasks.find((t) => t.id === water.blockedBy)!;
    expect(power.issue).toBe('powerFailure');
    expect(state.buildings.find((b) => b.id === water.buildingId)!.features).toContain('pump');
  });

  it('goes from calm to furious, with logs that add up to the anger', () => {
    expect(state.buildings.map((b) => b.anger).sort((a, b) => a - b)).toEqual([0, 0, 42, 46, 50, 78, 93, 100]);
    for (const building of state.buildings.filter((b) => !promised(state, b))) expect(building.anger).toBe(Math.min(100, logged(building)));
  });

  it('logs exactly one rollover per day late for every overdue task', () => {
    const perDay = { bill: 4, email: 3, cleaning: 3, majorRepair: 5 } as Record<string, number>;
    const issueDay = { leakingPipe: 5, powerFailure: 25, waterFailure: 25, elevatorCrash: 25, fire: 25 } as Record<string, number>;
    for (const task of overdue(state)) {
      const building = state.buildings.find((b) => b.id === task.buildingId)!;
      const entries = building.angerLog.filter((entry) => entry.taskId === task.id);
      const expected = [];
      for (let day = Math.ceil(task.dueTick / 300); day * 300 <= state.tick; day += 1) expected.push(day);
      expect(entries.map((e) => e.day)).toEqual(expected);
      expect(entries.every((e) => e.amount === (task.issue ? issueDay[task.issue] : perDay[task.kind]))).toBe(true);
    }
  });

  it('has a promised inspection, open and sent proposals, and one called meeting', () => {
    const [promise] = state.promises;
    expect(state.tasks.find((t) => t.id === promise!.taskId)!.kind).toBe('inspection');
    expect(new Set(state.proposals.map((p) => p.status))).toEqual(new Set(['open', 'sent']));
    const meetings = state.tasks.filter((t) => t.kind === 'meeting');
    expect(meetings).toHaveLength(1);
    expect(state.buildings.find((b) => b.id === meetings[0]!.buildingId)!.anger).toBe(100);
    expect(state.tick).toBeLessThan(meetings[0]!.dueTick);
  });
});

describe('makeMeeting', () => {
  const state = makeMeeting();
  const meeting = state.meeting!;

  it('is busy with the meeting open', () => {
    expect(() => checkState(state)).not.toThrow();
    expect(state.tick).toBe(makeSample('busy').tick);
    expect(state.tasks.filter((t) => t.kind === 'meeting')).toEqual([]);
    expect(state.player).toMatchObject({ job: null, movement: null });
    expect(meeting).toMatchObject({ current: 0, score: 0 });
    const building = state.buildings.find((b) => b.id === meeting.buildingId)!;
    expect(state.player.pos).toEqual(lotOf(state, building.lotId).access);
  });

  it('puts the complaints in order of anger added', () => {
    const building = state.buildings.find((b) => b.id === meeting.buildingId)!;
    const added = meeting.complaints.map((c) =>
      building.angerLog.filter((e) => e.taskId === c.taskId).reduce((sum, e) => sum + e.amount, 0));
    // A power cut six days late, its bill ten days late, a leak three days late.
    expect(added).toEqual([150, 40, 15]);
    expect(meeting.complaints.map((c) => c.resolved)).toEqual([true, true, false]);
  });

  it('has three complaints from different owners, one still unresolved', () => {
    expect(meeting.complaints).toHaveLength(3);
    expect(new Set(meeting.complaints.map((c) => c.owner)).size).toBe(3);
    expect(meeting.complaints.filter((c) => !c.resolved)).toHaveLength(1);
    const building = state.buildings.find((b) => b.id === meeting.buildingId)!;
    for (const complaint of meeting.complaints) {
      expect(building.angerLog.some((e) => e.taskId === complaint.taskId)).toBe(true);
      expect(tasksOf(state, building).some((t) => t.id === complaint.taskId)).toBe(!complaint.resolved);
    }
  });
});

describe('huge', () => {
  const state = makeSample('huge');

  it('has 200 buildings, 100 workers, about 1500 tasks and several shops', () => {
    expect(state.buildings).toHaveLength(200);
    expect(state.workers).toHaveLength(100);
    expect(state.tasks.length).toBeGreaterThan(1400);
    expect(state.tasks.length).toBeLessThan(1600);
    expect(state.shops.length).toBeGreaterThanOrEqual(5);
    expect(districtTypes(state)).toEqual(new Set(['oldQuarter', 'riverside', 'highRises']));
  });

  it('is the size of a real town of 200 buildings, late in the game', () => {
    expect(state.town.districts).toHaveLength(26);
    expect(day(state.tick)).toBeGreaterThanOrEqual(800);
    expect(day(state.tick) % 7).toBe(2);
    for (const district of state.town.districts) {
      const lots = new Set(district.lots.map((lot) => lot.id));
      expect(state.buildings.filter((b) => lots.has(b.lotId)).length).toBeGreaterThanOrEqual(5);
    }
  });

  it('charges the starter the 12-tile fee and walks at 7.5 tiles a second', () => {
    expect(state.buildings[0]!.weeklyFeeCents).toBe(8_500);
    for (const { movement } of [state.player, ...state.workers]) {
      if (movement) expect(movement.totalTicks).toBe(Math.max(1, Math.round(movement.route.distance * 10 / 7.5)));
    }
    const wages = state.workers.reduce(
      (sum, w) => sum + 6_000 + 3_000 * (w.stars.office + w.stars.cleaning + w.stars.maintenance), 0);
    const fees = state.buildings.reduce((sum, b) => sum + b.weeklyFeeCents, 0);
    const weekly = fees - wages - state.shops.length * 5_000;
    expect(state.weeklyProfitCents).toEqual([0.85, 1.1, 0.95, 1].map((share) => Math.round(weekly * share)));
    expect(state.cashCents).toBe(Math.abs(weekly) * 4);
  });

  it('only repeats work for people who can fail', () => {
    for (const worker of state.workers.filter((w) => w.job?.attempt === 2)) {
      expect(accuracyOf(worker)).toBeLessThan(1);
    }
  });

  it('mixes sizes and anger', () => {
    const count = (test: (b: Building) => boolean) => state.buildings.filter(test).length;
    for (const size of ['S', 'M', 'L']) expect(count((b) => b.size === size)).toBeGreaterThan(20);
    expect(count((b) => b.anger === 0)).toBeGreaterThan(60);
    expect(count((b) => b.anger > 0 && b.anger < 50)).toBeGreaterThan(20);
    expect(count((b) => b.anger >= 50 && b.anger < 90)).toBeGreaterThan(10);
    expect(count((b) => b.anger >= 90)).toBeGreaterThan(3);
    for (const b of state.buildings) expect(b.anger).toBe(Math.min(100, logged(b)));
    for (const meeting of state.tasks.filter((t) => t.kind === 'meeting')) {
      const building = buildingOf(state, meeting);
      expect(angerOn(state, building, day(meeting.createdTick))).toBeGreaterThanOrEqual(100);
      expect(angerOn(state, building, day(meeting.createdTick) - 1)).toBeLessThan(100);
      expect(state.tick).toBeLessThan(meeting.dueTick);
    }
    for (const b of state.buildings.filter((x) => x.anger === 100)) {
      expect(tasksOf(state, b).some((t) => t.kind === 'meeting')).toBe(true);
    }
  });

  it('has workers in every state', () => {
    const states = new Set(state.workers.map((w: Worker) => {
      if (w.absentToday) return 'absent';
      if (w.job) return `${w.job.phase} ${taskOfActor(state, w).place}`;
      return phaseOf(w);
    }));
    expect(states).toEqual(new Set([
      'absent', 'idle', 'returning', 'travel site', 'travel shop', 'work site', 'work shop',
    ]));
    expect(state.workers.some((w) => w.job?.attempt === 2)).toBe(true);
    expect(state.workers.some((w) => w.movement && w.movement.route.teleportAfter !== null)).toBe(true);
    for (const w of state.workers.filter((x) => x.job)) expect(isOnDuty(w, state.tick)).toBe(true);
  });

  it('is built well under a second', () => {
    const times = [0, 1, 2].map(() => {
      const start = performance.now();
      makeSample('huge');
      return performance.now() - start;
    });
    console.log(`huge sample built in ${Math.min(...times).toFixed(0)} ms`);
    expect(Math.min(...times)).toBeLessThan(1000);
  });
});

describe('the player of a sample', () => {
  it.each([
    ['early', () => makeSample('early')], ['busy', () => makeSample('busy')], ['huge', () => makeSample('huge')], ['meeting', makeMeeting],
  ])('is at level 3 in everything: %s', (_, make) => {
    expect(make().player.skills).toEqual({ office: 80, cleaning: 80, maintenance: 80 });
  });
});
