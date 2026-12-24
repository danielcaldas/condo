import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { formatMoney, t } from '../../copy/index.ts';
import { lotById } from '../../engine/helpers.ts';
import { renderUi } from '../testing/render.tsx';

it('shows the contract and anger, and finds the building on the map', async () => {
  const game = renderUi({ start: 'busy' });
  const state = game.store.getState();
  const building = state.buildings[0]!;
  game.change(() => { building.anger = 42; building.weeklyFeeCents = 12_300; });
  game.clickOnMap(building.id);
  const shown = screen.getByRole('dialog');
  expect(within(shown).getByRole('progressbar', { name: t('ui.building.anger') })).toHaveAttribute('aria-valuenow', '42');
  expect(shown.textContent).toContain(formatMoney(12_300));
  await game.user.click(within(shown).getByRole('button', { name: t('ui.building.show') }));
  expect(game.focusOn.mock.calls).toEqual([[lotById(state, building.lotId).tile]]);
});
