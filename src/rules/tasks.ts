/** What a task is, what it costs to leave it, and which of them hurt a building most. */
import { ISSUES, MEETING, SEVERITIES, TASKS } from '../config/balance.ts';
import type { AngerEntry, GameState, Id, IssueType, Task } from '../contracts/types.ts';

type About = Pick<Task, 'kind' | 'issue'>;

/** An inspection may name an issue too, without being one. */
export function isIssue<T extends About>(task: T): task is T & { issue: IssueType } {
  return task.kind === 'issue' && task.issue !== null;
}

export const isSevere = (task: About): boolean => isIssue(task) && ISSUES[task.issue].severity === 'severe';

/** The anger each late day adds: none for proposals, inspections and meetings. */
export function dailyAnger(task: About): number {
  if (isIssue(task)) return SEVERITIES[ISSUES[task.issue].severity].angerPerDayLate;
  const rule = TASKS[task.kind];
  return 'angerPerDayLate' in rule ? rule.angerPerDayLate : 0;
}

/** What has to be done first for a task that waits for another: the last it waits for, or the task itself. */
export function rootOf({ tasks }: Pick<GameState, 'tasks'>, task: Task): Task {
  let root = task;
  while (root.blockedBy) {
    const blocker = tasks.find(({ id }) => id === root.blockedBy);
    if (!blocker) break;
    root = blocker;
  }
  return root;
}

/** The number at the end of an id. Later ones are higher. */
export const numberOf = (id: Id): number => Number(id.slice(id.lastIndexOf('-') + 1));

/**
 * The tasks behind most of a building's anger, which are what a meeting is about: one entry each with
 * all it added, worst first, and the older of two equals.
 */
export function worstCauses(log: readonly AngerEntry[]): AngerEntry[] {
  const totals = new Map<Id, AngerEntry>();
  for (const entry of log) {
    const sum = totals.get(entry.taskId)?.amount ?? 0;
    totals.set(entry.taskId, { ...entry, amount: sum + entry.amount });
  }
  return [...totals.values()]
    .sort((a, b) => b.amount - a.amount || numberOf(a.taskId) - numberOf(b.taskId))
    .slice(0, MEETING.maxComplaints);
}
