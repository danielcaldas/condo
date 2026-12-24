import { type KeyboardEvent, memo, useRef, useState } from 'react';
import type { Department, GameState, Id, Task, Worker } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { isOnDuty, workTicks } from '../../rules/work.ts';
import { Button, Dialog, EmptyState, List, ListRow, Stars } from '../clay/index.ts';
import { buildingName, taskName } from '../format.ts';
import { canAct, useGame, useGameAccess } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { inSeconds, whoIs } from './taskFacts.ts';
import { TwoLines } from './TaskRow.tsx';
import { useTravel } from './useTravel.ts';

type Status = 'free' | 'travelling' | 'working' | 'absent' | 'offDuty';

function statusOf(worker: Worker, tick: number): Status {
  if (worker.absentToday) return 'absent';
  if (!isOnDuty(worker, tick)) return 'offDuty';
  if (!worker.job) return 'free';
  return worker.job.phase === 'travel' ? 'travelling' : 'working';
}

const Row = memo(({ id, nameIndex, status, doing, department, stars, seconds, blocked, onSend }: {
  id: Id; nameIndex: number; status: Status; doing: string; department: Department | null; stars: number;
  seconds: number; blocked: string | undefined; onSend(workerId: Id): void;
}) => {
  const name = nameAt(peopleNames, nameIndex);
  const away = status === 'absent' || status === 'offDuty';
  const busy = status === 'travelling' || status === 'working';
  const says = t(`ui.send.${status}`, { task: doing });
  return (
    <ListRow
      picture={<Portrait nameIndex={nameIndex} size={52} />} title={name}
      detail={(
        <>
          <span className="task-line">{says}</span>
          {department ? <span>{t(`ui.department.${department}`)} <Stars value={stars} /></span> : t('ui.send.anyone')}
          {!away && <span>{t('ui.send.time', { seconds })}</span>}
        </>
      )}
      end={(
        <Button
          small tone="primary" disabled={away || blocked !== undefined} onClick={() => onSend(id)}
          title={away ? says : blocked}
          label={busy ? t('ui.send.pullFrom', { name, task: doing }) : `${t('ui.send.go')}: ${name}`}
        >
          <TwoLines main={t('ui.send.go')} detail={busy && t('ui.send.pull')} />
        </Button>
      )}
    />
  );
});

/** Whoever can go before whoever cannot, the free before the busy, then the quickest to finish. */
function rank(workers: readonly Worker[], tick: number, ticksOf: (worker: Worker) => number): Id[] {
  const last = (worker: Worker) => (isOnDuty(worker, tick) ? Number(worker.job !== null) : 2);
  return workers
    .map((worker) => ({ id: worker.id, last: last(worker), ticks: ticksOf(worker) }))
    .sort((a, b) => a.last - b.last || a.ticks - b.ticks)
    .map(({ id }) => id);
}

function moveWithArrows(event: KeyboardEvent<HTMLElement>): void {
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const now = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: buttons.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
}

function Workers({ state, task, onSend }: { state: GameState; task: Task; onSend(workerId: Id): void }) {
  const travel = useTravel(state);
  const { tick, workers } = state;
  const ticksOf = (worker: Worker) => {
    const there = travel(worker, task);
    return there + workTicks(task, worker, tick + there);
  };
  // Ranked once: the clock runs, and a row must not jump away from the pointer.
  const [order] = useState(() => rank(workers, tick, ticksOf));
  const place = new Map(order.map((id, i) => [id, i]));
  const placeOf = ({ id }: Worker) => place.get(id) ?? order.length;
  const names = new Map(state.tasks.map((each) => [each.id, each]));
  const blocked = task.assignee !== null ? t('ui.send.taken', { who: whoIs(state, task.assignee) })
    : canAct(state) ? undefined : t('ui.cannotActNow');
  return (
    <div className="send-list" onKeyDown={moveWithArrows}>
      <List label={t('ui.workers.title')}>
        {workers.toSorted((a, b) => placeOf(a) - placeOf(b)).map((worker) => (
          <Row
            key={worker.id} id={worker.id} nameIndex={worker.nameIndex} status={statusOf(worker, tick)}
            doing={worker.job ? taskName(names.get(worker.job.taskId)!) : ''} department={task.department}
            stars={task.department ? worker.stars[task.department] : 0} seconds={inSeconds(ticksOf(worker))}
            blocked={blocked} onSend={onSend}
          />
        ))}
      </List>
    </div>
  );
}

/** Asks which worker goes to a task. The game goes on behind it, so the task may be taken or gone meanwhile. */
export function SendSomeone({ taskId, onClose }: { taskId: Id; onClose(): void }) {
  const state = useGame();
  const { send } = useGameAccess();
  const task = state.tasks.find(({ id }) => id === taskId);
  // Kept for when the task is gone.
  const [about] = useState(() => {
    const building = state.buildings.find(({ id }) => id === task?.buildingId);
    return { name: task ? taskName(task) : '', place: building ? buildingName(building) : '' };
  });
  const latest = useRef(onClose);
  latest.current = onClose;
  const [onSend] = useState(() => (workerId: Id) => {
    send({ type: 'assignWorker', workerId, taskId });
    latest.current();
  });

  return (
    <Dialog title={t('ui.send.title', { task: about.name })} className="send-dialog" onClose={onClose}>
      <p>{about.place}</p>
      <p role="status">
        {task?.assignee && t('ui.send.taken', { who: whoIs(state, task.assignee) })}
      </p>
      {!task && <EmptyState icon="tools" title={t('ui.send.gone')}>{t('ui.send.goneDetail')}</EmptyState>}
      {task && !state.workers.length && (
        <EmptyState icon="workers" title={t('ui.send.nobody')}>{t('ui.send.nobodyDetail')}</EmptyState>
      )}
      {task && state.workers.length > 0 && <Workers state={state} task={task} onSend={onSend} />}
      <div className="clay-actions"><Button onClick={onClose}>{t(task ? 'ui.cancel' : 'ui.close')}</Button></div>
    </Dialog>
  );
}
