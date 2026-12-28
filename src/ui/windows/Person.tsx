/** One worker: what they do now, what they are worth, and everything that can be decided about them. */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ISSUES, SPECIALIZATION, TIME, TRAITS, UPGRADES, type UpgradeLevel, WEEKENDS,
} from '../../config/balance.ts';
import type { Building, Department, Id, IssueType, Player, Specialty, Task, Worker } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { DEPARTMENTS } from '../../engine/business/departments.ts';
import { tileOf } from '../../engine/helpers.ts';
import { weekendDayCents, weeklyWageCents } from '../../rules/money.ts';
import { dayOf, weekdayOf } from '../../rules/time.ts';
import { accuracyOf, type Doer, isOnDuty, relapseChance, workTicks } from '../../rules/work.ts';
import { formatNumber } from '../clay/number.ts';
import { Badge, Button, ConfirmDialog, Help, Stars, Switch } from '../clay/index.ts';
import { buildingName, midSentence, taskName } from '../format.ts';
import { canAct, useGame, useGameAccess, useGameValue } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { PriceButton } from './PriceButton.tsx';
import { percent, traitName, traitParams } from './Skills.tsx';

export type Duty = 'busy' | 'free' | 'absent' | 'off';
export interface Doing { duty: Duty; task: string; place: string }

/** Whoever has a task finishes it, even on a day off. */
export function doing(
  worker: Worker, tasks: ReadonlyMap<Id, Task>, buildings: ReadonlyMap<Id, Building>, tick: number,
): Doing {
  const task = worker.job && tasks.get(worker.job.taskId);
  if (task) {
    const building = task.place === 'site' && task.buildingId ? buildings.get(task.buildingId) : undefined;
    return {
      duty: 'busy',
      task: t(worker.job!.phase === 'travel' ? 'ui.workers.travelling' : 'ui.workers.working', { task: taskName(task) }),
      place: building ? buildingName(building) : t('ui.workers.atShop'),
    };
  }
  if (worker.absentToday) return { duty: 'absent', task: '', place: '' };
  if (!isOnDuty(worker, tick)) return { duty: 'off', task: '', place: '' };
  if (worker.movement) return { duty: 'free', task: t('ui.workers.returning'), place: '' };
  return { duty: 'free', task: t(worker.departments.length ? 'ui.workers.waiting' : 'ui.workers.awaitingOrders'), place: '' };
}

export const whatAndWhere = ({ task, place }: Doing): string => (place ? `${task} · ${place}` : task);

export function DutyBadge({ duty }: { duty: Duty }) {
  if (duty === 'busy') return null;
  const tone = ({ free: 'good', absent: 'bad', off: 'neutral' } as const)[duty];
  return <Badge tone={tone}>{t(`ui.workers.${duty}`)}</Badge>;
}

/** A Monday, so that nobody is judged by their weekends. */
const WORKING_DAY = 0;
const SATURDAY = WEEKENDS.weekdays.sat * TIME.ticksPerDay;
const SPECIALTIES: readonly Specialty[] = ['electricity', 'water'];
const issuesOf = (specialty: Specialty) =>
  (Object.keys(ISSUES) as IssueType[]).filter((issue) => ISSUES[issue].specialty === specialty);

/** How long an everyday task takes someone, or the player, in seconds. */
function secondsFor(who: Doer, department: Department): number {
  const task: Task = {
    id: '', kind: 'cleaning', department, place: 'site', buildingId: null, proposalId: null, issue: null, utility: null,
    baseSeconds: 10, createdTick: 0, dueTick: 1, blockedBy: null, assignee: null,
  };
  return workTicks(task, who, WORKING_DAY) / TIME.ticksPerSecond;
}
const short = (value: number): string => formatNumber(value, Number.isInteger(value) ? 0 : 1);

const Section = ({ title, badge, children }: { title: string; badge?: ReactNode; children: ReactNode }) => (
  <section aria-label={title}><h4>{title}{badge}</h4>{children}</section>
);

