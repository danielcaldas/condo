import { describe, expect, it } from 'vitest';
import type { Actor, Building, GameState, Task, Worker } from '../contracts/types.ts';
import { isOnDuty } from '../rules/work.ts';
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
    expect(state.buildings.map((b) => b.anger).sort((a, b) => a - b)).toEqual([0, 0, 21, 30, 50, 72, 95, 100]);
    for (const building of state.buildings) expect(building.anger).toBe(Math.min(100, logged(building)));
  });

  it('logs exactly one rollover per day late for every overdue task', () => {
    const perDay = { bill: 4, email: 3, cleaning: 3, majorRepair: 5 } as Record<string, number>;
    const issueDay = { leakingPipe: 5, powerFailure: 15, waterFailure: 15, elevatorCrash: 15, fire: 15 } as Record<string, number>;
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

  it('mixes sizes and anger', () => {
    const count = (test: (b: Building) => boolean) => state.buildings.filter(test).length;
    for (const size of ['S', 'M', 'L']) expect(count((b) => b.size === size)).toBeGreaterThan(20);
    expect(count((b) => b.anger === 0)).toBeGreaterThan(60);
    expect(count((b) => b.anger > 0 && b.anger < 50)).toBeGreaterThan(20);
    expect(count((b) => b.anger >= 50 && b.anger < 90)).toBeGreaterThan(10);
    expect(count((b) => b.anger >= 90)).toBeGreaterThan(3);
    for (const b of state.buildings) expect(b.anger).toBe(Math.min(100, logged(b)));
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
  }, 30_000);
});
