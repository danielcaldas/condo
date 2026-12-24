import { createContext, memo, use } from 'react';
import { ISSUES, MEETING, REPUTATION, SEVERITIES, TASKS, TIME } from '../../config/balance.ts';
import type { Actor, GameState, Id, Task } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { actorById } from '../../engine/helpers.ts';
import { days, isOverdue } from '../../rules/time.ts';
import { workTicks } from '../../rules/work.ts';
import { Badge, Button, type IconName, ListRow, ProgressBar, type Tone } from '../clay/index.ts';
import { dueText, taskName } from '../format.ts';
import { CommandButton } from '../game.tsx';
import './TaskRow.css';

const ICONS: Record<Task['kind'], IconName> = {
  bill: 'coin', email: 'inbox', cleaning: 'broom', issue: 'tools', proposal: 'proposals',
  majorRepair: 'tools', inspection: 'buildings', meeting: 'workers',
};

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
function firstOf(state: GameState, task: Task): Task {
  let first = task;
  while (first.blockedBy) {
    const blocker = state.tasks.find(({ id }) => id === first.blockedBy);
    if (!blocker) break;
    first = blocker;
  }
  return first;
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

function costText(task: Task, promised: boolean, late: boolean): string {
  if (task.kind === 'meeting') return t('ui.task.ifMissed', { reputation: REPUTATION.lossPerLostBuilding });
  const daily = dailyAnger(task);
  return [
    promised && t('ui.task.ifBroken', { anger: MEETING.brokenPromiseAnger }),
    daily > 0 && t(late ? 'ui.task.daily' : 'ui.task.dailyIfLate', { anger: daily }),
  ].filter(Boolean).join('. ');
}

/** Where it is done, how far that is for the player, and how long it takes there. */
function timesText(task: Task, travel: number, tick: number): string {
  const { kind, place } = task;
  const where = travel
    ? t(`ui.task.${place}`, { travel: inSeconds(travel) }) : t(place === 'shop' ? 'ui.task.atShop' : 'ui.task.atSite');
  if (kind === 'meeting') return where;
  return `${where}, ${t('ui.task.work', { work: inSeconds(workTicks(task, null, tick + travel)) })}`;
}

/** Everything a row shows, as plain values. `travel` is how long the player takes to get to a task. */
export function taskRowProps(state: GameState, task: Task, travel: (task: Task) => number, building = '') {
  const { tick, player } = state;
  const first = firstOf(state, task);
  const actor = first.assignee === null ? undefined : actorById(state, first.assignee);
  const promise = state.promises.find(({ taskId }) => taskId === task.id);
  const severe = isSevere(task);
  const urgent = severe || task.kind === 'meeting' || promise !== undefined;
  const dueTick = promise?.dueTick ?? task.dueTick;
  const left = dueTick - tick;
  const lastDay = left <= days(1);
  const due = left > 0 && (urgent || lastDay)
    ? t('ui.due.seconds', { seconds: inSeconds(left) }) : dueText({ dueTick }, tick);
  const tone: Tone = left <= 0 ? 'bad' : lastDay || urgent ? 'warning' : 'neutral';
  const doing = player.job && state.tasks.find(({ id }) => id === player.job!.taskId);
  return {
    kind: task.kind, name: taskName(task), building, severe, urgent, promised: promise !== undefined,
    // A promise has its own deadline, so the task may be late already.
    due, tone, late: promise !== undefined && isOverdue(task, tick) && left > 0,
    cost: costText(task, promise !== undefined, isOverdue(task, tick)),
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

/** Asks who to send to a task. Filled in by TaskBoard. */
export const SendContext = createContext<(taskId: Id) => void>(() => {});

/** The second line is there from the start: a row that grew would push the others from under the pointer. */
export function TwoLines({ main, detail }: { main: string; detail?: string | false | undefined }) {
  return <span className="task-button"><span>{main}</span><small>{detail}</small></span>;
}

/** Plain props only, so that a row renders again only when what it shows has changed. */
export const TaskRow = memo((row: ReturnType<typeof taskRowProps>) => {
  const openSend = use(SendContext);
  const { building, startName, who, phase, dropping, droppingPhase } = row;
  const taken = who !== null;
  const doing = taken ? t(phase === 'travel' ? 'ui.task.travelling' : 'ui.task.working', { who }) : undefined;
  const target = building ? `${startName}, ${building}` : startName;
  const switching = !taken && dropping !== null;
  const start = switching
    ? t(droppingPhase === 'travel' ? 'ui.start.turnFrom' : 'ui.start.loseFrom', { task: dropping }) : t('ui.start');
  const main = taken ? t(row.mine ? 'ui.start.mine' : 'ui.start.taken') : t(row.waiting ? 'ui.start.first' : 'ui.start');
  return (
    <ListRow
      icon={ICONS[row.kind]} title={row.name}
      detail={(
        <>
          <span className={row.urgent ? 'task-badges urgent' : 'task-badges'}>
            {row.severe && <Badge tone="bad">{t('ui.task.severe')}</Badge>}
            {row.promised && <Badge tone="warning">{t('ui.task.promised')}</Badge>}
            {row.late && <Badge tone="bad">{t('ui.due.late')}</Badge>}
            <Badge tone={row.tone}>{row.due}</Badge>
            {building && <span>{building}</span>}
          </span>
          {row.waiting && <strong className="task-line">{t('ui.task.waiting', { task: startName })}</strong>}
          {taken ? (
            <span className="task-doing">
              {doing}<ProgressBar label={t('ui.task.progress', { task: startName })} value={row.progress} />
            </span>
          ) : <span>{row.times}</span>}
          {row.cost && <span className={row.tone === 'bad' ? 'task-late' : undefined}>{row.cost}</span>}
        </>
      )}
      end={(
        <div className="task-actions" data-task={row.id}>
          <CommandButton
            small tone="primary" disabled={taken} title={doing} label={`${taken ? main : start}: ${target}`}
            command={{ type: 'startTask', taskId: row.startId }}
          >
            <TwoLines main={main} detail={switching && t(droppingPhase === 'travel' ? 'ui.start.turn' : 'ui.start.lose')} />
          </CommandButton>
          {!row.playerOnly && (
            <Button small disabled={taken} title={doing} label={`${t('ui.send')}: ${target}`} onClick={() => openSend(row.startId)}>
              {t('ui.send')}
            </Button>
          )}
        </div>
      )}
    />
  );
});
