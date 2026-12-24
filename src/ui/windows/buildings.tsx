import { memo, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ANGER } from '../../config/balance.ts';
import type { GameState, Id, Size, Task } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { isSevere } from '../../rules/tasks.ts';
import { isOverdue } from '../../rules/time.ts';
import type { Face } from '../../town/view/recipe.ts';
import { frontOf } from '../../town/view/scene.ts';
import { Badge, EmptyState, List, ListRow, ProgressBar, Tabs, type Tone, useKeptFocus } from '../clay/index.ts';
import { angerTone, buildingName, taskName } from '../format.ts';
import { useGame, useGameAccess } from '../game.tsx';
import { BuildingPicture } from '../pictures/index.ts';
import { inSeconds, isHanded, urgency } from './taskFacts.ts';
import type { WindowDef } from './types.ts';
import { useStill } from './useStill.ts';
import './buildings.css';

/** Worst first. From `severe` on it cannot wait. */
const LEVELS = ['calm', 'todo', 'handled', 'late', 'severe', 'meeting'] as const;
type Level = typeof LEVELS[number];
const isUrgent = (level: Level) => level === 'severe' || level === 'meeting';

/** What is most wrong with a building, in the one badge there is room for. */
interface Trouble { level: Level; says: string; tone: Tone; late: boolean; meetingTick?: number }

function troubleOf(state: GameState, tasks: readonly Task[], inOrder: (some: readonly Task[]) => Task[]): Trouble {
  const { tick } = state;
  const lateCount = tasks.filter((task) => isOverdue(task, tick)).length;
  const late = lateCount > 0;
  const meeting = tasks.find(({ kind }) => kind === 'meeting');
  if (meeting) return { level: 'meeting', tone: 'bad', late, meetingTick: meeting.dueTick, says: t('ui.buildings.meeting', { seconds: inSeconds(meeting.dueTick - tick) }) };
  const severe = inOrder(tasks.filter(isSevere));
  const waiting = severe.find((task) => !isHanded(state, task));
  if (waiting) return { level: 'severe', tone: 'bad', late, says: taskName(waiting) };
  if (late) return { level: 'late', tone: 'bad', late, says: t('ui.buildings.late', { count: lateCount }) };
  if (severe[0]) return { level: 'handled', tone: 'warning', late, says: t('ui.buildings.handled', { issue: taskName(severe[0]) }) };
  if (tasks.length) return { level: 'todo', tone: 'neutral', late, says: t('ui.buildings.tasks', { count: tasks.length }) };
  return { level: 'calm', tone: 'good', late, says: t('ui.buildings.calm') };
}

function tasksByBuilding({ tasks }: GameState): Map<Id, Task[]> {
  const all = new Map<Id, Task[]>();
  for (const task of tasks) {
    if (!task.buildingId) continue;
    const some = all.get(task.buildingId);
    if (some) some.push(task);
    else all.set(task.buildingId, [task]);
  }
  return all;
}

/** Buildings with something that cannot wait and that nobody is on. */
function urgentCount(state: GameState): number {
  const urgent = new Set<Id>();
  for (const task of state.tasks) {
    if (task.kind === 'meeting' || (isSevere(task) && !isHanded(state, task))) urgent.add(task.buildingId!);
  }
  return urgent.size;
}

interface RowProps {
  id: Id; name: string; size: Size; front: Face; feeCents: number; anger: number; says: string; tone: Tone;
}

/** Plain props in a memo row keep a long list cheap. */
const Row = memo(({ id, name, size, front, feeCents, anger, says, tone, gone, onOpen }: RowProps & { gone: boolean; onOpen(id: Id): void }) => (
  <ListRow
    picture={<BuildingPicture id={id} size={size} front={front} width={44} height={56} />} title={name}
    {...(gone ? {} : { onSelect: () => onOpen(id) })}
    detail={(
      <>
        <Badge tone={gone ? 'neutral' : tone}>{gone ? t('ui.buildings.gone') : says}</Badge>
        <span className="anger"><span>{t('ui.buildings.anger', { anger })}</span><ProgressBar label={t('ui.building.anger')} value={anger} max={ANGER.max} tone={angerTone(anger)} /></span>
        <span className="fee">{t(`ui.size.${size}`)}, {t('ui.perWeek', { amount: formatMoney(feeCents) })}</span>
      </>
    )}
  />
));

