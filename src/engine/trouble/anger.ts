/** Anger: what late tasks add each day, the meeting it calls at 100 and what missing that costs. */
import { ANGER, ISSUES, SEVERITIES, TASKS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { AngerEntry, Building, GameState, Id, Task } from '../../contracts/types.ts';
import { days, isOverdue } from '../../rules/time.ts';
import { addTask, loseBuilding } from '../helpers.ts';
import { isIssue } from './issues.ts';

/** What the task adds for each day it is late: nothing for proposals, inspections and meetings. */
function angerPerDay(task: Task): number {
  if (isIssue(task)) return SEVERITIES[ISSUES[task.issue].severity].angerPerDayLate;
  const rule = TASKS[task.kind];
  return 'angerPerDayLate' in rule ? rule.angerPerDayLate : 0;
}

/** True from the call to the last answer. Anger stays at its limit all that time. */
function isMeetingCalled(state: GameState, buildingId: Id): boolean {
  return state.meeting?.buildingId === buildingId
    || state.tasks.some((task) => task.kind === 'meeting' && task.buildingId === buildingId);
}

/** Logs the full amount, raises anger up to its limit and calls the meeting when it gets there. */
export function addAnger(ctx: Ctx, building: Building, entry: AngerEntry): void {
  building.angerLog.push(entry);
  building.anger = Math.min(ANGER.max, building.anger + entry.amount);
  if (building.anger < ANGER.meetingAt || isMeetingCalled(ctx.state, building.id)) return;
  addTask(ctx, {
    kind: 'meeting',
    buildingId: building.id,
    baseSeconds: 0,
    dueTick: ctx.state.tick + days(TASKS.meeting.dueDays),
  });
  ctx.emit({ type: 'meetingCalled', buildingId: building.id });
}

/** For the start of a day: late tasks add their anger, a building with none of them cools down. */
export function applyDailyAnger(ctx: Ctx, day: number): void {
  const { state } = ctx;
  const late = new Map<Id, Task[]>();
  for (const task of state.tasks) {
    if (task.buildingId === null || !isOverdue(task, state.tick) || angerPerDay(task) === 0) continue;
    const tasks = late.get(task.buildingId);
    if (tasks) tasks.push(task);
    else late.set(task.buildingId, [task]);
  }
  // Only read for calm buildings, so the meetings called in this loop do not matter.
  const called = new Set(state.tasks.filter((task) => task.kind === 'meeting').map((task) => task.buildingId));
  if (state.meeting) called.add(state.meeting.buildingId);
  for (const building of state.buildings) {
    building.angerLog = building.angerLog.filter((entry) => day - entry.day < ANGER.logDays);
    const tasks = late.get(building.id);
    if (tasks) {
      for (const task of tasks) {
        const { id: taskId, kind, issue } = task;
        addAnger(ctx, building, { day, taskId, kind, issue, amount: angerPerDay(task) });
      }
    } else if (!called.has(building.id)) {
      building.anger = Math.max(ANGER.min, building.anger - ANGER.coolPerCalmDay);
    }
  }
}

/** For a tick: core has already had its chance to finish the meeting in it. */
export function loseMissedMeetings(ctx: Ctx): void {
  for (const task of ctx.state.tasks) {
    if (task.kind === 'meeting' && ctx.state.tick >= task.dueTick) loseBuilding(ctx, task.buildingId!);
  }
}
