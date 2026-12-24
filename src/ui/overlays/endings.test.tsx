import { act, fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { t } from '../../copy/index.ts';
import { makeMeeting } from '../../testing/samples.ts';
import { renderUi } from '../testing/render.tsx';

const button = (name: string) => screen.getByRole('button', { name });
const text = (element: HTMLElement) => element.textContent!.replaceAll(/\s/g, ' ');

/** Broke, and the only building is about to be lost for a meeting nobody went to. */
function lastDay() {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    const called = state.tasks.find(({ kind }) => kind === 'meeting')!;
    state.buildings = state.buildings.filter(({ id }) => id === called.buildingId);
    state.tasks = [called];
    state.workers = [];
    state.proposals = [];
    state.tick = 41 * 300 + 7;
    called.dueTick = state.tick;
    state.cashCents = -12_350;
    state.reputation = 32.5;
  });
  return game;
}

it('says how the company ended, with the facts, once the engine calls it over', () => {
  const game = lastDay();
  game.tick();
  expect(game.store.getState().phase).toBe('gameOver');
  const over = screen.getByRole('dialog', { name: 'Fim da linha' });
  expect(over).toHaveAccessibleDescription(/nem dinheiro para esperar/);
  // Tick 12307 is in the forty-second day; 15 of reputation went with the building.
  expect(text(over)).toContain('Dia 42');
  expect(text(over)).toContain('-123,50 €');
  expect(text(over)).toContain(`${t('ui.reputation')}17`);
});

it('starts again only when asked to, and closes the windows of the old company', async () => {
  const game = lastDay();
  await game.open('ui.inbox.title');
  game.tick();
  expect(screen.getByRole('dialog', { name: 'Fim da linha' })).toHaveFocus();
  await game.user.keyboard('{Enter}{Escape}');
  expect(game.onNewGame).not.toHaveBeenCalled();
  await game.user.tab();
  await game.user.keyboard('{Enter}');
  expect(game.onNewGame).toHaveBeenCalledTimes(1);
  act(() => game.store.load('new'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Terreno 1' })).toHaveFocus();
});

it('waits for the result of the meeting that ended it', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  try {
    const start = makeMeeting();
    start.buildings = start.buildings.filter(({ id }) => id === start.meeting!.buildingId);
    start.proposals = [];
    start.cashCents = 0;
    const game = renderUi({ start });
    for (let i = 0; i < 3; i += 1) {
      fireEvent.keyDown(document.activeElement!, { key: '4' });
      game.tick();
      if (i < 2) act(() => vi.advanceTimersByTime(3000));
    }
    expect(game.store.getState().phase).toBe('gameOver');
    expect(screen.getAllByRole('dialog')).toEqual([screen.getByRole('dialog', { name: 'Assembleia perdida' })]);
    act(() => vi.advanceTimersByTime(8000));
    expect(screen.getAllByRole('dialog')).toEqual([screen.getByRole('dialog', { name: 'Fim da linha' })]);
    expect(screen.getByRole('dialog')).toHaveFocus();
  } finally {
    vi.useRealTimers();
  }
});

it('shows what the sale brought and what is carried over, then leads to the first shop', async () => {
  const game = renderUi({ start: 'busy' });
  const finances = await game.open('ui.finances.title');
  game.change((state) => {
    state.weeklyProfitCents = [100_000, 200_000];
    state.cashCents = 30_000;
  });
  // Eight times the average week of 1500 euros, on top of the 300 in cash.
  game.store.send({ type: 'sellCompany' });
  game.tick();
  expect(game.store.getState().phase).toBe('choosingShop');
  const sold = screen.getByRole('dialog', { name: 'Empresa vendida!' });
  expect(text(sold)).toMatch(/Valor da venda12 ?000,00 €/);
  expect(text(sold)).toMatch(/Dinheiro para recome.ar12 ?300,00 €/);
  expect(sold).toHaveFocus();

  await game.user.click(button(t('ui.ending.sold.goOn')));
  expect(sold).not.toBeInTheDocument();
  expect(finances).not.toBeInTheDocument();
  expect(button('Terreno 1')).toHaveFocus();
  await game.user.keyboard('{Enter}');
  expect(game.store.sent.at(-1)).toMatchObject({ type: 'chooseFirstShop' });
});
