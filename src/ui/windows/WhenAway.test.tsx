import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { renderUi } from '../testing/render.tsx';

it('lets the player change what the game does while they are away', async () => {
  const game = renderUi({ start: 'busy', pausesAway: false });
  const window = await game.open('ui.finances.title');
  const pauses = within(window).getByRole('switch', { name: t('ui.away.pause') });
  expect(pauses).not.toBeChecked();
  await game.user.click(pauses);
  expect(game.setPausesAway.mock.calls).toEqual([[true]]);
  expect(pauses).toBeChecked();
  await game.user.click(pauses);
  expect(game.setPausesAway).toHaveBeenLastCalledWith(false);
  // It is about the player, not the company: the engine never hears of it.
  expect(game.store.sent).toEqual([]);
});
