import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '../copy/index.ts';
import { buildingNames } from '../copy/names.ts';
import { ConfirmDialog } from './clay/index.ts';
import { windows } from './windows/index.ts';
import { createBaseState } from '../engine/helpers.ts';
import { makeTask, makeWorker } from '../testing/make.ts';
import { makeMeeting } from '../testing/samples.ts';
import { GameUi } from './index.ts';
import { createFakeStore } from './testing/fakeStore.ts';
import { fakeProgress, renderUi } from './testing/render.tsx';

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

  it.each([
    ['during a meeting', makeMeeting],
    ['after the end', () => ({ ...makeMeeting(), meeting: null, phase: 'gameOver' as const })],
  ])('and every command are refused %s', async (_, state) => {
    const game = renderUi({ start: state() });
    const jobs = await game.open('ui.jobs.title');
    await game.user.click(within(jobs).getAllByRole('button', { name: /^Contratar/ })[0]!);
    await game.user.click(button('Pausa'));
    expect(game.store.sent).toEqual([]);
  });

  it('is not offered while the engine would refuse it', async () => {
    const game = renderUi({ start: 'new' });
    await game.user.click(button('Pausa'));
    expect(game.store.sent).toEqual([]);
  });
});

describe('going faster', () => {
  /** Nothing to do. */
  const idle = () => {
    const game = renderUi();
    game.change((state) => {
      Object.assign(state, { tasks: [], workers: [] });
      Object.assign(state.player, { job: null, movement: null });
    });
    return game;
  };
  const faster = () => button(t('ui.fast'));

  it('is one click, shows that it is on, and is ended by another', async () => {
    const game = idle();
    expect(faster()).toHaveAttribute('aria-pressed', 'false');
    expect(faster()).toHaveAccessibleDescription(t('ui.fast.ready', { times: 5 }));
    await game.user.click(faster());
    expect(game.store.isFast()).toBe(true);
    expect(faster()).toHaveAttribute('aria-pressed', 'true');
    expect(faster()).toHaveAccessibleDescription(t('ui.fast.on'));
    expect(screen.getByRole('status')).toHaveTextContent(t('ui.fast.on'));
    await game.user.click(faster());
    expect(game.store.isFast()).toBe(false);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    // It is no command of the game.
    expect(game.store.sent).toEqual([]);
  });

  it('has a key, written on it', async () => {
    const game = idle();
    expect(faster()).toHaveTextContent(/A$/);
    expect(faster()).toHaveAttribute('aria-keyshortcuts', 'A');
    await game.user.keyboard('a');
    expect(game.store.isFast()).toBe(true);
    await game.user.keyboard('A');
    expect(game.store.isFast()).toBe(false);
    // Held down it is one press.
    await game.user.keyboard('{a>4/}');
    expect(game.store.isFast()).toBe(true);
  });

  it('leaves the key to text fields, dialogs and the browser', async () => {
    const game = idle();
    await game.user.keyboard('{Control>}a{/Control}{Meta>}a{/Meta}{Alt>}a{/Alt}');
    expect(game.store.isFast()).toBe(false);
    const { unmount } = render(<input aria-label="field" />);
    await game.user.type(screen.getByRole('textbox', { name: 'field' }), 'a');
    expect(game.store.isFast()).toBe(false);
    unmount();
    render(<div aria-modal="true" role="dialog"><button type="button">inside</button></div>);
    await game.user.keyboard('a');
    expect(game.store.isFast()).toBe(false);
  });

  it('says in words why it cannot be used, and stays in reach', async () => {
    const game = idle();
    game.change((state) => { state.tasks = [makeTask({ kind: 'bill', buildingId: state.buildings[0]!.id })]; });
    expect(faster()).toHaveAttribute('aria-disabled', 'true');
    expect(faster()).toHaveAccessibleDescription(t('ui.fast.work'));
    expect(within(faster()).getByText(t('ui.fast.work'))).toBeVisible();
    await game.user.click(faster());
    await game.user.keyboard('a');
    expect(game.store.isFast()).toBe(false);
    faster().focus();
    expect(faster()).toHaveFocus();
    game.change((state) => {
      Object.assign(state, { tasks: [], workers: [makeWorker()], tick: 6 * 300, cashCents: -100_000 });
    });
    expect(faster()).toHaveAccessibleDescription(t('ui.fast.wages'));
  });

  it('gives its place to the sign of the pause, and says that the clock is stopped before the first shop', () => {
    const game = idle();
    game.change((state) => { state.paused = true; });
    expect(screen.queryByRole('button', { name: t('ui.fast') })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Em pausa');
    game.change((state) => Object.assign(state, { paused: false, phase: 'choosingShop' }));
    expect(faster()).toHaveAccessibleDescription(t('ui.fast.stopped'));
  });

  it('still has one key after a pause, and none during it', async () => {
    const game = idle();
    game.change((state) => { state.paused = true; });
    const setFast = vi.spyOn(game.store, 'setFast');
    await game.user.keyboard('a');
    expect(setFast).not.toHaveBeenCalled();
    game.change((state) => { state.paused = false; });
    await game.user.keyboard('a');
    expect(setFast).toHaveBeenCalledTimes(1);
    expect(game.store.isFast()).toBe(true);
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

  it('says which programs are open, and how much waits in them', async () => {
    const game = renderUi({ start: 'busy' });
    await game.open('ui.inbox.title');
    expect(button(t('ui.inbox.title'))).toHaveAttribute('aria-pressed', 'true');
    expect(button(t('ui.shops.title'))).toHaveAttribute('aria-pressed', 'false');
    game.change((state) => { state.tasks = state.tasks.filter(({ kind }) => kind === 'bill').slice(0, 3); });
    expect(button(t('ui.inbox.title'))).toHaveAccessibleDescription('3');
    game.change((state) => { state.tasks = []; });
    expect(button(t('ui.inbox.title'))).not.toHaveAccessibleDescription();
  });

  it('can all be seen in the computer and brought forward from there, the building as well', async () => {
    const game = renderUi({ start: 'busy' });
    await game.open('ui.inbox.title');
    const programs = within(screen.getByRole('navigation'));
    const inFront = () => programs.getAllByRole('button').filter((each) => each.getAttribute('aria-current') === 'true').map(({ textContent }) => textContent);
    const others = programs.getAllByRole('button').map(({ textContent }) => textContent);
    expect(inFront()).toEqual([t('ui.inbox.title')]);

    const [building] = game.store.getState().buildings;
    game.change(() => { building!.nameIndex = 0; });
    game.clickOnMap(building!.id);
    // At the end, so that no other program moves.
    expect(programs.getAllByRole('button').map(({ textContent }) => textContent)).toEqual([...others, buildingNames[0]]);
    expect(inFront()).toEqual([buildingNames[0]]);

    await game.user.click(programs.getByRole('button', { name: t('ui.inbox.title') }));
    expect(inFront()).toEqual([t('ui.inbox.title')]);
    await game.user.click(programs.getByRole('button', { name: buildingNames[0]! }));
    expect(inFront()).toEqual([buildingNames[0]]);
    expect(dialog(buildingNames[0]!)).toHaveFocus();
    await game.user.keyboard('{Escape}');
    expect(programs.queryByRole('button', { name: buildingNames[0]! })).toBeNull();
    expect(dialog(t('ui.inbox.title'))).toHaveFocus();
  });

  it('keep the place of the keyboard when the building leaves the computer', async () => {
    const game = renderUi({ start: 'busy' });
    await game.user.click(button('Computador'));
    const [building] = game.store.getState().buildings;
    game.change(() => { building!.nameIndex = 0; });
    game.clickOnMap(building!.id);
    act(() => within(screen.getByRole('navigation')).getByRole('button', { name: buildingNames[0]! }).focus());
    await game.user.keyboard('{Escape}');
    expect(dialog(buildingNames[0]!)).toBeNull();
    expect(button('Computador')).toHaveFocus();
  });

  it('follow a slow hand all the way', async () => {
    const game = renderUi();
    const shops = await game.open('ui.shops.title');
    const [x = 0, y = 0] = shops.style.translate.split(' ').map(parseFloat);
    const title = within(shops).getByRole('heading', { name: 'Lojas' });
    await game.user.pointer([
      { keys: '[MouseLeft>]', target: title, coords: { clientX: 500, clientY: 200 } },
      ...[498, 496, 494, 492, 491].map((clientX) => ({ target: title, coords: { clientX, clientY: 200 } })),
      { keys: '[/MouseLeft]', target: title },
    ]);
    expect(shops.style.translate).toBe(`${x - 9}px ${y}px`);
  });

  it('are not moved by a hand that shakes during a click on the title', async () => {
    const game = renderUi();
    const shops = await game.open('ui.shops.title');
    const before = shops.style.translate;
    const title = within(shops).getByRole('heading', { name: 'Lojas' });
    await game.user.pointer([
      { keys: '[MouseLeft>]', target: title, coords: { clientX: 500, clientY: 200 } },
      { target: title, coords: { clientX: 502, clientY: 199 } },
      { keys: '[/MouseLeft]', target: title },
    ]);
    expect(shops.style.translate).toBe(before);
  });

  it('puts the focus on the computer when Escape switches it off from inside', async () => {
    const game = renderUi();
    await game.user.click(button('Computador'));
    act(() => button(t('ui.shops.title')).focus());
    await game.user.keyboard('{Escape}');
    expect(button('Computador')).toHaveAttribute('aria-expanded', 'false');
    expect(button('Computador')).toHaveFocus();
  });

  it('stay open but cannot be used during a meeting', async () => {
    const game = renderUi({ start: 'busy' });
    const inbox = await game.open('ui.inbox.title');
    game.change((state) => { state.meeting = { buildingId: state.buildings[0]!.id, complaints: [], current: 0, score: 0 }; });
    expect(inbox.closest('[inert]')).not.toBeNull();
    await game.user.keyboard('{Escape}');
    expect(inbox).toBeInTheDocument();
    game.change((state) => { state.meeting = null; });
    expect(inbox.closest('[inert]')).toBeNull();
    await game.user.keyboard('{Escape}');
    expect(inbox).not.toBeInTheDocument();
  });

  it('take their open question away during a meeting, and ask again after it', async () => {
    // No window asks for confirmation yet, so one is lent to the finances.
    const finances = windows.find(({ id }) => id === 'finances')!;
    const onConfirm = vi.fn();
    const before = finances.Content;
    finances.Content = () => {
      const [asking, setAsking] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setAsking(true)}>Sell</button>
          {asking && <ConfirmDialog title="Sure?" confirm="Yes" onConfirm={onConfirm} onCancel={() => setAsking(false)}>For ever.</ConfirmDialog>}
        </>
      );
    };
    try {
      const game = renderUi({ start: 'busy' });
      await game.open('ui.finances.title');
      await game.user.click(button('Sell'));
      game.change((state) => { state.meeting = { buildingId: state.buildings[0]!.id, complaints: [], current: 0, score: 0 }; });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      // A browser takes the focus out of what becomes inert; jsdom does not.
      act(() => button('Sell').blur());
      game.change((state) => { state.meeting = null; });
      expect(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
      await game.user.keyboard('{Escape}');
      expect(button('Sell')).toHaveFocus();
    } finally {
      finances.Content = before;
    }
  });

  it('come back into view when the browser gets smaller', async () => {
    const before = { innerWidth: window.innerWidth, innerHeight: window.innerHeight };
    const resize = (innerWidth: number, innerHeight: number) => act(() => {
      Object.assign(window, { innerWidth, innerHeight });
      window.dispatchEvent(new Event('resize'));
    });
    try {
      const game = renderUi();
      resize(1920, 1080);
      const jobs = await game.open('ui.jobs.title');
      act(() => button('Mover Bolsa de emprego').focus());
      await game.user.keyboard('{ArrowRight>40/}{ArrowDown>40/}');
      // 940 wide; 180 stay free above the 168 of the computer and the notices.
      expect(jobs.style.translate).toBe('980px 732px');
      resize(1280, 720);
      expect(jobs.style.translate).toBe('340px 372px');
      expect(jobs.style.maxHeight).toBe('180px');
    } finally {
      resize(before.innerWidth, before.innerHeight);
    }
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
      { target: title, coords: { clientX: 100, clientY: 500 } },
    ]);
    expect(shops.style.translate).toBe(`${x - 30}px ${y + 30}px`);
    const grip = button('Mover Lojas');
    await game.user.pointer([
      { keys: '[MouseLeft>]', target: grip, coords: { clientX: 500, clientY: 200 } },
      { target: grip, coords: { clientX: 510, clientY: 210 } },
      { target: grip, coords: { clientX: 500, clientY: 200 } },
      { target: grip, coords: { clientX: 490, clientY: 200 } },
      { keys: '[/MouseLeft]', target: grip },
    ]);
    expect(shops.style.translate).toBe(`${x - 40}px ${y + 30}px`);
    act(() => grip.focus());
    await game.user.keyboard('{ArrowLeft}{ArrowUp}');
    expect(shops.style.translate).toBe(`${x - 64}px ${y + 6}px`);
    await game.user.keyboard('{Escape}');
    expect((await game.open('ui.shops.title')).style.translate).toBe(`${x - 64}px ${y + 6}px`);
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

  it('gives the focus back to the row of the building it shows, not of the one before', async () => {
    const game = renderUi({ start: 'busy' });
    const list = await game.open('ui.buildings.title');
    const rows = within(list).getAllByRole('listitem').map((row) => within(row).getByRole('button'));
    for (const row of rows.slice(0, 2)) {
      act(() => row.focus());
      await game.user.keyboard('{Enter}');
    }
    await game.user.keyboard('{Escape}');
    expect(rows[1]).toHaveFocus();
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

it('leaves the focus alone when a window closes by itself', async () => {
  const game = renderUi({ start: 'busy' });
  game.clickOnMap(game.store.getState().buildings[0]!.id);
  const inbox = await game.open('ui.inbox.title');
  const tab = within(inbox).getByRole('tab', { selected: true });
  act(() => tab.focus());
  game.change((state) => { state.buildings = []; });
  expect(screen.getAllByRole('dialog')).toEqual([inbox]);
  expect(tab).toHaveFocus();
});

describe('first shop', () => {
  /** One straight road, with the shop lots at 0, 8 and 20 and building lots at 4 (the first building) and 12. */
  function straightTown() {
    const state = createBaseState(1);
    const lot = (id: string, kind: 'shop' | 'building', x: number) => ({ id, kind, tile: { x, y: 1 }, access: { x, y: 0 } });
    state.town = {
      seed: 1,
      districts: [{
        index: 0, type: 'oldQuarter', origin: { x: 0, y: 0 }, roads: Array.from({ length: 24 }, (_, x) => ({ x, y: 0 })),
        lots: [lot('a', 'shop', 0), lot('b', 'shop', 8), lot('c', 'shop', 20), lot('home', 'building', 4), lot('free', 'building', 12)],
      }],
    };
    state.buildings[0]!.lotId = 'home';
    return state;
  }

  it('says how long the walks take, at 5 tiles a second', () => {
    renderUi({ start: straightTown() });
    const times = (lot: string) => button(lot).textContent!.match(/\d+,\d/g);
    expect(times('Terreno 1')).toEqual(['0,8', '1,6']);
    expect(times('Terreno 2')).toEqual(['0,8', '0,8']);
    expect(times('Terreno 3')).toEqual(['3,2', '2,4']);
  });

  it('shows the whole pin in the sketch of a lot, in the furthest corners as well', () => {
    const state = straightTown();
    const corners = [{ x: 1, y: 1 }, { x: 1, y: 23 }, { x: 23, y: 1 }];
    corners.forEach((tile, i) => { state.town.districts[0]!.lots[i]!.tile = tile; });
    renderUi({ start: state });
    const sketches = [...document.querySelectorAll('.sketch')];
    expect(sketches).toHaveLength(3);
    for (const sketch of sketches) {
      const [left, top, width] = sketch.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number];
      const [x, y] = sketch.querySelector('.sketch-pin')!.getAttribute('d')!.match(/^M(\S+) (\S+?)q/)!.slice(1).map(Number) as [number, number];
      // From its tip the pin goes 15.5 up and 5.5 to each side, and its line another 0.7.
      expect(y - 16.2).toBeGreaterThanOrEqual(top);
      expect(x - 6.2).toBeGreaterThanOrEqual(left);
      expect(x + 6.2).toBeLessThanOrEqual(left + width);
    }
  });

  it('offers the lots of the new town when another game starts in the same store', () => {
    const game = renderUi({ start: 'new' });
    act(() => game.store.load(straightTown()));
    expect(game.highlightLots.mock.lastCall).toEqual([['a', 'b', 'c']]);
    expect(button('Terreno 3')).toHaveTextContent('3,2');
  });

  it('highlights the lots again when the map arrives late', () => {
    const early = vi.fn();
    const late = vi.fn();
    const props = { store: createFakeStore(straightTown()), focusOn: () => {}, progress: fakeProgress(), selectedBuildingId: null, onSelectBuilding: () => {}, onNewGame: () => {}, pausesAway: true, setPausesAway: () => {} };
    const { rerender } = render(<GameUi {...props} highlightLots={early} />);
    rerender(<GameUi {...props} highlightLots={late} />);
    expect(late.mock.calls).toEqual([[['a', 'b', 'c']]]);
  });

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
