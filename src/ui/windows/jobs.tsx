import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { weeklyWageCents } from '../../rules/money.ts';
import { EmptyState, List, ListRow } from '../clay/index.ts';
import { CommandButton, useGame } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { Skills } from './Skills.tsx';
import type { WindowDef } from './types.ts';
import './jobs.css';

function Content() {
  const { candidates, cashCents } = useGame();
  if (!candidates.length) {
    return <EmptyState icon="jobs" title={t('ui.jobs.empty')}>{t('ui.jobs.emptyDetail')}</EmptyState>;
  }
  return (
    <List label={t('ui.jobs.title')}>
      {candidates.map((candidate) => {
        const name = nameAt(peopleNames, candidate.nameIndex);
        const wage = weeklyWageCents(candidate);
        return (
          <ListRow
            key={candidate.id} picture={<Portrait nameIndex={candidate.nameIndex} size={60} />} title={name}
            detail={<>{t('ui.perWeek', { amount: formatMoney(wage) })}<Skills {...candidate.stars} /></>}
            end={(
              <CommandButton
                small tone="primary" disabled={cashCents < wage} label={`${t('ui.jobs.hire')} ${name}`}
                command={{ type: 'hire', candidateId: candidate.id }}
              >
                {t('ui.jobs.hire')}
              </CommandButton>
            )}
          />
        );
      })}
    </List>
  );
}

export const jobs: WindowDef = {
  id: 'jobs', title: 'ui.jobs.title', icon: 'jobs', roof: 'teal',
  width: 500, height: 620, start: { x: 0.6, y: 0.05 }, Content,
};
