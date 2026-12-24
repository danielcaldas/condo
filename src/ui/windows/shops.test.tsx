import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GameState, Lot } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { districtNames } from '../../copy/names.ts';
import { lotById } from '../../engine/helpers.ts';
import { renderUi } from '../testing/render.tsx';
import * as choices from './shops.choices.ts';

vi.mock('./shops.choices.ts', { spy: true });

const lot = (id: string, kind: Lot['kind'], x: number): Lot => ({ id, kind, tile: { x, y: 1 }, access: { x, y: 0 } });

/**
 * One straight road. The shop owned is at 0; the buildings at 16, 18 and 1, so 35 tiles to it in all.
 * Free shop lots at 2, 10, 20, 5, 3 and 4. At 5 tiles a second the average walk now is 2.3 s.
 */
function street(state: GameState): void {
  const free = [['at2', 2], ['at10', 10], ['at20', 20], ['at5', 5], ['at3', 3], ['at4', 4]] as const;
  state.town = {
    seed: state.seed,
    districts: [{
      index: 0, type: 'oldQuarter', origin: { x: 0, y: 0 },
      roads: Array.from({ length: 21 }, (_, x) => ({ x, y: 0 })),
      lots: [
        lot('mine', 'shop', 0), ...free.map(([id, x]) => lot(id, 'shop', x)),
        lot('b16', 'building', 16), lot('b18', 'building', 18), lot('b1', 'building', 1),
      ],
    }],
  };
  state.shops = [{ id: 'shop', lotId: 'mine' }];
  state.buildings = ['b16', 'b18', 'b1'].map((lotId, i) => ({ ...state.buildings[i]!, id: lotId, lotId }));
  Object.assign(state, { tasks: [], workers: [], proposals: [], vehicleLevel: 0, cashCents: 500_000 });
  state.player.job = null;
  state.player.movement = null;
}

async function withShops(edit: (state: GameState) => void = () => {}) {
  vi.mocked(choices.shopChoices).mockClear();
  const game = renderUi({ start: 'busy' });
  game.change((state) => { street(state); edit(state); });
  const window = await game.open('ui.shops.title');
  const choose = () => game.user.click(within(window).getByRole('button', { name: t('ui.shops.choose') }));
  const offers = () => within(window.querySelector<HTMLElement>('.shops-next')!).getAllByRole('listitem');
  return { game, window, choose, offers };
}

const walk = (now: string, next: string) => t('ui.shops.walk', { now, next });

describe('the shops owned', () => {
  it('lists each with its district and the way to it on the map, and says the rent', async () => {
    const { game, window } = await withShops();
    expect(window.textContent).toContain(t('ui.shops.rent', { amount: formatMoney(5_000) }));
    const row = within(within(window).getByRole('list', { name: t('ui.shops.title') })).getByRole('listitem');
    expect(row).toHaveTextContent(districtNames[0]!);
    await game.user.click(within(row).getByRole('button', { name: t('ui.shops.number', { number: 1 }) }));
    expect(game.focusOn.mock.calls).toEqual([[{ x: 0, y: 1 }]]);
  });
});

