import { useState } from 'react';
import type { GameState, Id } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { EmptyState, List, Tabs } from '../clay/index.ts';
import { buildingName } from '../format.ts';
import { useGame } from '../game.tsx';
import { TaskRow, taskRowProps } from './TaskRow.tsx';
import type { WindowDef } from './types.ts';
import './inbox.css';

type Kind = 'bill' | 'email';
const SHOWN = 40;

const countOf = (state: GameState, kind: Kind) =>
  state.tasks.reduce((sum, task) => sum + Number(task.kind === kind), 0);

function Content() {
  const state = useGame();
  const [kind, setKind] = useState<Kind>('bill');
  const names = new Map<Id, string>(state.buildings.map((building) => [building.id, buildingName(building)]));
  const mail = state.tasks.filter((task) => task.kind === kind).sort((a, b) => a.dueTick - b.dueTick);
  return (
    <Tabs
      label={t('ui.inbox.title')} chosen={kind} onChoose={setKind}
      tabs={[
        { id: 'bill', label: t('ui.inbox.bills'), count: countOf(state, 'bill') },
        { id: 'email', label: t('ui.inbox.emails'), count: countOf(state, 'email') },
      ]}
    >
      {mail.length === 0 && <EmptyState icon="inbox" title={t('ui.inbox.empty')}>{t('ui.inbox.emptyDetail')}</EmptyState>}
      <List>
        {mail.slice(0, SHOWN).map((task) => (
          <TaskRow key={task.id} {...taskRowProps(task, state.tick, names.get(task.buildingId!))} />
        ))}
      </List>
      {mail.length > SHOWN && <p className="clay-note">{t('ui.more', { count: mail.length - SHOWN })}</p>}
    </Tabs>
  );
}

export const inbox: WindowDef = {
  id: 'inbox', title: 'ui.inbox.title', icon: 'inbox', roof: 'blue',
  width: 460, height: 620, start: { x: 0.95, y: 0 }, Content,
  count: (state) => countOf(state, 'bill') + countOf(state, 'email'),
};
