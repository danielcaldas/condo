/** What the windows say about a task, and which task comes first. The rules stay in the engine. */
import { ISSUES, MEETING, REPUTATION, SEVERITIES, TASKS, TIME } from '../../config/balance.ts';
import type { Actor, GameState, Id, Task } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { actorById } from '../../engine/helpers.ts';
import { days, isOverdue } from '../../rules/time.ts';
import { workTicks } from '../../rules/work.ts';
import type { Tone } from '../clay/index.ts';
import { dueText, taskName } from '../format.ts';

/** Whole seconds, never promising less than it takes. */
export const inSeconds = (ticks: number): number => Math.ceil(ticks / TIME.ticksPerSecond);

export const isSevere = ({ kind, issue }: Pick<Task, 'kind' | 'issue'>): boolean =>
  kind === 'issue' && issue !== null && ISSUES[issue].severity === 'severe';

/** What each late day adds. The engine's own rule, in trouble/anger.ts, is not exported. */
function dailyAnger({ kind, issue }: Task): number {
  if (kind === 'issue') return SEVERITIES[ISSUES[issue!].severity].angerPerDayLate;
  const rule = TASKS[kind];
  return 'angerPerDayLate' in rule ? rule.angerPerDayLate : 0;
}

/** What to do first: the task itself, or the last of those it waits for. */
export function firstOf(state: GameState, task: Task): Task {
  let first = task;
  while (first.blockedBy) {
    const blocker = state.tasks.find(({ id }) => id === first.blockedBy);
    if (!blocker) break;
    first = blocker;
  }
  return first;
}

/** True when a worker has it, or has what it waits for: it needs nothing more from the player. */
export function isHanded(state: GameState, task: Task): boolean {
  const { assignee } = firstOf(state, task);
  return assignee !== null && assignee !== state.player.id;
}

/**
 * Sorts by what cannot wait: a meeting, then whatever is severe, promised or behind an outage, then
 * the rest. The earliest deadline comes first, and at the same one a bill that can cut a supply. It
 * goes through all the tasks first, so ask for it once per render.
 */
export function urgency({ tasks, promises }: GameState): (some: readonly Task[]) => Task[] {
  const blockers = new Set(tasks.map(({ blockedBy }) => blockedBy));
  const promised = new Map(promises.map(({ taskId, dueTick }) => [taskId, dueTick]));
  const keyOf = (task: Task) => {
    const cannotWait = isSevere(task) || promised.has(task.id) || blockers.has(task.id);
    const rank = task.kind === 'meeting' ? 0 : cannotWait ? 1 : 2;
    return { task, rank, due: promised.get(task.id) ?? task.dueTick, cuts: Number(task.utility !== null) };
  };
  return (some) => some.map(keyOf)
    .sort((a, b) => a.rank - b.rank || a.due - b.due || b.cuts - a.cuts || a.task.createdTick - b.task.createdTick)
    .map(({ task }) => task);
}

/** The name of whoever has a task. */
export function whoIs(state: GameState, actorId: Id): string {
  const worker = state.workers.find(({ id }) => id === actorId);
  return worker ? nameAt(peopleNames, worker.nameIndex) : t('ui.task.you');
}

const PROGRESS_STEP = 10;
/** In steps: the bar slides between them, and the row rests in the meantime. */
const progressOf = ({ elapsedTicks, totalTicks }: NonNullable<Actor['job']>): number =>
  Math.floor(100 * elapsedTicks / totalTicks / PROGRESS_STEP) * PROGRESS_STEP;

/** In seconds when it is close enough to count them. */
export function countdown(dueTick: number, tick: number, close: boolean): { due: string; tone: Tone } {
  const left = dueTick - tick;
  const counted = close || left <= days(1);
  return {
    due: left > 0 && counted ? t('ui.due.seconds', { seconds: inSeconds(left) }) : dueText({ dueTick }, tick),
    tone: left <= 0 ? 'bad' : counted ? 'warning' : 'neutral',
  };
}

