import { cleanup, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GameState } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { makeWorker } from '../../testing/make.ts';
import { renderUi } from '../testing/render.tsx';

/**
 * A Wednesday of the second week: fees of 115 + 230, a worker of 2 stars paid 120 and called in for
 * Saturday, a commission of 80 already in cash, 36 of weekend pay already owed, one shop.
 */
function week(state: GameState): void {
  state.tick = 9 * 300 + 10;
  state.buildings = state.buildings.slice(0, 2);
  state.buildings.forEach((building, i) => { building.weeklyFeeCents = [11_500, 23_000][i]!; });
  state.workers = [makeWorker({ stars: { office: 1, cleaning: 0, maintenance: 1 }, weekend: { sat: true, sun: false } })];
  state.shops = state.shops.slice(0, 1);
  state.weekCommissionCents = 8_000;
  state.overtimeCents = 3_000;
  state.cashCents = 1_000;
  state.weeklyProfitCents = [];
}

async function withFinances(edit: (state: GameState) => void = () => {}) {
  const game = renderUi({ start: 'busy' });
  game.change((state) => { week(state); edit(state); });
  const window = await game.open('ui.finances.title');
  const amount = (key: Parameters<typeof t>[0]) =>
    within(window).getByText(t(key), { selector: 'dt' }).nextElementSibling!.textContent;
  return { game, window, amount };
}

describe('the week so far and what Sunday brings', () => {
  it('adds up fees, commissions, wages, weekends and rent, and the cash after it', async () => {
    const { window, amount } = await withFinances();
    expect(window).toHaveTextContent(t('ui.finances.week', { week: 2 }));
    expect(amount('ui.finances.fees')).toBe(formatMoney(34_500));
    expect(amount('ui.finances.commissions')).toBe(formatMoney(8_000));
    expect(amount('ui.finances.wages')).toBe(formatMoney(-12_000));
    // 30 owed, and Saturday still to come: 1.5 times a fifth of 120.
    expect(amount('ui.finances.weekend')).toBe(formatMoney(-6_600));
    expect(window.textContent).toContain(
      t('ui.finances.weekendDetail', { owed: formatMoney(3_000), planned: formatMoney(3_600) }),
    );
    expect(amount('ui.finances.rent')).toBe(formatMoney(-5_000));
    // 345 + 80 - 120 - 66 - 50.
    expect(amount('ui.finances.result')).toBe(formatMoney(18_900));
    // The commission is in cash already: 10 + 345 - 120 - 66 - 50.
    expect(amount('ui.finances.cashAfter')).toBe(formatMoney(11_900));
    expect(window).toHaveTextContent(t('ui.finances.investments'));
  });

  it.each([
    // The day of the week, and the weekend days still to be owed for someone called in on both.
    { weekday: 4, planned: -10_200 },
    { weekday: 5, planned: -6_600 },
    { weekday: 6, planned: -3_000 },
  ])('counts a weekend day once, on day $weekday of the week', async ({ weekday, planned }) => {
    const { amount } = await withFinances((state) => {
      state.tick = (7 + weekday) * 300;
      state.workers[0]!.weekend = { sat: true, sun: true };
    });
    expect(amount('ui.finances.weekend')).toBe(formatMoney(planned));
  });

  it('warns in words when Sunday leaves less than nothing, and not at zero', async () => {
    // With no commission or weekend: 345 of fees against 170 of wages and rent.
    const { game, window, amount } = await withFinances((state) => {
      state.overtimeCents = 0;
      state.workers[0]!.weekend = { sat: false, sun: false };
      state.buildings = [];
      state.cashCents = 17_000;
    });
    expect(amount('ui.finances.cashAfter')).toBe(formatMoney(0));
    expect(within(window).queryByRole('alert')).toBeNull();
    game.change((state) => { state.cashCents = 16_999; });
    expect(within(window).getByRole('alert')).toHaveTextContent(t('ui.finances.danger'));
    // Nobody left to lose.
    game.change((state) => { state.workers = []; state.cashCents = 4_999; });
    expect(within(window).getByRole('alert').textContent).toBe(t('ui.finances.dangerAlone'));
  });
});

describe('the last weeks', () => {
  it('shows each result with its week, the oldest first, losses included', async () => {
    const { game, window } = await withFinances();
    expect(window).toHaveTextContent(t('ui.finances.noHistory'));
    game.change((state) => { state.weeklyProfitCents = [10_000, -2_500, 7_000]; });
    const bars = within(within(window).getByRole('list', { name: t('ui.finances.history') })).getAllByRole('listitem');
    expect(bars.map((bar) => bar.textContent)).toEqual([
      formatMoney(10_000) + t('ui.finances.weeksAgo', { count: 3 }),
      formatMoney(-2_500) + t('ui.finances.weeksAgo', { count: 2 }),
      formatMoney(7_000) + t('ui.finances.lastWeek'),
    ]);
  });
});
