import { memo, useMemo } from 'react';
import type { Id, Size } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { isOverdue } from '../../rules/time.ts';
import type { Face } from '../../town/view/recipe.ts';
import { frontOf } from '../../town/view/scene.ts';
import { Badge, EmptyState, List, ListRow, ProgressBar } from '../clay/index.ts';
import { angerTone, buildingName } from '../format.ts';
import { useGame, useGameAccess } from '../game.tsx';
import { BuildingPicture } from '../pictures/index.ts';
import type { WindowDef } from './types.ts';
import './buildings.css';

/** An example of a long list that stays cheap: plain props in a memo row. */
const Row = memo(({ id, name, size, front, feeCents, anger, open, late, onOpen }: {
  id: Id; name: string; size: Size; front: Face; feeCents: number; anger: number; open: number; late: number; onOpen(id: Id): void;
}) => (
  <ListRow
    picture={<BuildingPicture id={id} size={size} front={front} />} title={name} onSelect={() => onOpen(id)}
    detail={(
      <>
        {t(`ui.size.${size}`)}, {t('ui.perWeek', { amount: formatMoney(feeCents) })}
        <span>{t('ui.buildings.anger', { anger })}</span>
        <ProgressBar label={t('ui.building.anger')} value={anger} tone={angerTone(anger)} />
      </>
    )}
    end={late ? <Badge tone="bad">{t('ui.buildings.late', { count: late })}</Badge>
      : <Badge>{t('ui.buildings.tasks', { count: open })}</Badge>}
  />
));

function Content() {
  const state = useGame();
  const { openBuilding } = useGameAccess();
  const { districts } = state.town;
  // Lots never change; there are only more of them when a district opens.
  const fronts = useMemo(
    () => new Map(districts.flatMap(({ lots }) => lots.map((lot) => [lot.id, frontOf(lot)] as const))),
    [districts, districts.length],
  );
  if (!state.buildings.length) {
    return <EmptyState icon="buildings" title={t('ui.buildings.empty')}>{t('ui.buildings.emptyDetail')}</EmptyState>;
  }

  const open = new Map<Id, number>();
  const late = new Map<Id, number>();
  for (const task of state.tasks) {
    if (!task.buildingId) continue;
    open.set(task.buildingId, (open.get(task.buildingId) ?? 0) + 1);
    if (isOverdue(task, state.tick)) late.set(task.buildingId, (late.get(task.buildingId) ?? 0) + 1);
  }
  // Angriest first. Anger moves once a day, so rows do not jump about under the pointer.
  return (
    <List label={t('ui.buildings.title')}>
      {state.buildings.toSorted((a, b) => b.anger - a.anger).map((building) => (
        <Row
          key={building.id} id={building.id} name={buildingName(building)} size={building.size}
          front={fronts.get(building.lotId)!}
          feeCents={building.weeklyFeeCents} anger={building.anger}
          open={open.get(building.id) ?? 0} late={late.get(building.id) ?? 0} onOpen={openBuilding}
        />
      ))}
    </List>
  );
}

export const buildings: WindowDef = {
  id: 'buildings', title: 'ui.buildings.title', icon: 'buildings', roof: 'terracotta',
  width: 480, height: 640, start: { x: 0, y: 0 }, Content,
};
