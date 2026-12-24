import { describe, expect, it } from 'vitest';
import type { AngerEntry, Building, IssueType, Task, TaskKind } from '../../contracts/types.ts';
import { addBuildings, fakeTask, game } from './testkit.ts';

type Play = ReturnType<typeof game>;

/** Passes a day rollover, dropping whatever happened to arrive by chance in the tick before it. */
function rollover(play: Play, day: number) {
  const events = play.startDay(day);
  play.state.tasks = play.state.tasks.filter(
    (task) => !(task.kind === 'issue' && task.id.startsWith('task-') && task.createdTick === day * 300 - 1),
  );
  return events;
}

function setup(anger = 0) {
  const play = game();
  const [building] = addBuildings(play.state, 1, 'L');
  building!.anger = anger;
  return { play, building: building! };
}

/** A task that is overdue from the rollover of day 1. */
function late(play: Play, building: Building, kind: TaskKind, more: Partial<Task> = {}) {
  return fakeTask(play.state, { kind, buildingId: building.id, createdTick: 0, dueTick: 300, ...more });
}

const meetingsOf = (play: Play, id: string) =>
  play.state.tasks.filter((task) => task.kind === 'meeting' && task.buildingId === id);

describe('anger at a day rollover', () => {
  const kinds: [string, TaskKind, IssueType | null, number][] = [
    ['bill', 'bill', null, 4],
    ['email', 'email', null, 3],
    ['cleaning', 'cleaning', null, 3],
    ['major repair', 'majorRepair', null, 5],
    ['minor issue', 'issue', 'brokenGlass', 2],
    ['moderate issue', 'issue', 'leakingPipe', 5],
    ['severe issue', 'issue', 'fire', 25],
  ];

  it.each(kinds)('adds for a late %s, again every day', (_name, kind, issue, amount) => {
    const { play, building } = setup();
    const task = late(play, building, kind, { issue });
    rollover(play, 1);
    expect(building.anger).toBe(amount);
    rollover(play, 2);
    rollover(play, 3);
    rollover(play, 4);
    expect(building.anger).toBe(4 * amount);
    expect(building.angerLog).toEqual(
      [1, 2, 3, 4].map((day) => ({ day, taskId: task.id, kind, issue, amount })),
    );
  });

  it('adds nothing before the due tick', () => {
    const { play, building } = setup(10);
    late(play, building, 'bill', { dueTick: 301 });
    rollover(play, 1);
    expect(building.anger).toBe(7);
    expect(building.angerLog).toEqual([]);
    rollover(play, 2);
    expect(building.anger).toBe(11);
  });

  it('never counts proposals, inspections or meetings', () => {
    const { play, building } = setup(10);
    late(play, building, 'proposal');
    late(play, building, 'inspection');
    rollover(play, 1);
    expect(building.anger).toBe(7);
    expect(building.angerLog).toEqual([]);
  });

  it('stacks every late task, blocked ones included, each in its own building', () => {
    const { play, building } = setup();
    const [other] = addBuildings(play.state, 1, 'S');
    other!.anger = 20;
    const bill = late(play, building, 'bill', { utility: 'water' });
    late(play, building, 'issue', { issue: 'waterFailure', blockedBy: bill.id });
    late(play, building, 'email');
    late(play, building, 'cleaning');
    late(play, building, 'issue', { issue: 'brokenGlass' });
    rollover(play, 1);
    expect(building.anger).toBe(4 + 25 + 3 + 3 + 2);
    expect(building.angerLog.map((entry) => entry.amount)).toEqual([4, 25, 3, 3, 2]);
    expect(other!.anger).toBe(17);
    expect(other!.angerLog).toEqual([]);
  });

  it('cools down to 0 and no further', () => {
    const { play, building } = setup(5);
    rollover(play, 1);
    expect(building.anger).toBe(2);
    rollover(play, 2);
    expect(building.anger).toBe(0);
  });

  it('stops at 100 while the log keeps the full amount', () => {
    const { play, building } = setup(90);
    late(play, building, 'issue', { issue: 'fire' });
    rollover(play, 1);
    expect(building.anger).toBe(100);
    expect(building.angerLog.map((entry) => entry.amount)).toEqual([25]);
  });

  it('keeps 28 days of log', () => {
    const { play, building } = setup();
    const entry = (day: number): AngerEntry => ({ day, taskId: 'old', kind: 'bill', issue: null, amount: 4 });
    building.angerLog = [entry(1), entry(2)];
    rollover(play, 28);
    expect(building.angerLog.map(({ day }) => day)).toEqual([1, 2]);
    rollover(play, 29);
    expect(building.angerLog.map(({ day }) => day)).toEqual([2]);
  });

  it('comes before the supply cuts', () => {
    const { play, building } = setup(96);
    // Three days overdue at the rollover of day 4.
    const bill = late(play, building, 'bill', { utility: 'power' });
    const events = rollover(play, 4);
    expect(building.angerLog.map((entry) => entry.taskId)).toEqual([bill.id]);
    const order = events.map((event) => event.type).filter((type) => type === 'meetingCalled' || type === 'utilityCut');
    expect(order).toEqual(['meetingCalled', 'utilityCut']);
  });
});

