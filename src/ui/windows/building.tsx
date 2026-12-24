import type { ReactNode } from 'react';
import { ANGER } from '../../config/balance.ts';
import type { AngerEntry, Building, Id, IssueType, Task } from '../../contracts/types.ts';
import { type CopyKey, formatMoney, t } from '../../copy/index.ts';
import { lotById } from '../../engine/helpers.ts';
import { frontOf } from '../../town/view/scene.ts';
import { Badge, Button, EmptyState, List, ProgressBar } from '../clay/index.ts';
import { angerTone, buildingName, taskName } from '../format.ts';
import { useGame, useGameAccess, useGameValue } from '../game.tsx';
import { BuildingPicture } from '../pictures/index.ts';
import { TaskBoard } from './TaskBoard.tsx';
import { isSevere, TaskRow, taskRowProps } from './TaskRow.tsx';
import type { WindowDef } from './types.ts';
import { useTravel } from './useTravel.ts';
import './building.css';

const OUTAGES: Partial<Record<IssueType, CopyKey>> = {
  powerFailure: 'ui.building.noPower', waterFailure: 'ui.building.noWater',
};
const CAUSES = 3;

function Title() {
  const { selectedBuildingId } = useGameAccess();
  return useGameValue((state) => {
    const building = state.buildings.find(({ id }) => id === selectedBuildingId);
    return building ? buildingName(building) : t('ui.building.title');
  });
}

/** The tasks behind most of the anger, worst first and the older of two equals: as in a meeting. */
function worstCauses(log: readonly AngerEntry[]): AngerEntry[] {
  const totals = new Map<Id, AngerEntry>();
  for (const entry of log) {
    totals.set(entry.taskId, { ...entry, amount: entry.amount + (totals.get(entry.taskId)?.amount ?? 0) });
  }
  return [...totals.values()].sort((a, b) => b.amount - a.amount || a.taskId.localeCompare(b.taskId, 'en', { numeric: true }))
    .slice(0, CAUSES);
}

function Causes({ building, tasks }: { building: Building; tasks: readonly Task[] }) {
  const causes = building.anger > ANGER.min ? worstCauses(building.angerLog) : [];
  if (!causes.length) return null;
  return (
    <section className="causes">
      <h3 id="building-causes">{t('ui.building.causes')}</h3>
      <ul aria-labelledby="building-causes">
        {causes.map((cause) => {
          const open = tasks.find(({ id }) => id === cause.taskId);
          return (
            <li key={cause.taskId}>
              <strong>{t('ui.building.cause', { anger: cause.amount })}</strong> {taskName(open ?? cause)}{' '}
              <Badge tone={open ? 'bad' : 'good'}>{t(open ? 'ui.building.open' : 'ui.building.solved')}</Badge>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Content() {
  const state = useGame();
  const travel = useTravel(state);
  const { selectedBuildingId, focusOn } = useGameAccess();
  const building = state.buildings.find(({ id }) => id === selectedBuildingId);
  if (!building) return null;

  const lot = lotById(state, building.lotId);
  const tasks = state.tasks.filter((task) => task.buildingId === building.id)
    .sort((a, b) => Number(isSevere(b)) - Number(isSevere(a)) || a.dueTick - b.dueTick || a.createdTick - b.createdTick);
  const promised = new Set(state.promises.map(({ taskId }) => taskId));
  // Each task is in one section only: the first that fits.
  const sectionOf = (task: Task): CopyKey => {
    if (task.kind === 'meeting') return 'ui.building.meeting';
    if (promised.has(task.id)) return 'ui.building.promises';
    return task.kind === 'issue' ? 'ui.building.issues' : 'ui.building.todo';
  };
  const section = (title: CopyKey): ReactNode => {
    const rows = tasks.filter((task) => sectionOf(task) === title);
    return rows.length > 0 && (
      <section>
        <h3>{t(title)}</h3>
        <List label={t(title)}>
          {rows.map((task) => <TaskRow key={task.id} {...taskRowProps(state, task, (to) => travel(state.player, to))} />)}
        </List>
      </section>
    );
  };
  const called = tasks.some(({ kind }) => kind === 'meeting');
  const outages = tasks.flatMap(({ issue }) => (issue && OUTAGES[issue]) ?? []);
  return (
    <TaskBoard>
      {section('ui.building.meeting')}
      <div className="hero">
        <BuildingPicture id={building.id} size={building.size} front={frontOf(lot)} width={176} height={208} />
        <div className="facts">
          <strong>{t(`ui.size.${building.size}`)}, {t('ui.perWeek', { amount: formatMoney(building.weeklyFeeCents) })}</strong>
          {building.features.length > 0 && (
            <span className="chips">{building.features.map((feature) => <Badge key={feature}>{t(`ui.building.${feature}`)}</Badge>)}</span>
          )}
          {outages.length > 0 && (
            <span className="chips">{outages.map((outage) => <Badge key={outage} tone="bad">{t(outage)}</Badge>)}</span>
          )}
          <span className="anger"><span>{t('ui.building.anger')}</span><strong>{building.anger} / {ANGER.max}</strong></span>
          <ProgressBar label={t('ui.building.anger')} value={building.anger} max={ANGER.max} tone={angerTone(building.anger)} />
          <span className="limit">{t(called ? 'ui.building.called' : 'ui.building.at100', { limit: ANGER.meetingAt })}</span>
          <span><Button small icon="pin" onClick={() => focusOn(lot.tile)}>{t('ui.building.show')}</Button></span>
        </div>
      </div>
      <Causes building={building} tasks={tasks} />
      {section('ui.building.promises')}
      {section('ui.building.issues')}
      {section('ui.building.todo')}
      {tasks.length === 0 && <EmptyState icon="buildings" title={t('ui.building.quiet')}>{t('ui.building.quietDetail')}</EmptyState>}
    </TaskBoard>
  );
}

export const building: WindowDef = {
  id: 'building', title: 'ui.building.title', Title, icon: 'buildings', roof: 'terracotta',
  width: 560, height: 680, start: { x: 1, y: 0 }, Content,
};
