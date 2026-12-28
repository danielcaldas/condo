import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameState, Id, Task } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { List, useKeptFocus } from '../clay/index.ts';
import { SendSomeone } from './SendSomeone.tsx';
import { goneText, type TaskRowProps, taskRowProps } from './taskFacts.ts';
import { SendContext, TaskRow } from './TaskRow.tsx';
import { useStill } from './useStill.ts';
import { useTravel } from './useTravel.ts';

/** The rows that the keyboard can be in: with buttons, or the player's own, with `data-mine` in their place. */
const PLACES = '[data-task], [data-mine]';
const idOf = ({ dataset }: HTMLElement): string => (dataset.task ?? dataset.mine)!;

/** Of what workers have, only this many: nothing in it needs an answer. */
const HANDED = 10;

/**
 * The tasks of a window: what is to do, then what workers already have. `more` goes between the two
 * and `empty` stands in when nothing is to do. It asks who to send. When the player starts the task
 * with the focus, the focus stays on that row; when the row or what had the focus goes away, it moves
 * to the next task that can be started. Render it on every change.
 */
export function TaskBoard({ state, todo, handed, buildingName, more, empty }: {
  state: GameState; todo: readonly Task[]; handed: readonly Task[];
  /** For a list with more than one building. */
  buildingName?(id: Id): string;
  more?: ReactNode; empty: ReactNode;
}) {
  const travel = useTravel(state);
  const { rows, still } = useStill([
    ...todo.map(({ id }) => ({ id, toDo: true })), ...handed.slice(0, HANDED).map(({ id }) => ({ id, toDo: false })),
  ]);

  /** As last seen: what a task that is gone still shows. */
  const seen = useRef(new Map<Id, TaskRowProps>());
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const latest = new Map<Id, TaskRowProps>();
  const elements = (toDo: boolean) => rows.filter((row) => row.toDo === toDo).map(({ id }) => {
    const task = tasks.get(id);
    const props = task ? taskRowProps(state, task, (to) => travel(state.player, to), buildingName?.(task.buildingId!))
      : seen.current.get(id)!;
    latest.set(id, props);
    return <TaskRow key={id} {...props} gone={task ? null : goneText(state, props)} />;
  });
  useLayoutEffect(() => { seen.current = latest; });

  const box = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState<Id | null>(null);
  /** The ids of the places for the keyboard, as they were before the last change. */
  const order = useRef<string[]>([]);
  const places = () => [...box.current!.querySelectorAll<HTMLElement>(PLACES)];
  const parent = () => box.current?.closest<HTMLElement>('[role=dialog]');

  const kept = useKeptFocus(box, (gone) => {
    const row = gone.closest<HTMLElement>(PLACES);
    if (!row) return parent();
    const id = idOf(row);
    // The player has just started it.
    const mine = places().find((place) => place.dataset.mine === id);
    if (mine) return mine;
    const which = [...row.querySelectorAll('button')].indexOf(gone as HTMLButtonElement);
    const after = new Set(order.current.slice(order.current.indexOf(id) + 1));
    const useful = places().filter((other) => other.querySelector('button:not([aria-disabled=true])'));
    const buttons = (useful.find((other) => after.has(idOf(other))) ?? useful[0])?.querySelectorAll('button');
    return buttons?.[which] ?? buttons?.[0] ?? parent();
  });
  // After useKeptFocus, which still needs the old order.
  useEffect(() => { order.current = places().map(idOf); });

  const asked = useRef(false);
  useEffect(() => {
    // The row that opened the question may be gone by the time it closes.
    if (asked.current && !sending && document.activeElement === document.body) parent()?.focus();
    asked.current = sending !== null;
  }, [sending]);

  const toDo = elements(true);
  const taken = elements(false);
  const handedTitle = t('ui.tasks.handed', { count: handed.length });
  return (
    <SendContext value={setSending}>
      <div ref={box} {...kept}>
        <div {...still}>
          {toDo.length > 0 ? <List label={t('ui.tasks.todo')}>{toDo}</List> : empty}
        </div>
        {more}
        {taken.length > 0 && (
          <>
            <h3>{handedTitle}</h3>
            <List label={handedTitle}>{taken}</List>
            {handed.length > HANDED && <p className="clay-note">{t('ui.more', { count: handed.length - HANDED })}</p>}
          </>
        )}
      </div>
      {sending && <SendSomeone taskId={sending} onClose={() => setSending(null)} />}
    </SendContext>
  );
}
