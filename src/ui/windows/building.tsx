import { type Ref, useLayoutEffect, useRef } from 'react';
import { ANGER } from '../../config/balance.ts';
import type { AngerEntry, Building, GameState, Id, IssueType, Task } from '../../contracts/types.ts';
import { type CopyKey, formatMoney, t } from '../../copy/index.ts';
import { lotById } from '../../engine/helpers.ts';
import { frontOf } from '../../town/view/scene.ts';
import { Badge, Button, EmptyState, ProgressBar } from '../clay/index.ts';
import { angerTone, buildingName, taskName } from '../format.ts';
import { useGame, useGameAccess, useGameValue } from '../game.tsx';
import { BuildingPicture } from '../pictures/index.ts';
import { TaskBoard } from './TaskBoard.tsx';
import { isHanded, urgency } from './taskFacts.ts';
import type { WindowDef } from './types.ts';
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

const all = new Intl.ListFormat('pt-PT');

const featuresText = ({ features }: Building): string => (features.length
  ? all.format(features.map((feature, i) => (i ? t(`ui.building.${feature}`).toLowerCase() : t(`ui.building.${feature}`))))
  : t('ui.building.plain'));

/** Always as high, whatever happens to the building: the tasks below must not move. */
function Hero({ state, building, tasks, top }: { state: GameState; building: Building; tasks: readonly Task[]; top: Ref<HTMLDivElement> }) {
  const { focusOn } = useGameAccess();
  const lot = lotById(state, building.lotId);
  const outages = tasks.flatMap(({ issue }) => (issue && OUTAGES[issue]) ?? []);
  const called = tasks.some(({ kind }) => kind === 'meeting');
  return (
    <div ref={top} className="hero">
      <BuildingPicture id={building.id} size={building.size} front={frontOf(lot)} width={104} height={122} />
      <div className="facts">
        <div className="contract">
          <div>
            <strong>{t(`ui.size.${building.size}`)}, {t('ui.perWeek', { amount: formatMoney(building.weeklyFeeCents) })}</strong>
            <span>{featuresText(building)}</span>
          </div>
          <Button small icon="pin" onClick={() => focusOn(lot.tile)}>{t('ui.building.show')}</Button>
        </div>
        <div className="anger">
          <span>{t('ui.building.anger')} <strong>{building.anger} / {ANGER.max}</strong></span>
          <span className="outages">{outages.map((outage) => <Badge key={outage} tone="bad">{t(outage)}</Badge>)}</span>
        </div>
        <ProgressBar label={t('ui.building.anger')} value={building.anger} max={ANGER.max} tone={angerTone(building.anger)} />
        <span className="limit">{t(called ? 'ui.building.called' : 'ui.building.at100', { limit: ANGER.meetingAt })}</span>
      </div>
    </div>
  );
}

function Content() {
  const state = useGame();
  const { selectedBuildingId } = useGameAccess();
  const building = state.buildings.find(({ id }) => id === selectedBuildingId);
  const top = useRef<HTMLDivElement>(null);
  // The window stays when another building takes its place, and what cannot wait is at the top.
  useLayoutEffect(() => {
    const body = top.current?.closest('.window-body');
    if (body) body.scrollTop = 0;
  }, [selectedBuildingId]);
  if (!building) return null;

  const tasks = urgency(state)(state.tasks.filter((task) => task.buildingId === building.id));
  const todo = tasks.filter((task) => !isHanded(state, task));
  return (
    <>
      <Hero state={state} building={building} tasks={tasks} top={top} />
      <TaskBoard
        key={building.id} state={state} todo={todo} handed={tasks.filter((task) => !todo.includes(task))}
        empty={<EmptyState icon="buildings" title={t('ui.building.quiet')}>{t('ui.building.quietDetail')}</EmptyState>}
      />
      <Causes building={building} tasks={tasks} />
    </>
  );
}

export const building: WindowDef = {
  id: 'building', title: 'ui.building.title', Title, icon: 'buildings', roof: 'terracotta',
  width: 620, height: 680, start: { x: 1, y: 0 }, Content,
};
