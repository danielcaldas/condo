import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '../copy/index.ts';
import { buildingNames } from '../copy/names.ts';
import { renderUi } from './testing/render.tsx';

const button = (name: string) => screen.getByRole('button', { name });
const dialog = (name: string) => screen.queryByRole('dialog', { name });

describe('top bar', () => {
  it('shows the cash, the day, the weekday, the week and the reputation', () => {
    const game = renderUi();
    game.change((state) => {
      state.cashCents = 123_450;
      state.tick = 9 * 300;
      state.reputation = 61.5;
    });
    expect(screen.getByRole('region', { name: 'Dinheiro' })).toHaveTextContent('1234,50');
    // Tick 2700 starts the tenth day: the Wednesday of the second week.
    const calendar = screen.getByRole('region', { name: t('ui.calendar') });
    expect(calendar).toHaveTextContent('Dia 10');
    expect(calendar).toHaveTextContent('quarta-feira, semana 2');
    expect(within(screen.getByRole('region', { name: t('ui.reputation') })).getByRole('progressbar'))
      .toHaveAttribute('aria-valuenow', '61');
  });

  it('follows changes made in place, tick by tick', () => {
    const game = renderUi();
    game.change((state) => { state.tick = 299; });
    expect(screen.getByRole('region', { name: t('ui.calendar') })).toHaveTextContent('Dia 1');
    game.tick();
    expect(screen.getByRole('region', { name: t('ui.calendar') })).toHaveTextContent('Dia 2');
  });

  it('adds up what the cash gained and lost until the label has faded', () => {
    const game = renderUi();
    const cash = screen.getByRole('region', { name: 'Dinheiro' });
    game.change((state) => { state.cashCents += 11_500; });
    expect(within(cash).getByText('+115,00 €')).toBeVisible();
    game.change((state) => { state.cashCents -= 20_000; });
    const change = within(cash).getByText('-85,00 €');
    // The name React listens to in jsdom, which has no AnimationEvent.
    fireEvent(change, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(change).not.toBeInTheDocument();
  });
});

describe('pause', () => {
  it('sends its command, says so on screen, and stops everything but looking', async () => {
    const game = renderUi({ start: 'busy' });
    const jobs = await game.open('ui.jobs.title');
    await game.user.click(button('Pausa'));
    expect(game.store.sent).toEqual([{ type: 'setPaused', paused: true }]);
    game.tick();
    expect(screen.getByRole('status')).toHaveTextContent('Em pausa');

    const hire = within(jobs).getAllByRole('button', { name: /^Contratar/ })[0]!;
    expect(hire).toHaveAttribute('aria-disabled', 'true');
    await game.user.click(hire);
    await game.user.click(button('Continuar'));
    expect(game.store.sent).toEqual([{ type: 'setPaused', paused: true }, { type: 'setPaused', paused: false }]);
    game.tick();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(hire).toHaveAttribute('aria-disabled', 'false');
  });

  it('is not offered while the engine would refuse it', async () => {
    const game = renderUi({ start: 'new' });
    await game.user.click(button('Pausa'));
    expect(game.store.sent).toEqual([]);
  });
});

describe('windows', () => {
  const titles = [
    'ui.buildings.title', 'ui.inbox.title', 'ui.workers.title', 'ui.jobs.title', 'ui.proposals.title',
    'ui.finances.title', 'ui.shops.title',
  ] as const;

  it.each(['new', 'early', 'busy'] as const)('opens every program of the computer on the %s game', async (start) => {
    const game = renderUi({ start });
    if (start === 'new') {
      await game.user.click(button('Terreno 1'));
      game.tick();
    }
    for (const title of titles) expect(await game.open(title)).toHaveFocus();
    expect(screen.getAllByRole('dialog')).toHaveLength(7);
    game.tick(3);
  });

  it('gives the focus back to what opened it, whichever way it closes', async () => {
    const game = renderUi();
    await game.open('ui.inbox.title');
    await game.user.keyboard('{Escape}');
    expect(dialog(t('ui.inbox.title'))).toBeNull();
    expect(button(t('ui.inbox.title'))).toHaveFocus();
    await game.open('ui.inbox.title');
    await game.user.click(button('Fechar Caixa de entrada'));
    expect(button(t('ui.inbox.title'))).toHaveFocus();
  });

  it('closes the front window first, then the next, then the computer', async () => {
    const game = renderUi();
    const inbox = await game.open('ui.inbox.title');
    await game.open('ui.shops.title');
    await game.user.click(within(inbox).getByRole('tab', { name: /Emails/ }));
    await game.user.keyboard('{Escape}');
    expect(dialog(t('ui.inbox.title'))).toBeNull();
    expect(dialog(t('ui.shops.title'))).toBeVisible();
    await game.user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await game.user.keyboard('{Escape}');
    expect(button('Computador')).toHaveAttribute('aria-expanded', 'false');
  });

  it('leaves Escape to a field or dialog that uses it', async () => {
    const game = renderUi();
    const inbox = await game.open('ui.inbox.title');
    inbox.addEventListener('keydown', (event) => event.preventDefault());
    await game.user.keyboard('{Escape}');
    expect(inbox).toBeVisible();
  });

  it('moves the focus to the next window when what opened it is gone', async () => {
    const game = renderUi();
    const shops = await game.open('ui.shops.title');
    await game.open('ui.inbox.title');
    await game.user.click(button('Computador'));
    await game.user.click(button('Fechar Caixa de entrada'));
    expect(shops).toHaveFocus();
    await game.user.keyboard('{Escape}');
    expect(button('Computador')).toHaveFocus();
  });

  it('puts the window that gets the focus in front', async () => {
    const game = renderUi();
    const inbox = await game.open('ui.inbox.title');
    const shops = await game.open('ui.shops.title');
    const level = (element: HTMLElement) => Number(element.style.zIndex);
    expect(level(shops)).toBeGreaterThan(level(inbox));
    act(() => within(inbox).getByRole('tab', { selected: true }).focus());
    expect(level(inbox)).toBeGreaterThan(level(shops));
    await game.user.click(within(shops).getByRole('heading', { name: 'Lojas' }));
    expect(level(shops)).toBeGreaterThan(level(inbox));
    act(() => inbox.focus());
    await game.open('ui.shops.title');
    expect(shops).toHaveFocus();
    expect(level(shops)).toBeGreaterThan(level(inbox));
  });

  it('moves by dragging its title and with the arrow keys, and stays there when reopened', async () => {
    const game = renderUi();
    const shops = await game.open('ui.shops.title');
    const [x = 0, y = 0] = shops.style.translate.split(' ').map(parseFloat);
    const title = within(shops).getByRole('heading', { name: 'Lojas' });
    await game.user.pointer([
      { keys: '[MouseLeft>]', target: title, coords: { clientX: 500, clientY: 200 } },
      { target: title, coords: { clientX: 470, clientY: 230 } },
      { keys: '[/MouseLeft]', target: title },
    ]);
    expect(shops.style.translate).toBe(`${x - 30}px ${y + 30}px`);
    act(() => button('Mover Lojas').focus());
    await game.user.keyboard('{ArrowLeft}{ArrowUp}');
    expect(shops.style.translate).toBe(`${x - 54}px ${y + 6}px`);
    await game.user.keyboard('{Escape}');
    expect((await game.open('ui.shops.title')).style.translate).toBe(`${x - 54}px ${y + 6}px`);
  });

  it('keeps its content up to date', async () => {
    const game = renderUi({ start: 'busy' });
    const shops = await game.open('ui.shops.title');
    const before = within(shops).getAllByRole('listitem').length;
    game.change((state) => { state.shops.pop(); });
    expect(within(shops).getAllByRole('listitem')).toHaveLength(before - 1);
  });
});

describe('building window', () => {
  it('opens from the map, follows the selection, and clears it on closing', async () => {
    const game = renderUi({ start: 'busy' });
    const [first, second] = game.store.getState().buildings;
    game.change(() => { first!.nameIndex = 0; second!.nameIndex = 1; });
    game.clickOnMap(first!.id);
    expect(dialog(buildingNames[0]!)).toHaveFocus();
    game.clickOnMap(second!.id);
    expect(dialog(buildingNames[0]!)).toBeNull();
    expect(dialog(buildingNames[1]!)).toBeVisible();
    await game.user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    // Selecting the same one again only works if closing cleared the selection.
    game.clickOnMap(second!.id);
    expect(dialog(buildingNames[1]!)).toBeVisible();
  });

  it('opens from the list, starts a task, and closes when the building is lost', async () => {
    const game = renderUi({ start: 'busy' });
    const list = await game.open('ui.buildings.title');
    const row = within(list).getAllByRole('listitem')[0]!;
    await game.user.click(within(row).getByRole('button'));
    const [, building] = screen.getAllByRole('dialog');
    const start = within(building!).getAllByRole('button', { name: /^Tratar/ })
      .find((each) => each.getAttribute('aria-disabled') === 'false')!;
    await game.user.click(start);
    expect(game.store.sent).toEqual([{ type: 'startTask', taskId: expect.any(String) }]);
    game.change((state) => { state.buildings = []; });
    expect(screen.getAllByRole('dialog')).toEqual([list]);
    expect(list).toHaveTextContent(t('ui.buildings.empty'));
  });
});

describe('first shop', () => {
  it('highlights the three lots, shows each on the map, and opens the chosen one by keyboard', async () => {
    const game = renderUi({ start: 'new' });
    const lots = game.store.getState().town.districts[0]!.lots.filter(({ kind }) => kind === 'shop');
    expect(lots).toHaveLength(3);
    expect(game.highlightLots.mock.lastCall).toEqual([lots.map(({ id }) => id)]);
    expect(screen.queryByRole('button', { name: 'Computador' })).toBeNull();

    await game.user.hover(button('Terreno 3'));
    expect(game.focusOn.mock.lastCall).toEqual([lots[2]!.tile]);
    act(() => button('Terreno 1').focus());
    expect(game.focusOn.mock.lastCall).toEqual([lots[0]!.tile]);
    await game.user.tab();
    expect(game.focusOn.mock.lastCall).toEqual([lots[1]!.tile]);
    await game.user.keyboard('{Enter}');
    expect(game.store.sent).toEqual([{ type: 'chooseFirstShop', lotId: lots[1]!.id }]);

    game.tick();
    expect(game.store.getState().shops.map(({ lotId }) => lotId)).toEqual([lots[1]!.id]);
    expect(screen.queryByRole('region', { name: 'Onde abrimos a loja?' })).toBeNull();
    expect(game.highlightLots.mock.lastCall).toEqual([[]]);
    expect(button('Computador')).toBeVisible();
  });

  it('goes away when the lot is chosen on the map', () => {
    const game = renderUi({ start: 'new' });
    const { id } = game.store.getState().town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!;
    game.store.send({ type: 'chooseFirstShop', lotId: id });
    game.tick();
    expect(game.highlightLots.mock.lastCall).toEqual([[]]);
  });
});

describe('reduced motion', () => {
  afterEach(() => vi.restoreAllMocks());

  it('follows the setting of the system, and its changes', () => {
    let changed = () => {};
    let matches = true;
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      get matches() { return matches && query === '(prefers-reduced-motion: reduce)'; },
      addEventListener: (_: string, listener: () => void) => { changed = listener; },
      removeEventListener: () => {},
    }) as unknown as MediaQueryList);
    renderUi();
    // The style sheet stops all movement under this mark; see clay.css.
    const root = screen.getByRole('banner').parentElement;
    expect(root).toHaveAttribute('data-motion', 'reduced');
    matches = false;
    act(() => changed());
    expect(root).toHaveAttribute('data-motion', 'full');
  });
});
