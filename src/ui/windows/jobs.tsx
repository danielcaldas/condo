import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { HIRING, TIME, TRAITS, WEEKENDS } from '../../config/balance.ts';
import type { Candidate, Department, GameState, Id, Trait } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { DEPARTMENTS } from '../../engine/business/departments.ts';
import { weekendDayCents, weeklyWageCents } from '../../rules/money.ts';
import { dayOf, isWeekend, weekdayOf } from '../../rules/time.ts';
import { Badge, Button, EmptyState, List, Money, Stars } from '../clay/index.ts';
import { useGame, useGameAccess } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { weekAhead } from './finances.week.ts';
import { PriceButton } from './PriceButton.tsx';
import { StarsHelp, TraitLine } from './Skills.tsx';
import type { WindowDef } from './types.ts';
import { useOneClick } from './useOneClick.ts';
import './jobs.css';

/** What someone talks about: first their trait, then how little they know, then what they do best. */
function subjectOf({ nameIndex, trait, stars }: Candidate) {
  if (trait) return trait;
  if (DEPARTMENTS.reduce((sum, one) => sum + stars[one], 0) === 1) return 'beginner';
  const most = Math.max(...DEPARTMENTS.map((one) => stars[one]));
  const best = DEPARTMENTS.filter((one) => stars[one] === most);
  return best[nameIndex % best.length]!;
}

const LINES = 4;
type Line = 0 | 1 | 2 | 3;

/** What each of them says, by the person, so that it stays the same; nobody repeats a line while there are others. */
function introductions(people: readonly Candidate[]): string[] {
  const said: string[] = [];
  for (const person of people) {
    const lines = Array.from({ length: LINES }, (_, i) => t(`ui.jobs.says.${subjectOf(person)}.${(person.nameIndex + i) % LINES as Line}`));
    said.push(lines.find((line) => !said.includes(line)) ?? lines[0]!);
  }
  return said;
}

const Card = memo(({ id, workerId, nameIndex, trait, says, gone, wage, office, cleaning, maintenance }: {
  id: Id; workerId: Id | undefined; nameIndex: number; says: string; gone: boolean; trait: Trait | null; wage: number;
} & Record<Department, number>) => {
  const { send, selectWorker, openWindow } = useGameAccess();
  const once = useOneClick();
  const card = useRef<HTMLLIElement>(null);
  const name = nameAt(peopleNames, nameIndex);
  const cost = wage * HIRING.hiringCostWeeks;
  const stars = { office, cleaning, maintenance };
  const hired = workerId !== undefined;
  // Those who never take a day off come with both weekend days switched on.
  const weekendDays = trait && TRAITS[trait].noWeekendPenalty ? Object.keys(WEEKENDS.weekdays).length : 0;
  const weekends = weekendDays * weekendDayCents({ stars, trait });

  // The button that hired is gone, and the focus with it: it goes on to the one that took its place.
  useEffect(() => {
    if (hired && document.activeElement === document.body) card.current?.querySelector('button')?.focus();
  }, [hired]);

  const openDetails = () => once(() => {
    selectWorker(workerId!);
    openWindow('workers');
  });

  return (
    <li className={hired ? 'candidate hired' : 'candidate'} ref={card}>
      <div className="face"><Portrait nameIndex={nameIndex} size={74} mood={hired ? 'pleased' : 'calm'} /></div>
      <div className="about">
        <strong>{name}</strong>
        {DEPARTMENTS.map((department) => (
          <span key={department} className="stars-line">{t(`ui.department.${department}`)}<Stars value={stars[department]} /></span>
        ))}
      </div>
      <div className="words">
        <q>{hired ? t(`ui.jobs.says.hired.${nameIndex % LINES as Line}`) : says}</q>
        {trait && <TraitLine trait={trait} nameIndex={nameIndex} />}
      </div>
      <div className="deal">
        <span className="wage"><Money cents={wage} /><small>{t('ui.jobs.perWeek')}</small>
          {weekends > 0 && <small>{t('ui.jobs.weekendPay', { amount: formatMoney(weekends) })}</small>}
        </span>
        {gone && <span className="left">{t('ui.jobs.left')}</span>}
        {hired && (
          <Button small label={`${t('ui.jobs.details')}: ${name}. ${t('ui.jobs.hired')}`} onClick={openDetails}>
            {t('ui.jobs.details')}
          </Button>
        )}
        {!hired && !gone && (
          <PriceButton
            text={t('ui.jobs.hire')} about={name} cents={cost} price={t('ui.jobs.now', { amount: formatMoney(cost) })}
            onClick={() => once(() => send({ type: 'hire', candidateId: id }))}
          />
        )}
      </div>
      {hired && <Badge tone="good">{t('ui.jobs.hired')}</Badge>}
    </li>
  );
});

/** The next Monday is never today: today's people are already here. */
function daysToRefresh(tick: number): number {
  const left = HIRING.refreshWeekday - weekdayOf(dayOf(tick));
  return left > 0 ? left : left + TIME.daysPerWeek;
}

/** The tasks nobody has yet, by department: what the next one hired should know how to do. */
function waitingWork({ tasks }: GameState) {
  const waiting = { office: 0, cleaning: 0, maintenance: 0 };
  for (const { department, assignee, blockedBy } of tasks) if (department && !assignee && !blockedBy) waiting[department] += 1;
  return waiting;
}

function Content() {
  const state = useGame();
  const { candidates, workers, tick } = state;
  // Whoever is hired keeps their card until new people come, even if they leave again, so that no other card moves under the pointer.
  const [shown, setShown] = useState<readonly Candidate[]>(candidates);
  if (candidates.some((candidate) => !shown.includes(candidate))) setShown(candidates);

  const hiredId = (person: Candidate) => workers.findLast(({ nameIndex }) => nameIndex === person.nameIndex)?.id;
  const says = useMemo(() => introductions(shown), [shown]);
  const rows = shown
    .map((candidate, i) => ({ candidate, says: says[i]!, open: candidates.includes(candidate) }))
    .map(({ candidate, open, ...rest }) => ({ ...rest, candidate, open, workerId: open ? undefined : hiredId(candidate) }));
  const days = daysToRefresh(tick);
  const refresh = days === 1 ? t('ui.jobs.tomorrow') : t('ui.jobs.days', { days });
  if (!rows.some(({ open, workerId }) => open || workerId)) return <EmptyState icon="jobs" title={t('ui.jobs.empty')}>{refresh}</EmptyState>;
  return (
    <>
      <p className="jobs-note">
        {refresh} {isWeekend(dayOf(tick)) && `${t('ui.jobs.weekend')} `}{t('ui.jobs.cost')}
        <span className="jobs-stars">{t('help.stars.about')} <StarsHelp /></span>
      </p>
      <p className="jobs-note">
        <strong>{t('ui.jobs.profit', { amount: formatMoney(weekAhead(state).profit) })}</strong>
        {` ${t('ui.jobs.waiting', waitingWork(state))}`}
      </p>
      <List label={t('ui.jobs.title')}>
        {rows.map(({ candidate: { id, nameIndex, trait, stars }, says: line, open, workerId }) => (
          <Card
            key={id} id={id} workerId={workerId} nameIndex={nameIndex} trait={trait} says={line} gone={!open && !workerId}
            wage={weeklyWageCents({ stars })} {...stars}
          />
        ))}
      </List>
    </>
  );
}

export const jobs: WindowDef = {
  id: 'jobs', title: 'ui.jobs.title', icon: 'jobs', roof: 'teal',
  width: 940, height: 620, start: { x: 1, y: 0.05 }, Content,
};
