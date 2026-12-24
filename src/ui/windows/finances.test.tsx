import { cleanup, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../contracts/api.ts';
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
    within(window).getByText(t(key)).nextElementSibling!.textContent;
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
    expect(amount('ui.finances.cashNow')).toBe(formatMoney(1_000));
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
    // Bars against the largest amount: gains above the line, losses below it.
    const heights = (side: string) => bars.map((bar) => bar.querySelector<HTMLElement>(`.finances-${side} > span`)!.style.height);
    expect(heights('gain')).toEqual(['100%', '0%', '70%']);
    expect(heights('loss')).toEqual(['0%', '25%', '0%']);
  });
});

describe('selling the company', () => {
  const sell = (window: HTMLElement) => within(window).getByRole('button', { name: t('ui.finances.sell') });

  /** Five buildings and four weeks that average 250, so the company is worth 8 x 250 = 2000. */
  function ready(state: GameState): void {
    const [first] = state.buildings;
    state.buildings = Array.from({ length: 5 }, (_, i) => ({ ...first!, id: `b${i}` }));
    state.weeklyProfitCents = [10_000, 20_000, 30_000, 40_000];
    state.cashCents = 1_000;
  }

  async function withCompany(edit: (state: GameState) => void = () => {}) {
    const game = renderUi({ start: 'busy' });
    game.change((state) => { ready(state); edit(state); });
    const window = await game.open('ui.finances.title');
    return { game, window };
  }

  it('says how many buildings are missing, and does not ask', async () => {
    const { game, window } = await withCompany((state) => { state.buildings = state.buildings.slice(0, 2); });
    expect(window).toHaveTextContent(t('ui.finances.sellMissing', { min: 5, count: 3 }));
    expect(sell(window)).toHaveAttribute('aria-disabled', 'true');
    await game.user.click(sell(window));
    expect(within(document.body).queryByRole('alertdialog')).toBeNull();
    game.change((state) => { state.buildings = Array.from({ length: 4 }, (_, i) => ({ ...state.buildings[0]!, id: `c${i}` })); });
    expect(window).toHaveTextContent(t('ui.finances.sellMissingOne', { min: 5 }));
    expect(game.store.sent).toEqual([]);
  });

  it('asks with the value, the cash carried and what is lost, then sells through the engine', async () => {
    const { game, window } = await withCompany();
    await game.user.click(sell(window));
    const question = () => within(document.body).getByRole('alertdialog');
    expect(question().textContent).toContain(t('ui.finances.value') + formatMoney(200_000));
    expect(question().textContent).toContain(t('ui.finances.carried') + formatMoney(201_000));
    expect(question()).toHaveTextContent(t('ui.finances.sellLoses'));
    await game.user.click(within(question()).getByRole('button', { name: t('ui.cancel') }));
    expect(game.store.sent).toEqual([]);

    await game.user.click(sell(window));
    await game.user.click(within(question()).getByRole('button', { name: t('ui.finances.sellConfirm') }));
    expect(within(document.body).queryByRole('alertdialog')).toBeNull();
    expect(game.store.sent).toEqual([{ type: 'sellCompany' }]);
    const events: GameEvent[] = [];
    game.store.onEvents((batch) => events.push(...batch));
    game.tick();
    expect(events).toContainEqual({ type: 'companySold', valueCents: 200_000 });
    expect(game.store.getState()).toMatchObject({ cashCents: 201_000, phase: 'choosingShop', shops: [] });
  });

  it.each([
    { profits: [], value: 0 },
    { profits: [-10_000, 4_000], value: 0 },
    { profits: [1_000], value: 8_000 },
  ])('values weeks of $profits as $value', async ({ profits, value }) => {
    const { window } = await withCompany((state) => { state.weeklyProfitCents = profits; });
    const amount = within(window).getByText(t('ui.finances.value')).nextElementSibling!;
    expect(amount.textContent).toBe(formatMoney(value));
    cleanup();
  });

  it('cannot be sold while the clock is stopped, and says so', async () => {
    const { game, window } = await withCompany((state) => { state.paused = true; });
    expect(window).toHaveTextContent(t('ui.cannotActNow'));
    await game.user.click(sell(window));
    expect(within(document.body).queryByRole('alertdialog')).toBeNull();
  });

  it.each([
    { why: 'a building is lost', stop: (state: GameState) => { state.buildings.pop(); },
      resume: (state: GameState) => { state.buildings.push({ ...state.buildings[0]!, id: 'won' }); } },
    { why: 'the clock stops', stop: (state: GameState) => { state.paused = true; },
      resume: (state: GameState) => { state.paused = false; } },
  ])('drops the question for good when $why', async ({ stop, resume }) => {
    const { game, window } = await withCompany();
    await game.user.click(sell(window));
    game.change(stop);
    expect(within(document.body).queryByRole('alertdialog')).toBeNull();
    game.change(resume);
    expect(within(document.body).queryByRole('alertdialog')).toBeNull();
  });

  it('says on the button why it cannot be used', async () => {
    const { game, window } = await withCompany((state) => { state.buildings = state.buildings.slice(0, 2); });
    const missing = t('ui.finances.sellMissing', { min: 5, count: 3 });
    expect(sell(window)).toHaveAccessibleDescription(missing);
    game.change(ready);
    expect(sell(window)).not.toHaveAccessibleDescription();
    game.change((state) => { state.paused = true; });
    expect(sell(window)).toHaveAccessibleDescription(t('ui.cannotActNow'));
  });
});