interface Part { worker: Worker; name: string; possible: boolean }

function Departments({ worker, possible, player }: Part & { player: Player }) {
  const { store, send } = useGameAccess();
  const sent = useRef<{ version: number; departments: Department[] } | null>(null);

  function toggle(department: Department, on: boolean) {
    // Two switches before the game answers: the second one must not undo the first.
    const version = store.getVersion();
    const now = sent.current?.version === version ? sent.current.departments : worker.departments;
    const departments = DEPARTMENTS.filter((one) => (one === department ? on : now.includes(one)));
    sent.current = { version, departments };
    send({ type: 'setDepartments', workerId: worker.id, departments });
  }

  return (
    <Section title={t('ui.workers.departments')}>
      {worker.departments.length === 0
        ? <p className="alert" role="status">{t('ui.workers.noDepartmentDetail')}</p>
        : <p className="note">{t('ui.workers.departmentsNote')}</p>}
      {DEPARTMENTS.map((department) => (
        <div key={department} className="department">
          <Switch
            label={t(`ui.department.${department}`)} on={worker.departments.includes(department)} disabled={!possible}
            onChange={(on) => toggle(department, on)}
          />
          <Stars value={worker.stars[department]} />
          <span className="note">
            {t('ui.workers.pace', { yours: short(secondsFor(player, department)), theirs: short(secondsFor(worker, department)) })}
            {department === 'maintenance'
              && <>. {t('ui.workers.relapse', { chance: percent(relapseChance('brokenGlass', worker, WORKING_DAY)) })}</>}
          </span>
        </div>
      ))}
    </Section>
  );
}

function Weekend({ worker, possible, tick }: Part & { tick: number }) {
  const { send } = useGameAccess();
  const amount = formatMoney(weekendDayCents(worker));
  const spared = worker.trait !== null && TRAITS[worker.trait].noWeekendPenalty;
  const today = weekdayOf(dayOf(tick));
  return (
    <Section title={t('ui.workers.weekend')} badge={!spared && <Badge tone="warning">{t('ui.workers.halfPower')}</Badge>}>
      <p className="note">
        {spared ? t('ui.workers.weekendFull')
          : t('ui.workers.weekendHalf', {
            speed: percent(WEEKENDS.speedFactor), chance: percent(relapseChance('brokenGlass', worker, SATURDAY)),
          })}
        {!spared && worker.specialty && <> {t('ui.workers.weekendSpecialist')}</>}
        {' '}{t('ui.workers.weekendNote')}
      </p>
      <div className="choices">
        {(['sat', 'sun'] as const).map((day) => (
          <Switch
            key={day} label={t(`ui.workers.${day}`, { amount })} on={worker.weekend[day]}
            disabled={!possible || (worker.weekend[day] && today === WEEKENDS.weekdays[day])}
            onChange={(on) => send({ type: 'callInWeekend', workerId: worker.id, day, on })}
          />
        ))}
      </div>
      {(['sat', 'sun'] as const).filter((day) => today === WEEKENDS.weekdays[day]).map((day) => (
        <p key={day} className="alert">
          {worker.weekend[day] ? t('ui.workers.weekendLocked') : t('ui.workers.weekendToday', { amount })}
        </p>
      ))}
    </Section>
  );
}

/** Speed as its factor, accuracy as the real chance, both with the trait. */
function worth(worker: Worker, stat: 'speed' | 'accuracy', level: number): string {
  const bonus = worker.trait ? TRAITS[worker.trait].speedBonus : 0;
  return stat === 'speed' ? formatNumber(UPGRADES.speed[level as UpgradeLevel].multiplier * (1 + bonus), 2)
    : percent(accuracyOf({ ...worker, accuracyLevel: level }));
}

