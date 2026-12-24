import { describe, expect, it } from 'vitest';
import type { EngineModule } from '../../contracts/api.ts';
import type { IssueType, Relapse, Task, Worker } from '../../contracts/types.ts';
import { loseBuilding } from '../helpers.ts';
import { addBuildings, fakeInspection, fakeTask, fakeWorker, game, issuesOf } from './testkit.ts';

/** Day 5 is a Saturday. */
const SATURDAY = 1500;

/** One large building. */
function setup(before: EngineModule[] = []) {
  const play = game(1, before);
  const [building] = addBuildings(play.state, 1, 'L');
  return { ...play, id: building!.id };
}

type Play = ReturnType<typeof setup>;

/** Finishes this many tasks made from `spec`, all in the same tick. */
function finishMany(play: Play, count: number, actorId: string, spec: Partial<Task>): void {
  const tasks = Array.from({ length: count }, () => fakeTask(play.state, { buildingId: play.id, ...spec }));
  play.send(...tasks.map(({ id }) => ({ type: 'assignWorker' as const, workerId: actorId, taskId: id })));
}

function relapseShare(
  repairs: number, spec: Partial<Worker> & { maintenance: number } | null, tick: number,
): number {
  const play = setup();
  const actorId = spec ? fakeWorker(play.state, spec).id : 'player';
  play.state.tick = tick;
  // In batches, because finishing a task searches all the open ones.
  for (let done = 0; done < repairs; done += 1000) finishMany(play, 1000, actorId, { issue: 'leakingPipe' });
  return play.state.relapses.length / repairs;
}

describe('a repaired issue', () => {
  // The rarer the return, the more repairs it takes to measure it.
  it.each([
    ['the player', null, 0, 0.1, 20_000, 0.12],
    ['a worker with no maintenance stars', { maintenance: 0 }, 0, 0.4, 10_000, 0.12],
    ['a worker with 3 stars', { maintenance: 3 }, 0, 0.05, 20_000, 0.12],
    ['a water specialist', { maintenance: 2, specialty: 'water' }, 0, 0.02, 20_000, 0.2],
    // Half of 3 stars, rounded down, is 1.
    ['a worker with 3 stars at the weekend', { maintenance: 3 }, SATURDAY, 0.25, 10_000, 0.12],
  ] as const)('comes back as often as expected after %s', (_, worker, tick, chance, repairs, tolerance) => {
    const share = relapseShare(repairs, worker, tick);
    expect(share).toBeGreaterThan(chance * (1 - tolerance));
    expect(share).toBeLessThan(chance * (1 + tolerance));
  }, 30_000);

  it('comes back after a water failure that nothing was blocking', () => {
    const play = setup();
    const worker = fakeWorker(play.state, { maintenance: 0 });
    finishMany(play, 1000, worker.id, { issue: 'waterFailure' });
    // 40% of 1,000.
    expect(play.state.relapses.length).toBeGreaterThan(350);
    expect(play.state.relapses.length).toBeLessThan(450);
    expect(play.state.relapses.every((relapse) => relapse.issue === 'waterFailure')).toBe(true);
  });

  it('comes back 3 to 14 whole days after the repair, any of them', () => {
    const play = setup();
    const worker = fakeWorker(play.state, { maintenance: 0 });
    play.state.tick = 1234;
    finishMany(play, 4000, worker.id, { issue: 'leakingPipe' });
    const counts = new Map<number, number>();
    for (const relapse of play.state.relapses) {
      expect(relapse).toMatchObject({ buildingId: play.id, issue: 'leakingPipe' });
      const wait = (relapse.dueTick - 1234) / 300;
      counts.set(wait, (counts.get(wait) ?? 0) + 1);
    }
    expect([...counts.keys()].sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    // About 1,600 relapses over 12 days.
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(90);
      expect(count).toBeLessThan(180);
    }
  });

  it('is scheduled only for issues', () => {
    const play = setup();
    const worker = fakeWorker(play.state, { maintenance: 0 });
    finishMany(play, 100, worker.id, { kind: 'cleaning', department: 'cleaning' });
    finishMany(play, 100, worker.id, { kind: 'bill', department: 'office', utility: 'power' });
    finishMany(play, 100, worker.id, { kind: 'inspection', department: null, issue: 'leakingPipe' });
    expect(play.state.relapses).toEqual([]);
  });

  it('is not scheduled when the building is gone', () => {
    const closing: EngineModule = {
      id: 'core',
      taskCompleted: (ctx, task) => loseBuilding(ctx, task.buildingId!),
    };
    const play = setup([closing]);
    const worker = fakeWorker(play.state, { maintenance: 0 });
    finishMany(play, 100, worker.id, { issue: 'leakingPipe' });
    expect(play.state.buildings).toEqual([]);
    expect(play.state.relapses).toEqual([]);
  });

  it('never brings back an outage that was only removed with it', () => {
    const play = setup();
    const worker = fakeWorker(play.state, { maintenance: 0 });
    for (let i = 0; i < 200; i += 1) {
      const power = fakeTask(play.state, { buildingId: play.id, issue: 'powerFailure' });
      fakeTask(play.state, { buildingId: play.id, issue: 'waterFailure', blockedBy: power.id });
      play.complete(power.id, worker.id);
    }
    expect(play.state.relapses.length).toBeGreaterThan(40);
    expect(play.state.relapses.map((relapse) => relapse.issue)).not.toContain('waterFailure');
  });
});

