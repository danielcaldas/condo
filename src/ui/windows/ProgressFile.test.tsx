import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AppProgressFiles, NoOpening } from '../../app/progressFiles.ts';
import type { OtherGame, ReadGame } from '../../contracts/view.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { makeSample } from '../../testing/samples.ts';
import { renderUi } from '../testing/render.tsx';

/** Week 3, 2 buildings, 1 employee, 123,45 in cash. */
function otherGame(): OtherGame {
  const state = makeSample('busy');
  state.tick = 14 * 300 + 5;
  state.buildings = state.buildings.slice(0, 2);
  state.workers = state.workers.slice(0, 1);
  state.cashCents = 12_345;
  return { state, learnt: null };
}

async function withFinances({ previous = null as OtherGame | null, why = null as NoOpening | null } = {}) {
  const game = renderUi({ start: 'busy' });
  const whyNot = { now: why };
  Object.assign(game.progress, { whyNotOpen: () => whyNot.now } satisfies Pick<AppProgressFiles, 'whyNotOpen'>);
  game.progress.previous.mockReturnValue(previous);
  game.progress.read.mockResolvedValue({ status: 'ok', game: otherGame() });
  game.progress.open.mockReturnValue(true);
  // Week 6 of 7 days of 300 ticks, 4 buildings, 3 employees.
  game.change((state) => {
    state.tick = 35 * 300 + 5;
    state.buildings = state.buildings.slice(0, 4);
    state.workers = state.workers.slice(0, 3);
    state.cashCents = 987_650;
  });
  const window = await game.open('ui.finances.title');
  const button = (key: Parameters<typeof t>[0]) => within(window).getByRole('button', { name: t(key) });
  const input = window.querySelector<HTMLInputElement>('input[type=file]')!;
  const file = new File(['{}'], 'condo-semana-3.json', { type: 'application/json' });
  /** What a player does: press the button, which opens the chooser of files, and pick one. */
  async function choose() {
    const chooser = vi.spyOn(input, 'click');
    await game.user.click(button('player.progress.open'));
    expect(chooser).toHaveBeenCalled();
    await game.user.upload(input, file);
  }
  return { game, window, button, input, file, choose, whyNot };
}

const question = () => screen.queryByRole('alertdialog');
const rows = () => within(question()!).getAllByRole('row').map((row) => [...row.children].map((cell) => cell.textContent));
const inDialog = (key: Parameters<typeof t>[0]) => within(question()!).getByRole('button', { name: t(key) });
const otherTabSaved = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'condo.save', newValue: '{}' })));