describe('calling the meeting', () => {
  it('asks for the player at the building by the end of the next day', () => {
    const { play, building } = setup(96);
    late(play, building, 'bill');
    const events = rollover(play, 1);
    const [meeting] = meetingsOf(play, building.id);
    expect(meeting).toMatchObject({
      kind: 'meeting', place: 'site', department: null, baseSeconds: 0, createdTick: 300, dueTick: 900,
      blockedBy: null, assignee: null,
    });
    const called = events.filter((event) => event.type === 'taskCreated' && event.kind === 'meeting'
      || event.type === 'meetingCalled');
    expect(called).toEqual([
      { type: 'taskCreated', taskId: meeting!.id, kind: 'meeting', buildingId: building.id },
      { type: 'meetingCalled', buildingId: building.id },
    ]);
  });

  it('does not call one below 100', () => {
    const { play, building } = setup(95);
    late(play, building, 'bill');
    rollover(play, 1);
    expect(building.anger).toBe(99);
    expect(meetingsOf(play, building.id)).toEqual([]);
  });

  it('holds at 100 with one meeting, and goes on logging', () => {
    const { play, building } = setup(96);
    const bill = late(play, building, 'bill');
    rollover(play, 1);
    const events = rollover(play, 2);
    expect(events).not.toContainEqual({ type: 'meetingCalled', buildingId: building.id });
    expect(meetingsOf(play, building.id)).toHaveLength(1);
    expect(building.angerLog.map(({ day }) => day)).toEqual([1, 2]);
    play.state.tasks = play.state.tasks.filter((task) => task.id !== bill.id);
    play.state.tick = 800;
    play.send();
    rollover(play, 3);
    expect(building.anger).toBe(100);
  });

  it('calls two buildings on the same day', () => {
    const play = game();
    const [first, second] = addBuildings(play.state, 2, 'S');
    for (const building of [first!, second!]) {
      building.anger = 97;
      late(play, building, 'email');
    }
    const events = rollover(play, 1);
    expect(events.filter((event) => event.type === 'meetingCalled')).toEqual([
      { type: 'meetingCalled', buildingId: first!.id },
      { type: 'meetingCalled', buildingId: second!.id },
    ]);
    expect(meetingsOf(play, first!.id)).toHaveLength(1);
    expect(meetingsOf(play, second!.id)).toHaveLength(1);
  });

  it('loses the building in the tick the meeting is due, not before', () => {
    const { play, building } = setup(96);
    late(play, building, 'bill');
    rollover(play, 1);
    play.state.tick = 899;
    expect(play.send()).not.toContainEqual({ type: 'buildingLost', buildingId: building.id });
    expect(play.state.buildings).toHaveLength(1);
    expect(play.send()).toContainEqual({ type: 'buildingLost', buildingId: building.id });
    expect(play.state.buildings).toEqual([]);
    expect(play.state.tasks).toEqual([]);
    expect(play.state.reputation).toBe(35);
  });
});

