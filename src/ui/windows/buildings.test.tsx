import { within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { t } from '../../copy/index.ts';
import { buildingNames } from '../../copy/names.ts';
import { renderUi } from '../testing/render.tsx';

vi.mock('../pictures/index.ts', async (original) => ({
  ...await original<object>(),
  BuildingPicture: (props: { id: string; size: string; front: string }) => (
    <span data-testid="picture">{`${props.id} ${props.size} ${props.front}`}</span>
  ),
}));

it('shows each building as it stands on the map: its size, and its door on the side of the road', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.buildings = state.buildings.slice(0, 3);
    const lots = state.town.districts.flatMap((district) => district.lots);
    // The road to the east, to the south and to the west of the lot.
    [[1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], i) => {
      const building = state.buildings[i]!;
      Object.assign(building, { id: `b${i}`, size: (['S', 'M', 'L'] as const)[i], anger: 90 - i });
      const lot = lots.find(({ id }) => id === building.lotId)!;
      lot.access = { x: lot.tile.x + dx!, y: lot.tile.y + dy! };
    });
  });
  const list = within(await game.open('ui.buildings.title'));
  expect(list.getAllByTestId('picture').map(({ textContent }) => textContent)).toEqual(['b0 S r', 'b1 M l', 'b2 L l']);
});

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