describe('the game in a file', () => {
  it('is saved by one button', async () => {
    const { game, button } = await withFinances();
    await game.user.click(button('player.progress.export'));
    expect(game.progress.exportGame).toHaveBeenCalledTimes(1);
    expect(game.progress.open).not.toHaveBeenCalled();
  });

  it('is shown beside the game being played before anything is opened', async () => {
    const { game, file, choose } = await withFinances();
    await choose();
    expect(game.progress.read).toHaveBeenCalledExactlyOnceWith(file);
    expect(question()).toHaveAccessibleName(t('player.progress.askFile'));
    expect(rows()).toEqual([
      ['', t('player.progress.now'), t('player.progress.file')],
      [t('player.progress.week'), '6', '3'],
      [t('ui.buildings.title'), '4', '2'],
      [t('ui.workers.title'), '3', '1'],
      [t('ui.cash'), formatMoney(987_650), formatMoney(12_345)],
    ]);
    expect(question()).toHaveAccessibleDescription(expect.stringContaining(t('player.progress.kept')));
    expect(question()).not.toHaveTextContent(t('player.progress.replaces'));
    expect(game.progress.open).not.toHaveBeenCalled();
  });

  it('opens what was shown, once, and says so', async () => {
    const { game, window, choose } = await withFinances();
    await choose();
    await game.user.click(inDialog('player.progress.confirmFile'));
    expect(game.progress.open).toHaveBeenCalledExactlyOnceWith(otherGame());
    expect(question()).toBeNull();
    expect(within(window).getByRole('status')).toHaveTextContent(t('player.progress.opened'));
  });

  it.each(['{Escape}', '{Enter}'])('changes nothing on %s, and gives the focus back', async (key) => {
    const { game, window, button, choose } = await withFinances();
    await choose();
    // Enter falls on the first button, which is Cancel.
    await game.user.keyboard(key);
    expect(question()).toBeNull();
    expect(game.progress.open).not.toHaveBeenCalled();
    expect(window).toBeVisible();
    expect(button('player.progress.open')).toHaveFocus();
  });

  it('can be chosen again after that, the very same file', async () => {
    const { game, choose } = await withFinances();
    await choose();
    await game.user.keyboard('{Escape}');
    await choose();
    expect(game.progress.read).toHaveBeenCalledTimes(2);
    expect(question()).not.toBeNull();
  });

  it.each(['corrupt', 'version'] as const)('says what is wrong with a file that cannot be used: %s', async (problem) => {
    const { game, window, choose } = await withFinances();
    game.progress.read.mockResolvedValue({ status: 'broken', problem });
    await choose();
    expect(question()).toBeNull();
    expect(within(window).getByRole('alert')).toHaveTextContent(t(`player.progress.${problem}`));
    // Gone once another file is good.
    game.progress.read.mockResolvedValue({ status: 'ok', game: otherGame() });
    await choose();
    expect(within(window).queryByRole('alert')).toBeNull();
  });

  it('says that nothing changed when the current game could not be kept', async () => {
    const { game, window, choose } = await withFinances();
    game.progress.open.mockReturnValue(false);
    await choose();
    await game.user.click(inDialog('player.progress.confirmFile'));
    expect(within(window).getByRole('alert')).toHaveTextContent(t('player.progress.failed'));
    expect(within(window).queryByRole('status')).toBeNull();
  });
});

describe('the previous game', () => {
  const back = () => screen.queryByRole('button', { name: t('player.progress.back') });

  it('is not offered where there is none, and is after one is opened', async () => {
    const { game, choose } = await withFinances();
    expect(back()).toBeNull();
    await choose();
    game.progress.previous.mockReturnValue(otherGame());
    await game.user.click(inDialog('player.progress.confirmFile'));
    expect(back()).not.toBeNull();
  });

  it('is compared and asked about like a file, and then opened', async () => {
    const { game, button } = await withFinances({ previous: otherGame() });
    await game.user.click(button('player.progress.back'));
    expect(question()).toHaveAccessibleName(t('player.progress.askBack'));
    expect(rows()[0]).toEqual(['', t('player.progress.now'), t('player.progress.previous')]);
    expect(rows()[1]).toEqual([t('player.progress.week'), '6', '3']);
    expect(question()).not.toHaveTextContent(t('player.progress.replaces'));
    await game.user.keyboard('{Escape}');
    expect(game.progress.open).not.toHaveBeenCalled();
    expect(button('player.progress.back')).toHaveFocus();
    await game.user.keyboard('{Enter}{Tab}{Enter}');
    expect(game.progress.open).toHaveBeenCalledExactlyOnceWith(otherGame());
  });

  it('is said to go when a file is about to take its place', async () => {
    const { choose } = await withFinances({ previous: otherGame() });
    await choose();
    expect(question()).toHaveAccessibleDescription(expect.stringContaining(t('player.progress.replaces')));
  });
});

describe('where no other game can be opened', () => {
  it.each([
    ['sample', 'player.progress.offSample'], ['otherTab', 'player.progress.offOtherTab'],
  ] as const)('says why on the buttons, and still saves to a file: %s', async (why, words) => {
    const { game, window, button, input } = await withFinances({ why, previous: otherGame() });
    const chooser = vi.spyOn(input, 'click');
    expect(window).toHaveTextContent(t(words));
    for (const key of ['player.progress.open', 'player.progress.back'] as const) {
      expect(button(key)).toHaveAttribute('aria-disabled', 'true');
      expect(button(key)).toHaveAccessibleDescription(t(words));
      await game.user.click(button(key));
    }
    expect(chooser).not.toHaveBeenCalled();
    expect(question()).toBeNull();
    await game.user.click(button('player.progress.export'));
    expect(game.progress.exportGame).toHaveBeenCalledTimes(1);
  });

  it('notices another tab while the game stands still, and drops the question', async () => {
    const { game, button, choose, whyNot } = await withFinances();
    game.change((state) => { state.paused = true; });
    await choose();
    whyNot.now = 'otherTab';
    otherTabSaved();
    expect(question()).toBeNull();
    expect(button('player.progress.open')).toHaveAttribute('aria-disabled', 'true');
    expect(game.progress.open).not.toHaveBeenCalled();
  });
});