describe('buying a shop', () => {
  it('offers four lots, best first, with how much closer each brings the buildings', async () => {
    const { choose, offers } = await withShops();
    await choose();
    expect(offers()).toHaveLength(4);
    // At 20 the walks are 4, 2 and 1 tiles; at 10, they are 6, 8 and 1.
    expect(offers()[0]!.textContent).toContain(walk('2,3', '0,5'));
    expect(offers()[1]!.textContent).toContain(walk('2,3', '1,0'));
    for (const offer of offers().slice(0, 2)) expect(offer).toHaveTextContent(t('ui.shops.closer', { count: 2 }));
  });

  it('measures the walks when the choice opens, not as the game runs', async () => {
    const { game, choose } = await withShops();
    expect(choices.shopChoices).not.toHaveBeenCalled();
    await choose();
    game.tick(5);
    expect(choices.shopChoices).toHaveBeenCalledTimes(1);
  });

  it('marks the offered lots on the map, and clears them when the choice closes', async () => {
    const { game, window, choose } = await withShops();
    expect(game.highlightLots).not.toHaveBeenCalled();
    await choose();
    const [marked] = game.highlightLots.mock.lastCall!;
    expect(marked).toHaveLength(4);
    expect(marked.slice(0, 2)).toEqual(['at20', 'at10']);
    await game.user.click(within(window).getByRole('button', { name: t('ui.shops.stop') }));
    expect(game.highlightLots.mock.lastCall).toEqual([[]]);

    await choose();
    await game.user.click(screen.getByRole('button', { name: t('ui.closeWindow', { window: t('ui.shops.title') }) }));
    expect(game.highlightLots.mock.lastCall).toEqual([[]]);
  });

  it('leaves out lots already taken', async () => {
    const { game, choose } = await withShops((state) => { state.shops.push({ id: 'other', lotId: 'at20' }); });
    await choose();
    expect(game.highlightLots.mock.lastCall![0]).not.toContain('at20');
  });

  it('asks first, then sends the lot chosen; the lots are unmarked and the price goes up', async () => {
    const { game, window, choose, offers } = await withShops();
    expect(window.textContent).toContain(t('ui.shops.next', { price: formatMoney(150_000) }));
    await choose();
    const buy = () => game.user.click(within(offers()[0]!).getByRole('button', { name: t('ui.shops.openLot', { number: 1 }) }));
    await buy();
    const question = () => screen.getByRole('alertdialog');
    expect(question().textContent).toContain(
      t('ui.shops.questionDetail', { price: formatMoney(150_000), rent: formatMoney(5_000) }),
    );
    await game.user.click(within(question()).getByRole('button', { name: t('ui.cancel') }));
    expect(game.store.sent).toEqual([]);
    await buy();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    await game.user.click(within(question()).getByRole('button', { name: t('ui.shops.confirm') }));
    expect(game.store.sent).toEqual([{ type: 'buyShop', lotId: 'at20' }]);
    game.tick();
    const state = game.store.getState();
    expect(state.shops.map(({ lotId }) => lotById(state, lotId).id)).toEqual(['mine', 'at20']);
    expect(window.textContent).toContain(t('ui.shops.next', { price: formatMoney(270_000) }));
    expect(game.highlightLots.mock.lastCall).toEqual([[]]);
    expect(within(window).queryByRole('list', { name: t('ui.shops.choices') })).toBeNull();
    // The keyboard is not thrown out of the window with the lots.
    expect(window.querySelector('.shops-next')).toContainElement(document.activeElement as HTMLElement);
    // Nor is the window scrolled to it.
    const section = window.querySelector('.shops-next');
    expect(focus.mock.calls.filter((_, i) => focus.mock.contexts[i] === section).map(([first]) => first))
      .toEqual([{ preventScroll: true }]);
    focus.mockRestore();
  });

  it('says how much is missing, and does not ask', async () => {
    const { game, window, choose, offers } = await withShops((state) => { state.cashCents = 149_999; });
    expect(window.textContent).toContain(t('ui.shops.short', { amount: formatMoney(1) }));
    await choose();
    await game.user.click(within(offers()[0]!).getByRole('button', { name: t('ui.shops.openLot', { number: 1 }) }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(game.store.sent).toEqual([]);
  });
});

describe('vehicles', () => {
  const upgrade = () => screen.getByRole('button', { name: t('ui.shops.upgrade') });

  it('shows the level and what the next gives, and sends the upgrade once confirmed', async () => {
    const { game, window } = await withShops();
    expect(window).toHaveTextContent(t('ui.shops.level', { level: 0, max: 2 }));
    expect(window.textContent).toContain(t('ui.shops.nextSpeed', { percent: 25, price: formatMoney(40_000) }));
    await game.user.click(upgrade());
    expect(game.store.sent).toEqual([]);
    await game.user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t('ui.shops.upgradeConfirm') }));
    expect(game.store.sent).toEqual([{ type: 'upgradeVehicles' }]);
    game.tick();
    expect(window).toHaveTextContent(t('ui.shops.level', { level: 1, max: 2 }));
    expect(window).toHaveTextContent(t('ui.shops.speed', { percent: 25 }));
    expect(window.textContent).toContain(t('ui.shops.nextSpeed', { percent: 50, price: formatMoney(90_000) }));
  });

  it('stops at the top level', async () => {
    const { window } = await withShops((state) => { state.vehicleLevel = 2; });
    expect(window).toHaveTextContent(t('ui.shops.speed', { percent: 50 }));
    expect(window).toHaveTextContent(t('ui.shops.topLevel'));
    expect(upgrade()).toHaveAttribute('aria-disabled', 'true');
  });

  it('says how much is missing, and does not ask', async () => {
    const { game, window } = await withShops((state) => { state.cashCents = 39_000; });
    expect(window.textContent).toContain(t('ui.shops.short', { amount: formatMoney(1_000) }));
    await game.user.click(upgrade());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(game.store.sent).toEqual([]);
  });
});

