import { describe, expect, it } from 'vitest';
import type { Command, EngineModule } from '../../contracts/api.ts';
import type { Building, Complaint, OwnerId, Task } from '../../contracts/types.ts';
import { addBuildings, fakeTask, game } from './testkit.ts';

type Play = ReturnType<typeof game>;

const promise: Command = { type: 'answerComplaint', response: 'promise' };
const apologise: Command = { type: 'answerComplaint', response: 'apologise' };

/** A building in a meeting about these tasks, set up by hand. Amelia always passes it. */
function seat(play: Play, building: Building, taskIds: string[]): void {
  const owners: OwnerId[] = ['amelia', 'vasconcelos', 'cardoso'];
  building.anger = 100;
  play.state.meeting = {
    buildingId: building.id, current: 0, score: 0,
    complaints: taskIds.map((taskId, i): Complaint => ({
      taskId, kind: 'email', issue: null, owner: owners[i]!,
      resolved: !play.state.tasks.some((task) => task.id === taskId),
    })),
  };
}

/** One building, and one open email that was promised at tick 1000: due at tick 1600. */
function promised(seed = 1, before: EngineModule[] = []) {
  const play = game(seed, before);
  const [building] = addBuildings(play.state, 1, 'S');
  const task = fakeTask(play.state, { kind: 'email', buildingId: building!.id });
  play.state.tick = 1000;
  seat(play, building!, [task.id]);
  // The second point Amelia needs is not on offer: a promise is worth 1, so give it here.
  play.state.meeting!.score = 1;
  play.send(promise);
  return { play, building: building!, task };
}

const inspections = (play: Play): Task[] => play.state.tasks.filter(({ kind }) => kind === 'inspection');

describe('making a promise', () => {
  it('records the open task, due in 2 days', () => {
    const { play, building, task } = promised();
    expect(play.state.promises).toEqual([{ buildingId: building.id, taskId: task.id, dueTick: 1600 }]);
    expect(inspections(play)).toEqual([]);
  });

  it('adds an inspection for a fixed problem, and records that', () => {
    const play = game();
    const [building] = addBuildings(play.state, 1, 'S');
    play.state.tick = 1000;
    seat(play, building!, ['gone-1']);
    play.state.meeting!.score = 1;
    play.send(promise);
    const [inspection] = inspections(play);
    expect(inspection).toMatchObject({
      buildingId: building!.id, place: 'site', department: null, issue: null, baseSeconds: 10,
      createdTick: 1000, dueTick: 1600, blockedBy: null,
    });
    expect(play.state.promises).toEqual([{ buildingId: building!.id, taskId: inspection!.id, dueTick: 1600 }]);
  });

  it('cannot renew one: the earlier due tick stays, on a single record', () => {
    const { play, building, task } = promised();
    play.state.tick = 1200;
    seat(play, building, [task.id]);
    play.state.meeting!.score = 1;
    play.send(promise);
    expect(play.state.promises).toEqual([{ buildingId: building.id, taskId: task.id, dueTick: 1600 }]);
  });

  it('leaves the older ones alone when it is about another task', () => {
    const { play, building, task } = promised();
    const bill = fakeTask(play.state, { kind: 'bill', buildingId: building.id });
    play.state.tick = 1200;
    seat(play, building, [bill.id]);
    play.state.meeting!.score = 1;
    play.send(promise);
    expect(play.state.promises).toEqual([
      { buildingId: building.id, taskId: task.id, dueTick: 1600 },
      { buildingId: building.id, taskId: bill.id, dueTick: 1800 },
    ]);
  });

  it('records one for each promise in a meeting', () => {
    const play = game();
    const [building] = addBuildings(play.state, 1, 'S');
    const bill = fakeTask(play.state, { kind: 'bill', buildingId: building!.id });
    seat(play, building!, [bill.id, 'gone-1']);
    play.send(promise, promise);
    expect(play.state.promises.map(({ taskId }) => taskId)).toEqual([bill.id, inspections(play)[0]!.id]);
  });

  it('vanishes with a lost meeting', () => {
    const play = game();
    const [building] = addBuildings(play.state, 1, 'S');
    const bill = fakeTask(play.state, { kind: 'bill', buildingId: building!.id });
    seat(play, building!, ['gone-1', bill.id]);
    play.send(promise, { type: 'meetingTimeout' });
    expect(play.state.buildings).toEqual([]);
    expect(play.state.promises).toEqual([]);
    expect(play.state.tasks).toEqual([]);
  });
});

describe('a kept promise', () => {
  it('is forgotten as soon as the task is done', () => {
    const { play, building, task } = promised();
    const events = play.complete(task.id);
    expect(play.state.promises).toEqual([]);
    play.state.tick = 1600;
    events.push(...play.send());
    expect(events.map(({ type }) => type)).not.toContain('promiseBroken');
    expect(building.angerLog).toEqual([]);
  });

  it('counts a task finished in the due tick', () => {
    const { play, building, task } = promised();
    play.state.tick = 1600;
    const events = play.complete(task.id);
    expect(events.map(({ type }) => type)).not.toContain('promiseBroken');
    expect(play.state.promises).toEqual([]);
    expect(building.anger).toBe(40);
  });

  it('counts a task that went some other way', () => {
    const { play, task } = promised();
    play.state.tasks = play.state.tasks.filter(({ id }) => id !== task.id);
    play.state.tick = 1600;
    expect(play.send().map(({ type }) => type)).not.toContain('promiseBroken');
    expect(play.state.promises).toEqual([]);
  });
});

