import { describe, expect, it } from 'vitest';
import type { AngerEntry, IssueType, Task, TaskKind } from '../contracts/types.ts';
import { makeIssue, makeTask } from '../testing/make.ts';
import { dailyAnger, isIssue, isSevere, numberOf, rootOf, worstCauses } from './tasks.ts';

describe('isIssue and isSevere', () => {
  it.each<[TaskKind, IssueType | null, boolean, boolean]>([
    ['issue', 'fire', true, true],
    ['issue', 'powerFailure', true, true],
    ['issue', 'leakingPipe', true, false],
    ['issue', 'deadLight', true, false],
    // An inspection of a building that had a fire is no fire.
    ['inspection', 'fire', false, false],
    ['bill', null, false, false],
    ['meeting', null, false, false],
  ])('%s about %s', (kind, issue, any, severe) => {
    expect([isIssue({ kind, issue }), isSevere({ kind, issue })]).toEqual([any, severe]);
  });
});

describe('dailyAnger', () => {
  it.each<[TaskKind, IssueType | null, number]>([
    ['bill', null, 4], ['email', null, 3], ['cleaning', null, 3], ['majorRepair', null, 5],
    ['issue', 'stuckDoor', 2], ['issue', 'alarmFault', 5], ['issue', 'elevatorCrash', 25],
    ['proposal', null, 0], ['inspection', null, 0], ['inspection', 'fire', 0], ['meeting', null, 0],
  ])('a late %s about %s adds %i', (kind, issue, anger) => {
    expect(dailyAnger({ kind, issue })).toBe(anger);
  });
});

describe('rootOf', () => {
  const bill = makeTask({ kind: 'bill', id: 'task-1' });
  const power = makeIssue({ id: 'task-2', issue: 'powerFailure', blockedBy: 'task-1' });
  const water = makeIssue({ id: 'task-3', issue: 'waterFailure', blockedBy: 'task-2' });
  const root = (tasks: Task[], task: Task) => rootOf({ tasks }, task).id;

  it('is the task itself when it waits for nothing', () => {
    expect(root([water, power, bill], bill)).toBe('task-1');
  });

  it('follows the tasks it waits for to the last one', () => {
    expect(root([water, power, bill], water)).toBe('task-1');
  });

  it('stops where a task is already gone', () => {
    expect(root([water, power], water)).toBe('task-2');
  });
});

describe('numberOf', () => {
  it('is the number at the end of an id', () => {
    expect(['task-7', 'building-120', 'd3-shop-2'].map(numberOf)).toEqual([7, 120, 2]);
  });
});

describe('worstCauses', () => {
  const entry = (taskId: string, amount: number, day = 0): AngerEntry => ({ day, taskId, kind: 'email', issue: null, amount });
  const short = (log: AngerEntry[]) => worstCauses(log).map(({ taskId, amount }) => [taskId, amount]);

  it('adds up what each task did and names the three worst, worst first', () => {
    const log = [entry('task-1', 5), entry('task-2', 3), entry('task-3', 4), entry('task-4', 1), entry('task-2', 3, 1)];
    expect(short(log)).toEqual([['task-2', 6], ['task-1', 5], ['task-3', 4]]);
  });

  it('puts the older of two equals first, by number and not by text', () => {
    expect(short([entry('task-10', 3), entry('task-9', 3), entry('task-100', 3)]))
      .toEqual([['task-9', 3], ['task-10', 3], ['task-100', 3]]);
  });

  it('has nothing to say about an empty log, and leaves the log as it was', () => {
    expect(worstCauses([])).toEqual([]);
    const log = [entry('task-1', 5), entry('task-1', 5, 1)];
    worstCauses(log);
    expect(log.map(({ amount }) => amount)).toEqual([5, 5]);
  });
});