describe('a file that takes its time', () => {
  /** Each read stays pending until the test resolves it, in any order. */
  function slow(game: Awaited<ReturnType<typeof withFinances>>['game']) {
    const reads: ((read: ReadGame) => void)[] = [];
    game.progress.read.mockImplementation(() => new Promise((resolve) => { reads.push(resolve); }));
    return (number: number, read: ReadGame = { status: 'ok', game: otherGame() }) => act(async () => reads[number]!(read));
  }
  /** Another game than `otherGame`, told apart by its week. */
  function laterGame(): ReadGame {
    const game = otherGame();
    game.state.tick = 21 * 300 + 5;
    return { status: 'ok', game };
  }
  const reading = () => screen.queryByText(t('player.progress.reading'));

  it('is said to be read, until it is', async () => {
    const { game, choose } = await withFinances();
    const finish = slow(game);
    expect(reading()).toBeNull();
    await choose();
    expect(reading()).toHaveAttribute('role', 'status');
    expect(question()).toBeNull();
    await finish(0);
    expect(reading()).toBeNull();
    expect(question()).not.toBeNull();
  });

  it('never takes the place of the question about the previous game', async () => {
    const previous = otherGame();
    previous.state.tick = 7 * 300 + 5;
    const { game, button, choose } = await withFinances({ previous });
    const finish = slow(game);
    await choose();
    await game.user.click(button('player.progress.back'));
    expect(reading()).toBeNull();
    await finish(0);
    expect(question()).toHaveAccessibleName(t('player.progress.askBack'));
    expect(rows()[1]).toEqual([t('player.progress.week'), '6', '2']);
    await game.user.keyboard('{Tab}{Enter}');
    expect(game.progress.open).toHaveBeenCalledExactlyOnceWith(previous);
  });

  it.each([['the first ends last', [1, 0]], ['the first ends first', [0, 1]]])(
    'asks only about the file picked last, when %s', async (_, order) => {
      const { game, choose } = await withFinances();
      const finish = slow(game);
      await choose();
      await choose();
      for (const number of order) {
        await finish(number, number === 1 ? laterGame() : undefined);
        // The first one alone asks nothing, and the second is still being read.
        if (number === 0 && order[0] === 0) {
          expect(question()).toBeNull();
          expect(reading()).not.toBeNull();
        }
      }
      expect(rows()[1]).toEqual([t('player.progress.week'), '6', '4']);
      expect(reading()).toBeNull();
    },
  );

  it('says nothing about a broken file that was left behind', async () => {
    const { game, window, choose } = await withFinances();
    const finish = slow(game);
    await choose();
    await choose();
    await finish(1);
    await finish(0, { status: 'broken', problem: 'corrupt' });
    expect(within(window).queryByRole('alert')).toBeNull();
    expect(question()).not.toBeNull();
  });

  it.each(['player.progress.export', 'player.progress.open'] as const)(
    'is forgotten once the player does something else here: %s', async (key) => {
      const { game, button, choose } = await withFinances();
      const finish = slow(game);
      await choose();
      await game.user.click(button(key));
      expect(reading()).toBeNull();
      await finish(0);
      expect(question()).toBeNull();
    },
  );

  it('never asks on top of another question', async () => {
    const { game, button, choose } = await withFinances();
    const finish = slow(game);
    await choose();
    await game.user.click(button('ui.startAgain'));
    await finish(0);
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(question()).toHaveAccessibleName(t('ui.startAgain.question'));
    expect(reading()).toBeNull();
  });

  it('asks nothing after the window is closed, also once it is open again', async () => {
    const { game, choose } = await withFinances();
    const finish = slow(game);
    await choose();
    await game.user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: t('ui.finances.title') })).toBeNull();
    await game.open('ui.finances.title');
    await finish(0);
    expect(question()).toBeNull();
    expect(reading()).toBeNull();
  });
});