function Upgrades({ worker }: Part) {
  const { send } = useGameAccess();

  return (
    <Section title={t('ui.workers.upgrades')}>
      <p className="note">{t('ui.workers.upgradesNote')}</p>
      {(['speed', 'accuracy'] as const).map((stat) => {
        const level = stat === 'speed' ? worker.speedLevel : worker.accuracyLevel;
        const top = level >= UPGRADES.maxLevel;
        // Someone careful is perfect before the last level, which would then buy nothing.
        const perfect = stat === 'accuracy' && accuracyOf(worker) >= 1;
        const now = worth(worker, stat, level);
        return (
          <div key={stat} className="upgrade">
            <strong>
              {t(`ui.workers.${stat}`)}{stat === 'accuracy' && <> <Help about={t('ui.workers.accuracy')} text={t('help.accuracy')} /></>}
            </strong>
            <span className="level">
              {t('ui.workers.level', { level, max: UPGRADES.maxLevel })}
              <span className="pips" aria-hidden="true">
                {Array.from({ length: UPGRADES.maxLevel }, (_, i) => <i key={i} className={i < level ? 'on' : undefined} />)}
              </span>
            </span>
            <p className="note">
              {top || perfect ? t(`ui.workers.${stat}Now`, { now })
                : t(`ui.workers.${stat}Next`, { now, next: worth(worker, stat, level + 1) })}
            </p>
            <PriceButton
              text={top ? t('ui.workers.topLevel') : t('ui.workers.upgrade', { level: level + 1 })}
              about={t(`ui.workers.${stat}`)} cents={top ? 0 : UPGRADES[stat][(level + 1) as UpgradeLevel].costCents}
              closed={top ? t('ui.workers.nothingMore') : perfect ? t('ui.workers.neverFails') : undefined}
              onClick={() => send({ type: 'upgrade', workerId: worker.id, stat })}
            />
          </div>
        );
      })}
    </Section>
  );
}

const SPECIALIST = { time: percent(1 - SPECIALIZATION.timeFactor), chance: percent(SPECIALIZATION.returnChance) };

function Specialties({ worker, name }: Part) {
  const { send } = useGameAccess();
  const [asking, setAsking] = useState<Specialty | null>(null);
  const stars = SPECIALIZATION.minMaintenanceStars;
  const missing = useGameValue((state) => Math.max(0, SPECIALIZATION.costCents - state.cashCents));
  const qualified = worker.stars.maintenance >= stars;

  function closed(specialty: Specialty): string | undefined {
    if (worker.specialty) return t(worker.specialty === specialty ? 'ui.workers.specialtyMine' : 'ui.workers.specialtyOther');
    return qualified ? undefined : t('ui.workers.specialtyNeeds', { stars });
  }

  return (
    <Section title={t('ui.workers.specialty')}>
      <p className="note">
        {t('ui.workers.specialtyGives', SPECIALIST)}
        {!qualified && <> {t('ui.workers.specialtyNeedsNote', { stars })}</>}
      </p>
      <div className="choices">
        {SPECIALTIES.map((specialty) => (
          <PriceButton
            key={specialty} text={t(`ui.workers.specialty.${specialty}`)} about={t('ui.workers.specialty')}
            cents={SPECIALIZATION.costCents} closed={closed(specialty)} onClick={() => setAsking(specialty)}
          />
        ))}
      </div>
      {asking && (
        <ConfirmDialog
          title={t('ui.workers.specialtyAsk', { name, specialty: midSentence(t(`ui.workers.specialty.${asking}`)) })}
          confirm={t('ui.workers.specialtyConfirm')} onCancel={() => setAsking(null)}
          onConfirm={() => {
            if (missing > 0) return;
            send({ type: 'specialize', workerId: worker.id, specialty: asking });
            setAsking(null);
          }}
        >
          <div className="person-question">
            <p>{t('ui.workers.specialtyAskForever', { price: formatMoney(SPECIALIZATION.costCents) })}</p>
            <p>
              {t('ui.workers.specialtyAskGives', {
                ...SPECIALIST, issues: issuesOf(asking).map((issue) => midSentence(t(`ui.issue.${issue}`))).join(', '),
              })}
            </p>
            {missing > 0 && <p role="alert"><strong>{t('ui.workers.missing', { amount: formatMoney(missing) })}.</strong></p>}
          </div>
        </ConfirmDialog>
      )}
    </Section>
  );
}

