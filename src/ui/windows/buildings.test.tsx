import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { buildingNames } from '../../copy/names.ts';
import { renderUi } from '../testing/render.tsx';

it('lists the angriest building first, with what is late', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.buildings = state.buildings.slice(0, 3);
    state.buildings.forEach((building, i) => { building.nameIndex = i; building.anger = [10, 90, 50][i]!; });
    state.tasks = state.tasks.slice(0, 2).map((task) => ({ ...task, buildingId: state.buildings[1]!.id, dueTick: state.tick }));
  });
  const rows = within(await game.open('ui.buildings.title')).getAllByRole('listitem');
  expect(rows.map((row) => within(row).getByRole('button').textContent)).toEqual([1, 2, 0].map((i) => buildingNames[i]));
  expect(rows[0]).toHaveTextContent(t('ui.buildings.late', { count: 2 }));
});