describe('buttons that cannot be used', () => {
  const lotButton = (offer: HTMLElement) =>
    within(offer).getByRole('button', { name: t('ui.shops.openLot', { number: 1 }) });
  const upgrade = () => screen.getByRole('button', { name: t('ui.shops.upgrade') });

  it('do nothing while the clock is stopped, and say so on themselves', async () => {
    const { game, choose, offers } = await withShops((state) => { state.paused = true; });
    await choose();
    for (const button of [lotButton(offers()[0]!), upgrade()]) {
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAccessibleDescription(t('ui.cannotActNow'));
      await game.user.click(button);
      expect(screen.queryByRole('alertdialog')).toBeNull();
    }
    expect(game.store.sent).toEqual([]);
  });

  it('say how much money is missing', async () => {
    const { choose, offers } = await withShops((state) => { state.cashCents = 39_000; });
    await choose();
    expect(lotButton(offers()[0]!)).toHaveAccessibleDescription(t('ui.shops.short', { amount: formatMoney(111_000) }));
    expect(upgrade()).toHaveAccessibleDescription(t('ui.shops.short', { amount: formatMoney(1_000) }));
  });

  it('say that the vehicles are at the top', async () => {
    await withShops((state) => { state.vehicleLevel = 2; });
    expect(upgrade()).toHaveAccessibleDescription(t('ui.shops.topLevel'));
  });
});

describe('the lots on offer', () => {
  it('counts the vehicles in the walk', async () => {
    const { choose, offers } = await withShops((state) => { state.vehicleLevel = 2; });
    await choose();
    // Half as fast again: 7.5 tiles a second instead of 5.
    expect(offers()[0]!.textContent).toContain(walk('1,6', '0,3'));
  });

  it('are shop lots only, however well a building lot would do', async () => {
    const { game, choose } = await withShops((state) => {
      state.town.districts[0]!.lots.push(lot('spare', 'building', 17));
    });
    await choose();
    expect(game.highlightLots.mock.lastCall![0]).not.toContain('spare');
  });

  it('says so when none is left', async () => {
    const { game, window, choose } = await withShops((state) => {
      for (const id of ['at2', 'at10', 'at20', 'at5', 'at3', 'at4']) state.shops.push({ id, lotId: id });
    });
    await choose();
    expect(window).toHaveTextContent(t('ui.shops.noLots'));
    expect(game.highlightLots).not.toHaveBeenCalled();
  });

  it('are forgotten with the company they were measured for', async () => {
    const { game, window, choose } = await withShops();
    await choose();
    game.change((state) => { state.seed += 1; });
    expect(within(window).queryByRole('list', { name: t('ui.shops.choices') })).toBeNull();
  });

  it('keeps listing the shops when one is in a district opened while playing', async () => {
    const { game, window } = await withShops();
    game.change((state) => {
      // Pushed in place, as the engine does.
      state.town.districts.push({ ...state.town.districts[0]!, index: 1, lots: [lot('far', 'shop', 1)] });
      state.shops.push({ id: 'second', lotId: 'far' });
    });
    expect(within(window).getByRole('list', { name: t('ui.shops.title') })).toHaveTextContent(districtNames[1]!);
  });
});