/** `owned` has every building, `chosen` those of the tab: one may leave the tab and still be the player's. */
function Rows({ owned, chosen }: { owned: readonly RowProps[]; chosen: readonly RowProps[] }) {
  const { openBuilding } = useGameAccess();
  const { rows, still } = useStill(chosen);
  const now = new Map(owned.map((row) => [row.id, row]));
  return (
    <div {...still}>
      {rows.length > 0 ? (
        <List label={t('ui.buildings.title')}>
          {rows.map((row) => <Row key={row.id} {...now.get(row.id) ?? row} gone={!now.has(row.id)} onOpen={openBuilding} />)}
        </List>
      ) : <EmptyState icon="buildings" title={t('ui.buildings.none')}>{t('ui.buildings.noneDetail')}</EmptyState>}
    </div>
  );
}

/** When the row with the focus goes away, the keyboard goes to the one below it, or else to the one above. */
function KeepFocus({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  /** As they were before the last change. */
  const buttons = useRef<HTMLButtonElement[]>([]);
  const kept = useKeptFocus(box, (gone) => {
    const index = buttons.current.indexOf(gone as HTMLButtonElement);
    const near = [...buttons.current.slice(index + 1), ...buttons.current.slice(0, index).reverse()];
    return near.find(({ isConnected }) => isConnected) ?? box.current?.closest<HTMLElement>('[role=dialog]');
  });
  // After useKeptFocus, which still needs the old ones.
  useEffect(() => { buttons.current = [...box.current!.querySelectorAll('button')]; });
  return <div ref={box} {...kept}>{children}</div>;
}

type Choice = 'all' | 'urgent' | 'late';
/** Fewer are seen at once. */
const TABS_FROM = 7;

function Overview() {
  const state = useGame();
  const [chosen, setChosen] = useState<Choice>('all');
  const { districts } = state.town;
  // Lots never change; there are only more of them when a district opens.
  const fronts = useMemo(
    () => new Map(districts.flatMap(({ lots }) => lots.map((lot) => [lot.id, frontOf(lot)] as const))),
    [districts, districts.length],
  );
  if (!state.buildings.length) {
    return <EmptyState icon="buildings" title={t('ui.buildings.empty')}>{t('ui.buildings.emptyDetail')}</EmptyState>;
  }

  const tasks = tasksByBuilding(state);
  const inOrder = urgency(state);
  const all = state.buildings
    .map((building) => ({ building, trouble: troubleOf(state, tasks.get(building.id) ?? [], inOrder) }))
    .sort((a, b) => LEVELS.indexOf(b.trouble.level) - LEVELS.indexOf(a.trouble.level)
      || (a.trouble.meetingTick ?? 0) - (b.trouble.meetingTick ?? 0) || b.building.anger - a.building.anger);
  const tabbed = all.length >= TABS_FROM;
  const owned = all.map(({ building, trouble: { level, late, says, tone } }) => ({
    urgent: isUrgent(level), late,
    row: {
      id: building.id, name: buildingName(building), size: building.size, front: fronts.get(building.lotId)!,
      feeCents: building.weeklyFeeCents, anger: building.anger, says, tone,
    },
  }));
  const lists = { all: owned, urgent: owned.filter(({ urgent }) => urgent), late: owned.filter(({ late }) => late) };
  const list = (
    <Rows key={chosen} owned={owned.map(({ row }) => row)} chosen={lists[tabbed ? chosen : 'all'].map(({ row }) => row)} />
  );
  if (!tabbed) return list;
  return (
    <Tabs
      label={t('ui.buildings.title')} chosen={chosen} onChoose={setChosen}
      tabs={(['all', 'urgent', 'late'] as const).map((id) => ({ id, label: t(`ui.buildings.tab.${id}`), count: lists[id].length }))}
    >
      {list}
    </Tabs>
  );
}

function Content() {
  // The list, its tabs and the empty window replace each other, so this stays around them all.
  useGame();
  return <KeepFocus><Overview /></KeepFocus>;
}

export const buildings: WindowDef = {
  id: 'buildings', title: 'ui.buildings.title', icon: 'buildings', roof: 'terracotta',
  width: 520, height: 640, start: { x: 0, y: 0 }, Content, count: urgentCount,
};
