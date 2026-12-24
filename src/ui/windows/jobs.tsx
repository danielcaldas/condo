import { memo, useEffect, useRef, useState } from 'react';
import { HIRING, TIME } from '../../config/balance.ts';
import type { Candidate, Department, Id, Trait } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { weeklyWageCents } from '../../rules/money.ts';
import { dayOf, weekdayOf } from '../../rules/time.ts';
import { Button, EmptyState, List, ListRow, Money } from '../clay/index.ts';
import { useGame, useGameAccess } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { PriceButton } from './PriceButton.tsx';
import { Skills, SkillsHead, TraitLine } from './Skills.tsx';
import type { WindowDef } from './types.ts';
import './jobs.css';

const Row = memo(({ id, workerId, nameIndex, trait, wage, office, cleaning, maintenance }: {
  id: Id; workerId: Id | undefined; nameIndex: number; trait: Trait | null; wage: number;
} & Record<Department, number>) => {
  const { send, selectWorker, openWindow } = useGameAccess();
  const action = useRef<HTMLDivElement>(null);
  const name = nameAt(peopleNames, nameIndex);
  const cost = wage * HIRING.hiringCostWeeks;

  // The button that hired is gone, and the focus with it: it goes on to the one that took its place.
  useEffect(() => {
    if (workerId && document.activeElement === document.body) action.current?.querySelector('button')?.focus();
  }, [workerId]);

  function openDetails() {
    selectWorker(workerId!);
    openWindow('workers');
  }

  return (
    <ListRow
      picture={<Portrait nameIndex={nameIndex} size={48} />} title={name}
      detail={trait && <TraitLine trait={trait} />}
      end={(
        <>
          <Skills office={office} cleaning={cleaning} maintenance={maintenance} />
          <span className="wage"><Money cents={wage} /><small>{t('ui.jobs.perWeek')}</small></span>
          <div className="hire" ref={action}>
            {workerId ? (
              <Button small label={`${t('ui.jobs.details')}: ${name}. ${t('ui.jobs.hired')}`} onClick={openDetails}>
                <span className="price-button">{t('ui.jobs.details')}<small>{t('ui.jobs.hired')}</small></span>
              </Button>
            ) : (
              <PriceButton
                text={t('ui.jobs.hire')} about={name} cents={cost} price={t('ui.jobs.now', { amount: formatMoney(cost) })}
                onClick={() => send({ type: 'hire', candidateId: id })}
              />
            )}
          </div>
        </>
      )}
    />
  );
});

/** The next Monday is never today: today's people are already here. */
function daysToRefresh(tick: number): number {
  const left = HIRING.refreshWeekday - weekdayOf(dayOf(tick));
  return left > 0 ? left : left + TIME.daysPerWeek;
}

function Content() {
  const { candidates, workers, tick } = useGame();
  // Whoever is hired keeps their row until new people come, so that no other row moves under the pointer.
  const [shown, setShown] = useState<readonly Candidate[]>(candidates);
  if (candidates.some((candidate) => !shown.includes(candidate))) setShown(candidates);

  const hiredId = (person: Candidate) => workers.findLast(({ nameIndex }) => nameIndex === person.nameIndex)?.id;
  const rows = shown
    .map((candidate) => ({ candidate, open: candidates.includes(candidate) }))
    .map(({ candidate, open }) => ({ candidate, open, workerId: open ? undefined : hiredId(candidate) }))
    .filter(({ open, workerId }) => open || workerId);
  const days = daysToRefresh(tick);
  const refresh = days === 1 ? t('ui.jobs.tomorrow') : t('ui.jobs.days', { days });
  if (!rows.length) return <EmptyState icon="jobs" title={t('ui.jobs.empty')}>{refresh}</EmptyState>;
  return (
    <>
      <p className="jobs-note">{refresh} {t('ui.jobs.cost')}</p>
      <SkillsHead />
      <List label={t('ui.jobs.title')}>
        {rows.map(({ candidate: { id, nameIndex, trait, stars }, workerId }) => (
          <Row
            key={id} id={id} workerId={workerId} nameIndex={nameIndex} trait={trait}
            wage={weeklyWageCents({ stars })} {...stars}
          />
        ))}
      </List>
    </>
  );
}

export const jobs: WindowDef = {
  id: 'jobs', title: 'ui.jobs.title', icon: 'jobs', roof: 'teal',
  width: 800, height: 620, start: { x: 0.6, y: 0.05 }, Content,
};
