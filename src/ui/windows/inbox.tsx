import { useMemo, useState } from 'react';
import type { GameState, Id, Task } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { Button, EmptyState, List, Tabs } from '../clay/index.ts';
import { buildingName } from '../format.ts';
import { useGame } from '../game.tsx';
import { TaskBoard } from './TaskBoard.tsx';
import { TaskRow, taskRowProps } from './TaskRow.tsx';
import type { WindowDef } from './types.ts';
import { useTravel } from './useTravel.ts';
import './inbox.css';

type Kind = 'bill' | 'email';
/** Rows shown at first, and added by each click on "show more". */
const PAGE = 30;
const HANDED = 10;

const countOf = (state: GameState, kind: Kind) =>
  state.tasks.reduce((sum, task) => sum + Number(task.kind === kind), 0);

const isMail = ({ kind }: Task) => kind === 'bill' || kind === 'email';

function Content() {
  const state = useGame();
  const travel = useTravel(state);
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const { tasks, buildings, player } = state;
  // Deadlines never change, so the order holds until a task comes or goes.
  const mail = useMemo(
    () => tasks.filter(isMail).sort((a, b) => a.dueTick - b.dueTick || a.createdTick - b.createdTick),
    [tasks, tasks.length],
  );
  const names = useMemo(
    () => new Map<Id, string>(buildings.map((building) => [building.id, buildingName(building)])),
    [buildings, buildings.length],
  );
  const chosen = kind === 'all' ? mail : mail.filter((task) => task.kind === kind);
  // What a worker has goes below, so that the next row is always one to do. The player's own stays put.
  const todo = chosen.filter(({ assignee }) => assignee === null || assignee === player.id);
  const handed = chosen.filter(({ assignee }) => assignee !== null && assignee !== player.id);
  const bills = countOf(state, 'bill');
  const row = (task: Task) => (
    <TaskRow key={task.id} {...taskRowProps(state, task, (to) => travel(player, to), names.get(task.buildingId!))} />
  );
  return (
    <Tabs
      label={t('ui.inbox.title')} chosen={kind} onChoose={(next) => { setKind(next); setShown(PAGE); }}
      tabs={[
        { id: 'all', label: t('ui.inbox.all'), count: mail.length },
        { id: 'bill', label: t('ui.inbox.bills'), count: bills },
        { id: 'email', label: t('ui.inbox.emails'), count: mail.length - bills },
      ]}
    >
      <TaskBoard>
        {!todo.length && <EmptyState icon="inbox" title={t('ui.inbox.empty')}>{t('ui.inbox.emptyDetail')}</EmptyState>}
        {todo.length > 0 && <List label={t('ui.inbox.waiting')}>{todo.slice(0, shown).map(row)}</List>}
        {todo.length > shown && (
          <div className="more">
            <span>{t('ui.more', { count: todo.length - shown })}</span>
            <Button small onClick={() => setShown(shown + PAGE)}>
              {t('ui.inbox.more', { count: Math.min(PAGE, todo.length - shown) })}
            </Button>
          </div>
        )}
        {handed.length > 0 && (
          <>
            <h3>{t('ui.inbox.handed', { count: handed.length })}</h3>
            <List label={t('ui.inbox.handed', { count: handed.length })}>{handed.slice(0, HANDED).map(row)}</List>
          </>
        )}
      </TaskBoard>
    </Tabs>
  );
}

export const inbox: WindowDef = {
  id: 'inbox', title: 'ui.inbox.title', icon: 'inbox', roof: 'blue',
  width: 560, height: 640, start: { x: 0.1, y: 0 }, Content,
  count: (state) => countOf(state, 'bill') + countOf(state, 'email'),
};