/** What was bought for someone, in words. */
function bought({ speedLevel, accuracyLevel, specialty }: Worker): string {
  const of = (stat: 'speed' | 'accuracy', level: number) =>
    (level > 1 ? [`${t(`ui.workers.${stat}`)}, ${t('ui.workers.level', { level, max: UPGRADES.maxLevel })}`] : []);
  return [
    ...of('speed', speedLevel), ...of('accuracy', accuracyLevel),
    ...(specialty ? [`${t('ui.workers.specialty')}, ${t(`ui.workers.specialty.${specialty}`)}`] : []),
  ].join('; ');
}

function Dismissal({ worker, name, possible, task }: Part & { task: Task | undefined }) {
  const { send } = useGameAccess();
  const [asking, setAsking] = useState(false);
  const upgrades = bought(worker);
  return (
    <>
      <Button small tone="danger" disabled={!possible} title={possible ? undefined : t('ui.cannotActNow')} onClick={() => setAsking(true)}>
        {t('ui.workers.dismiss')}
      </Button>
      {asking && (
        <ConfirmDialog
          title={t('ui.workers.dismissAsk', { name })} confirm={t('ui.workers.dismiss')} danger onCancel={() => setAsking(false)}
          onConfirm={() => {
            send({ type: 'dismiss', workerId: worker.id });
            setAsking(false);
          }}
        >
          <div className="person-question">
            <p>{t('ui.workers.dismissForever')}</p>
            {upgrades && <p>{t('ui.workers.dismissUpgrades', { upgrades })}</p>}
            {task && <p>{t('ui.workers.dismissTask', { task: taskName(task) })}</p>}
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}

export function Person({ id }: { id: Id }) {
  const state = useGame();
  const { focusOn, selectWorker } = useGameAccess();
  const box = useRef<HTMLDivElement>(null);

  // The row that was clicked is gone, so the focus moves on to the way back.
  useEffect(() => {
    box.current!.closest('.window-body')!.scrollTop = 0;
    box.current!.querySelector('button')!.focus({ preventScroll: true });
  }, []);

  const worker = state.workers.find((one) => one.id === id);
  if (!worker) return null;
  const task = state.tasks.find((one) => one.id === worker.job?.taskId);
  const building = state.buildings.find((one) => one.id === task?.buildingId);
  const now = doing(
    worker, new Map(task && [[task.id, task]]), new Map(building && [[building.id, building]]), state.tick,
  );
  const name = nameAt(peopleNames, worker.nameIndex);
  const part = { worker, name, possible: canAct(state) };
  return (
    <div className="person" ref={box}>
      <div className="person-top">
        <Button small onClick={() => selectWorker(null)}>{t('ui.workers.back')}</Button>
        <Button small icon="pin" onClick={() => focusOn(tileOf(worker))}>{t('ui.workers.show')}</Button>
      </div>
      <div className="person-head">
        <Portrait nameIndex={worker.nameIndex} size={132} />
        <div>
          <h3>{name}</h3>
          <span><DutyBadge duty={now.duty} /> {whatAndWhere(now)}</span>
          <strong>{t('ui.workers.wage', { amount: formatMoney(weeklyWageCents(worker)) })}</strong>
          {worker.trait && (
            <p className="note">
              <Badge>{traitName(worker.trait, worker.nameIndex)}</Badge>{' '}
              {t(`ui.workers.traitEffect.${worker.trait}`, traitParams(worker.trait))}
            </p>
          )}
        </div>
      </div>
      {!part.possible && <p className="alert">{t('ui.cannotActNow')}</p>}
      <Departments {...part} player={state.player} />
      <Upgrades {...part} />
      <Weekend {...part} tick={state.tick} />
      <Specialties {...part} />
      <Dismissal {...part} task={task} />
    </div>
  );
}
