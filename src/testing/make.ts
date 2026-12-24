// Typed stand-ins for tests: every field has a sensible default, taken from the balance tables.
// The defaults stand alone; they do not point at anything in a state until you override the ids.
import { ISSUES, MEETING, SEVERITIES, TASKS } from '../config/balance.ts';
import type { IssueType, Size, Task, TaskKind, Worker } from '../contracts/types.ts';
import { days, toTicks } from '../rules/time.ts';

/** Seconds of work and days until due for a new task. `size` matters only where the table says so. */
export function taskTiming(kind: TaskKind, issue: IssueType | null, size: Size): { seconds: number; dueDays: number } {
  switch (kind) {
    case 'issue': {
      const { seconds, severity } = ISSUES[issue ?? 'brokenGlass'];
      return { seconds, dueDays: SEVERITIES[severity].dueDays };
    }
    case 'cleaning':
    case 'proposal':
      return { seconds: TASKS[kind].seconds[size], dueDays: TASKS[kind].dueDays };
    case 'meeting':
      return { seconds: 0, dueDays: TASKS.meeting.dueDays };
    case 'inspection':
      return { seconds: TASKS.inspection.seconds, dueDays: MEETING.promiseDueDays };
    default:
      return { seconds: TASKS[kind].seconds, dueDays: TASKS[kind].dueDays };
  }
}

export function makeTask(overrides: Partial<Task> & Pick<Task, 'kind'>): Task {
  const { kind } = overrides;
  const issue = kind === 'issue' ? overrides.issue ?? 'brokenGlass' : null;
  const createdTick = overrides.createdTick ?? 0;
  const { seconds, dueDays } = taskTiming(kind, issue, 'S');
  return {
    id: 'task-1',
    department: TASKS[kind].department,
    place: TASKS[kind].place,
    buildingId: kind === 'proposal' ? null : 'building-1',
    proposalId: kind === 'proposal' ? 'proposal-1' : null,
    issue,
    utility: null,
    baseSeconds: seconds,
    createdTick,
    dueTick: createdTick + days(dueDays),
    blockedBy: null,
    assignee: null,
    ...overrides,
  };
}

/** A broken glass, unless `issue` says otherwise. */
export function makeIssue(overrides: Partial<Task> = {}): Task {
  return makeTask({ ...overrides, kind: 'issue' });
}

/** An idle, average worker who covers everything. */
export function makeWorker(overrides: Partial<Worker> = {}): Worker {
  return {
    id: 'worker-1',
    nameIndex: 0,
    stars: { office: 1, cleaning: 2, maintenance: 1 },
    trait: null,
    pos: { x: 0, y: 0 },
    movement: null,
    job: null,
    speedLevel: 1,
    accuracyLevel: 1,
    specialty: null,
    departments: ['office', 'cleaning', 'maintenance'],
    absentToday: false,
    weekend: { sat: false, sun: false },
    ...overrides,
  };
}

/** Ticks of walking for this many road tiles at this speed. */
export function travelTicks(distance: number, tilesPerSecond: number): number {
  return toTicks(distance / tilesPerSecond);
}