describe('a due relapse', () => {
  function relapse(play: Play, issue: IssueType, dueTick = 0): Relapse {
    return { buildingId: play.id, issue, dueTick };
  }

  it('creates the issue at its tick and not before', () => {
    const play = setup();
    const later = relapse(play, 'leakingPipe', 700);
    play.state.relapses = [later];
    play.state.tick = 699;
    play.send();
    expect(play.state.tasks).toEqual([]);
    expect(play.state.relapses).toEqual([later]);
    const events = play.send();
    expect(play.state.relapses).toEqual([]);
    expect(play.state.tasks).toMatchObject([{
      kind: 'issue', department: 'maintenance', place: 'site', buildingId: play.id,
      issue: 'leakingPipe', blockedBy: null, createdTick: 700,
    }]);
    expect(events).toEqual([
      { type: 'taskCreated', taskId: play.state.tasks[0]!.id, kind: 'issue', buildingId: play.id },
    ]);
  });

  it.each([
    // 5, 3 and 1 days of 300 ticks, counted from tick 1234.
    ['brokenGlass', 8, 2734],
    ['leakingPipe', 18, 2134],
    ['fire', 60, 1534],
  ] as const)('gives %s its work time and deadline', (issue, seconds, dueTick) => {
    const play = setup();
    play.state.relapses = [relapse(play, issue)];
    play.state.tick = 1234;
    play.send();
    expect(play.state.tasks).toMatchObject([{ issue, baseSeconds: seconds, createdTick: 1234, dueTick }]);
  });

  it('is dropped when that type is open already', () => {
    const play = setup();
    const open = fakeTask(play.state, { buildingId: play.id, issue: 'leakingPipe' });
    play.state.relapses = [relapse(play, 'leakingPipe'), relapse(play, 'stuckDoor')];
    play.send();
    expect(issuesOf(play.state, play.id)).toEqual(['leakingPipe', 'stuckDoor']);
    expect(play.state.relapses).toEqual([]);
    play.complete(open.id);
    expect(issuesOf(play.state, play.id)).toEqual(['stuckDoor']);
  });

  it('still happens when only an inspection names that type', () => {
    const play = setup();
    fakeInspection(play.state, play.id, 'leakingPipe');
    play.state.relapses = [relapse(play, 'leakingPipe')];
    play.send();
    expect(play.state.tasks.map((task) => task.kind)).toEqual(['inspection', 'issue']);
  });

  it('creates one issue when two of the same type are due', () => {
    const play = setup();
    play.state.relapses = [relapse(play, 'stuckDoor'), relapse(play, 'stuckDoor')];
    play.send();
    expect(issuesOf(play.state, play.id)).toEqual(['stuckDoor']);
    expect(play.state.relapses).toEqual([]);
  });

  it('is dropped when the building is gone', () => {
    const play = setup();
    play.state.relapses = [{ buildingId: 'gone', issue: 'stuckDoor', dueTick: 0 }];
    play.send();
    expect(play.state.tasks).toEqual([]);
    expect(play.state.relapses).toEqual([]);
  });

  it('cuts the water with the power in a building with a pump', () => {
    const play = setup();
    play.state.relapses = [relapse(play, 'powerFailure')];
    play.send();
    const [power, water] = play.state.tasks;
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure', 'waterFailure']);
    expect(water!.blockedBy).toBe(power!.id);
  });
});
