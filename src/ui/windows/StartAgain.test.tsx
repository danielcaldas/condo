import { act, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatMoney, t } from '../../copy/index.ts';
import { renderUi } from '../testing/render.tsx';

const NAME = t('ui.startAgain');
const question = () => screen.queryByRole('alertdialog', { name: t('ui.startAgain.question') });
const player = () => screen.getByRole('region', { name: t('ui.player') });
const offer = () => within(player()).queryByRole('button', { name: NAME });

type Game = ReturnType<typeof renderUi>;
const free = ({ change }: Game) => change((state) => Object.assign(state.player, { job: null, movement: null }));

describe('starting again from the finances', () => {
  it('is asked first, says what is lost, and is done with the keyboard alone', async () => {
    const game = renderUi({ start: 'busy' });
    // Exactly what is there: 4 buildings, 3 people, 2 shops.
    game.change((state) => {
      state.buildings = state.buildings.slice(0, 4);
      state.workers = state.workers.slice(0, 3);
      state.shops = state.shops.slice(0, 2);
      state.cashCents = 987_650;
      state.reputation = 41.7;
    });
    const window = await game.open('ui.finances.title');
    act(() => within(window).getByRole('button', { name: NAME }).focus());
    await game.user.keyboard('{Enter}');
    const facts = [...question()!.querySelectorAll('.clay-facts > *')].map(({ textContent }) => textContent);
    expect(facts).toEqual([
      t('ui.buildings.title'), '4', t('ui.workers.title'), '3', t('ui.shops.title'), '2', t('ui.reputation'), '41', t('ui.cash'), formatMoney(987_650),
    ]);
    expect(question()).toHaveAccessibleDescription(expect.stringContaining(t('ui.startAgain.forGood')));

    // The first button leaves everything as it is, and Escape as well.
    await game.user.keyboard('{Enter}');
    expect(question()).toBeNull();
    await game.user.keyboard('{Enter}{Escape}');
    expect(question()).toBeNull();
    expect(window).toBeVisible();
    expect(game.onNewGame).not.toHaveBeenCalled();

    await game.user.keyboard('{Enter}{Tab}{Enter}');
    expect(game.onNewGame).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
    // It is no command: the engine never hears of it.
    expect(game.store.sent).toEqual([]);
  });

  it('works while the game is paused', async () => {
    const game = renderUi({ start: 'busy' });
    game.change((state) => { state.paused = true; });
    const window = await game.open('ui.finances.title');
    await game.user.click(within(window).getByRole('button', { name: NAME }));
    await game.user.click(within(question()!).getByRole('button', { name: t('ui.startAgain.confirm') }));
    expect(game.onNewGame).toHaveBeenCalledTimes(1);
  });

  it('does not go on asking once the company is over anyway', async () => {
    const game = renderUi({ start: 'busy' });
    const window = await game.open('ui.finances.title');
    await game.user.click(within(window).getByRole('button', { name: NAME }));
    game.change((state) => { state.phase = 'gameOver'; });
    expect(question()).toBeNull();
    expect(screen.getByRole('dialog', { name: t('ui.ending.over') })).toBeVisible();
  });
});

describe('a company without buildings', () => {
  it('is offered a new start in plain sight, until it wins a building', async () => {
    const game = renderUi({ start: 'early' });
    free(game);
    expect(offer()).toBeNull();
    const { buildings } = game.store.getState();
    game.change((state) => { state.buildings = []; });
    expect(player()).toHaveTextContent(t('ui.startAgain.homeless'));
    await game.user.click(offer()!);
    expect(question()).toBeVisible();
    await game.user.click(within(question()!).getByRole('button', { name: t('ui.cancel') }));
    expect(game.onNewGame).not.toHaveBeenCalled();
    await game.user.click(offer()!);
    await game.user.click(within(question()!).getByRole('button', { name: t('ui.startAgain.confirm') }));
    expect(game.onNewGame).toHaveBeenCalledTimes(1);

    game.change((state) => { state.buildings = buildings; });
    expect(offer()).toBeNull();
    expect(player()).toHaveTextContent(t('ui.player.idle'));
  });
});
