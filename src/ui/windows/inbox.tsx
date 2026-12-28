import { useMemo, useState } from 'react';
import type { GameState, Id, Task } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { Button, EmptyState, Tabs } from '../clay/index.ts';
import { buildingName } from '../format.ts';
import { useGame } from '../game.tsx';
import { TaskBoard } from './TaskBoard.tsx';
import { isHanded, urgency } from './taskFacts.ts';
import type { WindowDef } from './types.ts';
import './inbox.css';

/** All that is done at the shop, except proposals: they have their own window. */
const KINDS = { bill: 'ui.inbox.bills', email: 'ui.inbox.emails', majorRepair: 'ui.inbox.repairs' } as const;
type Kind = keyof typeof KINDS;
const kinds = Object.keys(KINDS) as Kind[];
/** Rows shown at first, and added by each click on "show more". */
const PAGE = 30;

const isMail = ({ kind }: Task) => kind in KINDS;

function Content() {
  const state = useGame();
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const { buildings } = state;
  const names = useMemo(
    () => new Map<Id, string>(buildings.map((building) => [building.id, buildingName(building)])),
    [buildings, buildings.length],
  );
  const mail = state.tasks.filter(isMail);
  const chosen = urgency(state)(kind === 'all' ? mail : mail.filter((task) => task.kind === kind));
  // What a worker has goes below, so that the next row is always one to do. The player's own stays put.
  const todo: Task[] = [];
  const handed: Task[] = [];
  for (const task of chosen) (isHanded(state, task) ? handed : todo).push(task);
  // The player's own stays on the page however far down it is sorted: the keyboard may be on its row.
  const page = todo.filter((task, i) => i < shown || task.assignee === state.player.id);
  const left = todo.length - page.length;
  return (
    <Tabs
      label={t('ui.inbox.title')} chosen={kind} onChoose={(next) => { setKind(next); setShown(PAGE); }}
      tabs={[
        { id: 'all', label: t('ui.inbox.all'), count: mail.length },
        ...kinds.map((id) => ({ id, label: t(KINDS[id]), count: mail.filter((task) => task.kind === id).length })),
      ]}
    >
      <TaskBoard
        key={kind} state={state} todo={page} handed={handed} buildingName={(id) => names.get(id) ?? ''}
        empty={<EmptyState icon="inbox" title={t('ui.inbox.empty')}>{t('ui.inbox.emptyDetail')}</EmptyState>}
        more={left > 0 && (
          <div className="more">
            <span>{t('ui.more', { count: left })}</span>
            <Button small onClick={() => setShown(shown + PAGE)}>{t('ui.inbox.more', { count: Math.min(PAGE, left) })}</Button>
          </div>
        )}
      />
    </Tabs>
  );
}

export const inbox: WindowDef = {
  id: 'inbox', title: 'ui.inbox.title', icon: 'inbox', roof: 'blue',
  width: 620, height: 640, start: { x: 0, y: 0 }, Content,
  count: (state: GameState) => state.tasks.reduce((sum, task) => sum + Number(isMail(task)), 0),
};