describe('a broken promise', () => {
  it('is not broken before the due tick', () => {
    const { play, building } = promised();
    play.state.tick = 1599;
    play.send();
    expect(play.state.promises).toHaveLength(1);
    expect(building.anger).toBe(40);
  });

  it('adds 40 anger once, with a log entry for the task', () => {
    const { play, building, task } = promised();
    play.state.tick = 1600;
    const events = play.send();
    expect(events).toContainEqual({ type: 'promiseBroken', buildingId: building.id });
    expect(building.anger).toBe(80);
    expect(building.angerLog).toEqual([{ day: 5, taskId: task.id, kind: 'email', issue: null, amount: 40 }]);
    expect(play.state.promises).toEqual([]);
    expect(play.state.tasks).toContain(task);
    for (let i = 0; i < 10; i += 1) expect(play.send().map(({ type }) => type)).not.toContain('promiseBroken');
    expect(building.anger).toBe(80);
  });

  it('removes a promised inspection, freeing whoever was on it', () => {
    const play = game();
    const [building] = addBuildings(play.state, 1, 'S');
    play.state.tick = 1000;
    seat(play, building!, ['gone-1']);
    play.state.meeting!.score = 1;
    play.send(promise);
    const [inspection] = inspections(play);
    inspection!.assignee = 'player';
    play.state.player.job = { taskId: inspection!.id, phase: 'work', elapsedTicks: 0, totalTicks: 100, attempt: 1 };
    play.state.tick = 1600;
    play.send();
    expect(inspections(play)).toEqual([]);
    expect(play.state.player.job).toBeNull();
    expect(building!.angerLog).toEqual([
      { day: 5, taskId: inspection!.id, kind: 'inspection', issue: null, amount: 40 },
    ]);
  });

  it('can call a meeting at once', () => {
    const { play, building } = promised();
    building.anger = 70;
    play.state.tick = 1600;
    const events = play.send();
    expect(building.anger).toBe(100);
    const meeting = play.state.tasks.find(({ kind }) => kind === 'meeting');
    expect(meeting).toMatchObject({ buildingId: building.id, dueTick: 2200 });
    expect(events).toEqual([
      { type: 'promiseBroken', buildingId: building.id },
      { type: 'taskCreated', taskId: meeting!.id, kind: 'meeting', buildingId: building.id },
      { type: 'meetingCalled', buildingId: building.id },
    ]);
    expect(building.angerLog.map(({ amount }) => amount)).toEqual([40]);
  });

  it('does not call a second meeting', () => {
    const { play, building } = promised();
    building.anger = 100;
    fakeTask(play.state, { kind: 'meeting', buildingId: building.id });
    play.state.tick = 1600;
    const events = play.send();
    expect(events.map(({ type }) => type)).not.toContain('meetingCalled');
    expect(play.state.tasks.filter(({ kind }) => kind === 'meeting')).toHaveLength(1);
    expect(building.angerLog).toHaveLength(1);
  });

  it('adds 40 for each broken promise', () => {
    const play = game();
    const [building] = addBuildings(play.state, 1, 'S');
    const bill = fakeTask(play.state, { kind: 'bill', buildingId: building!.id });
    seat(play, building!, [bill.id, 'gone-1']);
    play.send(promise, promise);
    building!.anger = 10;
    play.state.tick = 600;
    play.send();
    expect(building!.anger).toBe(90);
    expect(play.state.promises).toEqual([]);
  });
});

describe('promises in two buildings', () => {
  it('breaks only the one that is due, against its own building', () => {
    const play = game();
    const [other, building] = addBuildings(play.state, 2, 'S');
    const issue = fakeTask(play.state, { kind: 'issue', issue: 'fire', buildingId: building!.id });
    const email = fakeTask(play.state, { kind: 'email', buildingId: other!.id });
    for (const [tick, at, task] of [[1000, building!, issue], [1200, other!, email]] as const) {
      play.state.tick = tick;
      seat(play, at, [task.id]);
      play.state.meeting!.score = 1;
      play.send(promise);
    }
    play.state.tick = 1600;
    const events = play.send();
    expect(events.filter(({ type }) => type === 'promiseBroken'))
      .toEqual([{ type: 'promiseBroken', buildingId: building!.id }]);
    expect(building!.anger).toBe(80);
    expect(building!.angerLog).toEqual([{ day: 5, taskId: issue.id, kind: 'issue', issue: 'fire', amount: 40 }]);
    expect(other!.anger).toBe(40);
    expect(other!.angerLog).toEqual([]);
    expect(play.state.tasks).toContain(issue);
    expect(play.state.promises).toEqual([{ buildingId: other!.id, taskId: email.id, dueTick: 1800 }]);
  });
});
