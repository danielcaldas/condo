import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { formatMoney, t } from '../../copy/index.ts';
import { lotById } from '../../engine/helpers.ts';
import { renderUi } from '../testing/render.tsx';

it('shows the shops on the map and the price of the next one', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => { state.shops = state.shops.slice(0, 1); });
  const shops = await game.open('ui.shops.title');
  await game.user.click(within(shops).getByRole('button', { name: t('ui.shops.number', { number: 1 }) }));
  const state = game.store.getState();
  expect(game.focusOn.mock.calls).toEqual([[lotById(state, state.shops[0]!.lotId).tile]]);
  expect(shops.textContent).toContain(formatMoney(150_000));
});
