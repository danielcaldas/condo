import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { totalOf } from '../../rules/money.ts';
import { Badge, EmptyState, List, ListRow } from '../clay/index.ts';
import { useGame } from '../game.tsx';
import type { WindowDef } from './types.ts';
import './proposals.css';

function Content() {
  const { proposals: all } = useGame();
  if (!all.length) {
    return <EmptyState icon="proposals" title={t('ui.proposals.empty')}>{t('ui.proposals.emptyDetail')}</EmptyState>;
  }
  return (
    <List label={t('ui.proposals.title')}>
      {all.map((proposal) => (
        <ListRow
          key={proposal.id} icon="proposals" title={nameAt(peopleNames, proposal.clientNameIndex)}
          detail={`${t(`ui.size.${proposal.size}`)}, ${t('ui.perWeek', { amount: formatMoney(totalOf(proposal.lines)) })}`}
          end={<Badge tone={proposal.status === 'open' ? 'warning' : 'neutral'}>{t(`ui.proposals.${proposal.status}`)}</Badge>}
        />
      ))}
    </List>
  );
}

export const proposals: WindowDef = {
  id: 'proposals', title: 'ui.proposals.title', icon: 'proposals', roof: 'plum',
  width: 480, height: 560, start: { x: 0.4, y: 0 }, Content,
  count: (state) => state.proposals.reduce((sum, { status }) => sum + Number(status === 'open'), 0),
};
