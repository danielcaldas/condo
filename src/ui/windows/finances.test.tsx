import { expect, it } from 'vitest';
import { formatMoney } from '../../copy/index.ts';
import { makeWorker } from '../../testing/make.ts';
import { renderUi } from '../testing/render.tsx';

it('sums up a normal week', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.buildings = state.buildings.slice(0, 2);
    state.buildings.forEach((building, i) => { building.weeklyFeeCents = [11_500, 23_000][i]!; });
    state.workers = [makeWorker({ stars: { office: 1, cleaning: 0, maintenance: 1 } })];
    state.shops = state.shops.slice(0, 1);
  });
  const { textContent } = await game.open('ui.finances.title');
  // Fees 345, a wage of 60 + 2 x 30, and 50 of rent.
  for (const cents of [34_500, -12_000, -5_000, 17_500]) expect(textContent).toContain(formatMoney(cents));
});