/** A late power or water bill: the supply is off already, or about to be. */
function cutText(state: GameState, { id, kind, utility, dueTick }: Task): string | null {
  if (kind !== 'bill' || !utility || state.tick < dueTick) return null;
  if (state.tasks.some(({ blockedBy }) => blockedBy === id)) return t(`ui.task.cut.${utility}`);
  const left = dueTick + days(TASKS.bill.cutAfterDaysOverdue) - state.tick;
  return left > 0 ? t('ui.task.cutIn', { seconds: inSeconds(left) }) : null;
}

/** Where it is done, how far that is for the player, and how long it takes there. */
export function timesText(task: Task, travel: number, tick: number): string {
  const { kind, place, dueTick } = task;
  if (kind === 'meeting' && tick + travel > dueTick) return t('ui.task.tooFar', { travel: inSeconds(travel) });
  const where = travel
    ? t(`ui.task.${place}`, { travel: inSeconds(travel) }) : t(place === 'shop' ? 'ui.task.atShop' : 'ui.task.atSite');
  if (kind === 'meeting') return `${where}, ${t('ui.task.playerOnly')}`;
  return `${where}, ${t('ui.task.work', { work: inSeconds(workTicks(task, null, tick + travel)) })}`;
}

function commissionOf({ buildings }: GameState, { kind, buildingId }: Task): string | null {
  const building = kind === 'majorRepair' && buildings.find(({ id }) => id === buildingId);
  return building ? t('ui.task.commission', { amount: formatMoney(TASKS.majorRepair.commissionCents[building.size]) }) : null;
}

/** Everything a row shows, as plain values. `travel` is how long the player takes to get to a task. */
export function taskRowProps(state: GameState, task: Task, travel: (task: Task) => number, building = '') {
  const { tick, player } = state;
  const first = firstOf(state, task);
  const actor = first.assignee === null ? undefined : actorById(state, first.assignee);
  const promise = state.promises.find(({ taskId }) => taskId === task.id);
  const severe = isSevere(task);
  const late = isOverdue(task, tick);
  const daily = dailyAnger(task);
  const urgent = severe || task.kind === 'meeting' || promise !== undefined;
  const cut = cutText(state, task);
  const doing = player.job && state.tasks.find(({ id }) => id === player.job!.taskId);
  return {
    kind: task.kind, issue: task.issue, name: taskName(task), building, buildingId: task.buildingId, severe, urgent,
    ...(cut && !promise ? { due: cut, tone: 'bad' as const } : countdown(promise?.dueTick ?? task.dueTick, tick, urgent)),
    // A promise has its own deadline, so the task may be late already.
    late, lateToo: promise && late ? cut ?? t('ui.due.late') : null,
    missed: task.kind === 'meeting' ? t('ui.task.ifMissed', { reputation: REPUTATION.lossPerLostBuilding })
      : promise ? t('ui.task.ifBroken', { anger: MEETING.brokenPromiseAnger }) : null,
    daily: daily > 0 ? t(late ? 'ui.task.daily' : 'ui.task.dailyIfLate', { anger: daily }) : null,
    promised: promise !== undefined, commission: commissionOf(state, task),
    id: task.id, startId: first.id, startName: taskName(first), waiting: first !== task,
    times: timesText(first, travel(first), tick),
    playerOnly: first.kind === 'meeting',
    who: first.assignee && whoIs(state, first.assignee),
    mine: first.assignee === player.id,
    phase: actor?.job?.phase ?? null, progress: actor?.job ? progressOf(actor.job) : 0,
    // What a click makes the player drop.
    dropping: doing ? taskName(doing) : null, droppingPhase: player.job?.phase ?? null,
  };
}

/** Why a task is gone. Its last row tells: the state no longer knows it. */
export function goneText({ buildings }: GameState, { id, kind, buildingId }: { id: Id; kind: Task['kind']; buildingId: Id | null }): string {
  const building = buildings.find((other) => other.id === buildingId);
  if (!building) return t('ui.buildings.gone');
  // Only a broken promise logs anger for an inspection, and it takes the inspection with it.
  const broken = kind === 'inspection' && building.angerLog.some(({ taskId }) => taskId === id);
  return t(broken ? 'ui.task.broken' : 'ui.task.gone');
}

export type TaskRowProps = ReturnType<typeof taskRowProps>;
