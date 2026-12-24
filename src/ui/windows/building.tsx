import { formatMoney, t } from '../../copy/index.ts';
import { lotById } from '../../engine/helpers.ts';
import { Button, EmptyState, List, ProgressBar } from '../clay/index.ts';
import { angerTone, buildingName } from '../format.ts';
import { useGame, useGameAccess, useGameValue } from '../game.tsx';
import { TaskRow, taskRowProps } from './TaskRow.tsx';
import type { WindowDef } from './types.ts';
import './building.css';

function Title() {
  const { selectedBuildingId } = useGameAccess();
  return useGameValue((state) => {
    const building = state.buildings.find(({ id }) => id === selectedBuildingId);
    return building ? buildingName(building) : t('ui.building.title');
  });
}

function Content() {
  const state = useGame();
  const { selectedBuildingId, focusOn } = useGameAccess();
  const building = state.buildings.find(({ id }) => id === selectedBuildingId);
  if (!building) return null;

  const todo = state.tasks.filter((task) => task.buildingId === building.id).sort((a, b) => a.dueTick - b.dueTick);
  return (
    <>
      <div className="clay-facts">
        <span>{t('ui.building.anger')}</span>
        <ProgressBar label={t('ui.building.anger')} value={building.anger} tone={angerTone(building.anger)} />
        <span>{t('ui.building.contract')}</span>
        <strong>{t(`ui.size.${building.size}`)}, {t('ui.perWeek', { amount: formatMoney(building.weeklyFeeCents) })}</strong>
      </div>
      <Button small icon="pin" onClick={() => focusOn(lotById(state, building.lotId).tile)}>{t('ui.building.show')}</Button>
      {todo.length === 0 && <EmptyState icon="buildings" title={t('ui.building.quiet')}>{t('ui.building.quietDetail')}</EmptyState>}
      <List label={t('ui.building.todo')}>
        {todo.map((task) => <TaskRow key={task.id} {...taskRowProps(task, state.tick)} />)}
      </List>
    </>
  );
}

export const building: WindowDef = {
  id: 'building', title: 'ui.building.title', Title, icon: 'buildings', roof: 'terracotta',
  width: 440, height: 600, start: { x: 1, y: 0 }, Content,
};
