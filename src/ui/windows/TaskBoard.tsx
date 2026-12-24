import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameState, Id, Task } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { List, useKeptFocus } from '../clay/index.ts';
import { SendSomeone } from './SendSomeone.tsx';
import { goneText, type TaskRowProps, taskRowProps } from './taskFacts.ts';
import { SendContext, TaskRow } from './TaskRow.tsx';
import { useStill } from './useStill.ts';
import { useTravel } from './useTravel.ts';

/** Of what workers have, only this many: nothing in it needs an answer. */
const HANDED = 10;

/**
 * The tasks of a window: what is to do, then what workers already have. `more` goes between the two
 * and `empty` stands in when nothing is to do. It asks who to send, and when the row with the focus
 * goes away it moves the focus to the next task that can be started. Render it on every change.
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
  /** The ids of the rows with buttons, as they were before the last change. */
  const order = useRef<string[]>([]);
  const withButtons = () => [...box.current!.querySelectorAll<HTMLElement>('[data-task]')];
  const parent = () => box.current?.closest<HTMLElement>('[role=dialog]');

  const kept = useKeptFocus(box, (gone) => {
    const row = gone.closest<HTMLElement>('[data-task]');
    if (!row) return parent();
    const which = [...row.querySelectorAll('button')].indexOf(gone as HTMLButtonElement);
    const after = new Set(order.current.slice(order.current.indexOf(row.dataset.task!) + 1));
    const useful = withButtons().filter((other) => other.querySelector('button')!.getAttribute('aria-disabled') !== 'true');
    const buttons = (useful.find((other) => after.has(other.dataset.task!)) ?? useful[0])?.querySelectorAll('button');
    return buttons?.[which] ?? buttons?.[0] ?? parent();
  });
  // After useKeptFocus, which still needs the old order.
  useEffect(() => { order.current = withButtons().map((row) => row.dataset.task!); });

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
