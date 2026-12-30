import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../contracts/types.ts';
import type { CreateTownView, GameUiProps, OtherGame, TownView, TownViewOptions } from '../contracts/view.ts';
import { t } from '../copy/index.ts';
import { peopleNames } from '../copy/names.ts';
import { coreModule } from '../engine/core/index.ts';
import { lotById } from '../engine/helpers.ts';
import { makeMeeting, makeSample } from '../testing/samples.ts';
import { buildingName } from '../ui/format.ts';
import { GameUi } from '../ui/index.ts';
import { roadDistance } from '../town/roads.ts';
import { App } from './App.tsx';
import { AWAY_KEY, createAwayMemory } from './away.ts';
import { createProgressFiles } from './progressFiles.ts';
import { BACKUP_KEY, createSaves, packGame, SAVE_KEY } from './saves.ts';
import { newCompany } from './store.ts';
import { fakeFrames, fakeStorage, layOut, setHidden } from './testing.ts';
import { createTutorialMemory, TUTORIAL_KEY } from './TutorialMemory.ts';

vi.mock('../town/roads.ts', { spy: true });
vi.mock('./progressFiles.ts', { spy: true });
vi.mock('../ui/index.ts', { spy: true });

/** What App gave the windows, which is how they ask for the map. */
const ui = (): GameUiProps => vi.mocked(GameUi).mock.lastCall![0] as GameUiProps;

const SEEDS = [101, 202, 303];

function setUp({ sample, storage = fakeStorage(), strict = false, blocked = false, tutorial = false }: {
  tutorial?: boolean; sample?: GameState; storage?: ReturnType<typeof fakeStorage>; strict?: boolean; blocked?: boolean;
} = {}) {
  const frames = fakeFrames();
  const user = userEvent.setup();
  const views: { view: { [K in keyof TownView]: ReturnType<typeof vi.fn<TownView[K]>> }; options: TownViewOptions }[] = [];
  const asked: { give(): void; refuse(): void }[] = [];
  const createTownView: CreateTownView = (_, options) => new Promise((resolve, reject) => {
    asked.push({
      give() {
        const view = { render: vi.fn<TownView['render']>(), highlightLots: vi.fn<TownView['highlightLots']>(), focusOn: vi.fn<TownView['focusOn']>(), frame: vi.fn<TownView['frame']>(), boxOf: vi.fn<TownView['boxOf']>(() => null), select: vi.fn<TownView['select']>(), point: vi.fn<TownView['point']>(), destroy: vi.fn<TownView['destroy']>() };
        views.push({ view, options });
        resolve(view);
      },
      refuse: () => reject(new Error('no WebGL')),
    });
  });
  const seeds = [...SEEDS];
  const app = <App saves={createSaves(blocked ? null : storage)} sample={sample} tutorial={tutorial ? createTutorialMemory(storage) : undefined} away={createAwayMemory(storage)} newSeed={() => seeds.shift()!} createTownView={createTownView} />;
  const { unmount } = render(strict ? <StrictMode>{app}</StrictMode> : app);
  const seconds = (count: number) => act(() => {
    for (let i = 0; i < count * 10; i += 1) frames.frame(100);
  });
  return {
    user, storage, asked, views, unmount, frames, seconds,
    map: () => views.at(-1)!,
    /** The state the map was last asked to draw. */
    state: () => views.at(-1)!.view.render.mock.lastCall![0],
    saved: () => JSON.parse(storage.all.get(SAVE_KEY)!) as GameState,
    /** Lets the map appear, and draws the first frames. No game time goes by, however slow they are. */
    async mapComes(ms = 600) {
      await act(async () => asked.at(-1)!.give());
      act(() => { frames.frame(16); });
      act(() => { frames.frame(ms); });
    },
    async mapFails() {
      await act(async () => asked.at(-1)!.refuse());
      act(() => { frames.frame(16); });
    },
  };
}
type Game = ReturnType<typeof setUp>;

const withSave = (state: unknown) => {
  const storage = fakeStorage();
  storage.all.set(SAVE_KEY, typeof state === 'string' ? state : JSON.stringify(state));
  return storage;
};
const chooseFirst = (user: Game['user']) => user.click(screen.getAllByRole('button', { name: new RegExp(t('ui.firstShop.lot', { number: 1 })) })[0]!);
const dayBar = () => screen.getByRole('progressbar', { name: t('ui.dayProgress') });
const shopChoice = () => screen.queryByRole('region', { name: t('ui.firstShop.title') });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  setHidden(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a first visit', () => {
  it('starts a company with a seed of the app and saves it at once', async () => {
    const { saved, mapComes, state } = setUp();
    expect(saved()).toEqual(newCompany(101));
    await mapComes();
    expect(shopChoice()).toBeVisible();
    expect(state()).toEqual(newCompany(101));
  });

  it('marks the lots on the map when it comes, and takes a click there as the choice', async () => {
    const game = setUp();
    await game.mapComes();
    const lots = newCompany(101).town.districts[0]!.lots.filter(({ kind }) => kind === 'shop').map(({ id }) => id);
    expect(game.map().view.highlightLots.mock.calls).toEqual([[[]], [lots]]);
    await act(async () => game.map().options.onSelectLot(lots[1]!));
    game.seconds(0.1);
    expect(game.state().shops.map(({ lotId }) => lotId)).toEqual([lots[1]]);
    expect(game.saved().shops).toEqual(game.state().shops);
    expect(game.map().view.highlightLots).toHaveBeenLastCalledWith([]);
  });

  it('buys nothing when a lot is clicked later', async () => {
    const game = setUp({ sample: makeSample('huge') });
    await game.mapComes();
    const { shops, cashCents } = structuredClone(game.state());
    const free = game.state().town.districts.flatMap(({ lots }) => lots).find(({ id, kind }) => kind === 'shop' && !shops.some(({ lotId }) => lotId === id))!;
    await act(async () => game.map().options.onSelectLot(free.id));
    game.seconds(0.1);
    expect(game.state()).toMatchObject({ shops, cashCents });
    expect(screen.queryByText(t('ui.reject.notNow'))).toBeNull();
  });
});

describe('the lots to choose from', () => {
  const inFrame = (game: Game) => {
    const [tiles, free] = game.map().view.frame.mock.lastCall!;
    const { lots } = game.state().town.districts[0]!;
    return { free, ids: tiles.map((tile) => lots.find((lot) => lot.tile === tile)!.id) };
  };
  const offered = (state: GameState) => {
    const { lots } = state.town.districts[0]!;
    return [...lots.filter(({ kind }) => kind === 'shop').slice(0, 3).map(({ id }) => id), state.buildings[0]!.lotId];
  };

  it('are all in view with the building, in the part of the map that is free, also in another size', async () => {
    layOut({ '.top-bar': [0, 0, 1_024, 80], '.first-shop': [40, 525, 940, 243] });
    const game = setUp();
    await game.mapComes();
    expect(inFrame(game)).toEqual({ ids: offered(game.state()), free: { left: 0, top: 80, right: 1_024, bottom: 525 } });
    layOut({ '.top-bar': [0, 0, 1_024, 80], '.first-shop': [40, 400, 940, 243] });
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(inFrame(game).free.bottom).toBe(400);
  });

  it('stay in view when one is looked at in the panel', async () => {
    const game = setUp();
    await game.mapComes();
    await game.user.hover(screen.getAllByRole('button', { name: new RegExp(t('ui.firstShop.lot', { number: 2 })) })[0]!);
    expect(game.map().view.focusOn).not.toHaveBeenCalled();
    expect(inFrame(game).ids).toEqual(offered(game.state()));
  });

  it('give way to the shop and the building once one is chosen, and the map is then left alone', async () => {
    const game = setUp();
    await game.mapComes();
    await chooseFirst(game.user);
    game.seconds(0.1);
    const { shops, buildings } = game.state();
    expect(inFrame(game).ids).toEqual([shops[0]!.lotId, buildings[0]!.lotId]);
    const { length } = game.map().view.frame.mock.calls;
    game.seconds(5);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(game.map().view.frame.mock.calls).toHaveLength(length);
  });

  const sell = async ({ user }: Game) => {
    await user.click(screen.getByRole('button', { name: t('ui.computer') }));
    for (const title of ['ui.workers.title', 'ui.finances.title'] as const) await user.click(screen.getByRole('button', { name: t(title) }));
    await user.click(screen.getByRole('button', { name: t('ui.finances.sell') }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t('ui.finances.sellConfirm') }));
  };

  it('are framed after a sale as if the windows of the old company had never been there', async () => {
    layOut({ '.top-bar': [0, 0, 1_024, 80], '.first-shop': [40, 525, 940, 243], '.window': [100, 100, 880, 500] });
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    await sell(game);
    game.seconds(0.1);
    expect(screen.getByRole('dialog', { name: t('ui.ending.sold') })).toBeVisible();
    expect(inFrame(game)).toEqual({ ids: offered(game.state()), free: { left: 0, top: 80, right: 1_024, bottom: 525 } });
    await game.user.click(screen.getByRole('button', { name: t('ui.ending.sold.goOn') }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(shopChoice()).toBeVisible();
    // Nor do they come back with the first shop.
    await chooseFirst(game.user);
    game.seconds(0.1);
    expect(game.state().phase).toBe('running');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('get the room of a notice when it is closed', async () => {
    layOut({ '.top-bar': [0, 0, 1_024, 80], '.first-shop': [40, 525, 940, 243], '.app-notice': [0, 90, 1_024, 110] });
    const game = setUp({ blocked: true });
    await game.mapComes();
    expect(inFrame(game).free.top).toBe(200);
    await game.user.click(screen.getByRole('button', { name: t('app.unsaved.close') }));
    expect(inFrame(game).free.top).toBe(80);
  });

  it('are framed again when the map was lost and is opened anew', async () => {
    const game = setUp();
    await game.mapComes();
    game.map().view.render.mockImplementation(() => { throw new Error('lost'); });
    game.seconds(0.1);
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.map.lost'));
    await game.user.click(screen.getByRole('button', { name: t('app.map.retry') }));
    await game.mapComes();
    expect(game.views).toHaveLength(2);
    expect(inFrame(game).ids).toEqual(offered(game.state()));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('do not move the map in a saved game', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    expect(game.map().view.frame).not.toHaveBeenCalled();
  });
});

describe('the tutorial', () => {
  const guide = () => screen.queryByRole('region', { name: t('tutorial.title') });
  beforeEach(() => layOut({ '.first-shop': [40, 525, 940, 243] }));

  it('comes with the first game, and not with a sample', async () => {
    const game = setUp({ tutorial: true });
    await game.mapComes();
    expect(guide()).toBeVisible();
    game.unmount();
    const sample = setUp({ tutorial: true, sample: newCompany(5) });
    await sample.mapComes();
    expect(guide()).toBeNull();
  });

  it('goes on after the page is loaded again, with nothing of it in the save', async () => {
    const game = setUp({ tutorial: true });
    await game.mapComes();
    await chooseFirst(game.user);
    game.seconds(0.2);
    const said = within(guide()!).getByRole('status').textContent;
    act(() => setHidden(true));
    game.unmount();
    setHidden(false);
    expect(Object.keys(game.saved()).sort()).toEqual(Object.keys(newCompany(1)).sort());
    const again = setUp({ tutorial: true, storage: game.storage });
    await again.mapComes();
    expect(within(guide()!).getByRole('status').textContent).toBe(said);
    expect(said).not.toBe(t('tutorial.shop'));
  });
});

describe('a saved game', () => {
  it('goes on where it was', async () => {
    const early = makeSample('early');
    const game = setUp({ storage: withSave(early) });
    await game.mapComes();
    expect(game.state()).toEqual(early);
    game.seconds(3);
    expect(game.state().tick).toBe(early.tick + 30);
  });

  it('is saved at the next day, and when the tab is hidden, which also stops the clock', async () => {
    const early = makeSample('early');
    early.tick = 300 * 12 - 5;
    const game = setUp({ storage: withSave(early) });
    await game.mapComes();
    game.seconds(0.4);
    expect(game.saved().tick).toBe(300 * 12 - 5);
    game.seconds(0.6);
    expect(game.saved().tick).toBe(300 * 12);
    act(() => setHidden(true));
    expect(game.saved()).toEqual(game.state());
    expect(game.saved().tick).toBe(300 * 12 + 5);
    game.seconds(5);
    act(() => setHidden(false));
    game.seconds(0.1);
    expect(game.state().tick).toBe(300 * 12 + 5);
  });
});

describe('a game that was only opened', () => {
  it('does not write over what another tab saved', async () => {
    const storage = withSave(makeSample('early'));
    const write = vi.spyOn(storage, 'setItem');
    const game = setUp({ storage });
    await game.mapComes();
    expect(write).not.toHaveBeenCalled();
    storage.all.set(SAVE_KEY, 'from the other tab');
    act(() => setHidden(true));
    expect(storage.all.get(SAVE_KEY)).toBe('from the other tab');
  });

  it('looks for the ways to every place before the clock starts', () => {
    const busy = makeSample('busy');
    const game = setUp({ storage: withSave(busy) });
    vi.mocked(roadDistance).mockClear();
    act(() => {
      for (let i = 0; i < busy.buildings.length + busy.shops.length; i += 1) game.frames.frame(16);
    });
    const places = [...busy.shops, ...busy.buildings].map(({ lotId }) => lotById(busy, lotId).access);
    const searched = vi.mocked(roadDistance).mock.calls.map(([, , to]) => to);
    expect(searched).toEqual(expect.arrayContaining(places));
  });
});

describe('a save that cannot be used', () => {
  it.each([
    ['corrupt', '{"version":1,'], ['version', '{"version":7}'],
  ] as const)('is explained, and a new game is offered: %s', async (problem, text) => {
    const game = setUp({ storage: withSave(text) });
    expect(screen.getByRole('main', { name: t('app.broken.title') })).toHaveFocus();
    expect(screen.getByText(t(`app.broken.${problem}`))).toBeVisible();
    expect(game.asked).toHaveLength(0);
    expect(game.storage.all.get(BACKUP_KEY)).toBe(text);

    await game.user.click(screen.getByRole('button', { name: t('app.broken.newGame') }));
    expect(game.saved()).toEqual(newCompany(101));
    expect(game.storage.all.get(BACKUP_KEY)).toBe(text);
    await game.mapComes();
    expect(shopChoice()).toBeVisible();
  });
});

describe('when nothing can be saved', () => {
  it('says so once, and the game goes on', async () => {
    const { user, mapComes, state, seconds } = setUp({ blocked: true });
    await mapComes();
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent(t('app.unsaved.title'));
    await user.click(within(notice).getByRole('button', { name: t('app.unsaved.close') }));
    await chooseFirst(user);
    seconds(31);
    act(() => setHidden(true));
    expect(state().tick).toBeGreaterThan(300);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when the room runs out in the middle', async () => {
    const storage = withSave(makeSample('early'));
    const game = setUp({ storage });
    await game.mapComes();
    expect(screen.queryByRole('alert')).toBeNull();
    storage.room = 10;
    game.seconds(1);
    act(() => setHidden(true));
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.unsaved.title'));
  });
});

describe('a sample', () => {
  it('leaves the save of the player alone, and does not complain', async () => {
    const storage = withSave(makeSample('early'));
    const before = [...storage.all];
    const game = setUp({ storage, sample: makeSample('busy') });
    await game.mapComes();
    expect(game.state().buildings).toHaveLength(makeSample('busy').buildings.length);
    game.seconds(31);
    act(() => setHidden(true));
    window.dispatchEvent(new Event('pagehide'));
    expect([...storage.all]).toEqual(before);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the clock and the map', () => {
  it('wait for each other: until the town is there nothing goes by, and there is nothing to click', async () => {
    const early = makeSample('early');
    const game = setUp({ storage: withSave(early) });
    expect(screen.getByRole('status')).toHaveTextContent(t('app.loading'));
    expect(screen.queryAllByRole('button')).toEqual([]);
    game.seconds(4);
    await game.mapComes();
    expect(screen.queryByText(t('app.loading'))).toBeNull();
    expect(screen.getByRole('button', { name: t('ui.computer') })).toBeVisible();
    expect(game.state().tick).toBe(early.tick);
    game.seconds(1);
    expect(game.state().tick).toBe(early.tick + 10);
  });

  it('start without the map when it takes too long', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const early = makeSample('early');
    early.tick = 300 * 12;
    const { seconds } = setUp({ storage: withSave(early) });
    act(() => vi.advanceTimersByTime(9_900));
    seconds(3);
    expect(screen.queryAllByRole('button')).toEqual([]);
    act(() => vi.advanceTimersByTime(200));
    expect(dayBar()).toHaveAttribute('aria-valuenow', '0');
    // It may still come.
    expect(screen.getByText(t('app.loading'))).toBeVisible();
    seconds(3);
    expect(dayBar()).toHaveAttribute('aria-valuenow', '3');
  });

  it('are apart when the map fails: the game is played through the windows', async () => {
    const game = setUp();
    await game.mapFails();
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.map.failed'));
    await game.user.click(screen.getByRole('button', { name: t('app.map.goOn') }));
    expect(screen.queryByRole('alert')).toBeNull();
    await chooseFirst(game.user);
    game.seconds(3);
    expect(dayBar()).toHaveAttribute('aria-valuenow', '3');
    expect(screen.getByRole('button', { name: t('ui.computer') })).toBeVisible();
  });

  it('can be brought together again', async () => {
    const game = setUp({ storage: withSave(makeSample('early')) });
    await game.mapFails();
    game.seconds(2);
    await game.user.click(screen.getByRole('button', { name: t('app.map.retry') }));
    expect(screen.queryByRole('alert')).toBeNull();
    // The clock does not stop a second time.
    game.seconds(1);
    await game.mapComes(4);
    expect(game.state().tick).toBe(makeSample('early').tick + 30);
  });
});

describe('the map and the windows', () => {
  it('share the building that is selected', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    act(() => game.map().options.onSelectBuilding(game.state().buildings[1]!.id));
    expect(screen.getByRole('dialog', { name: buildingName(game.state().buildings[1]!) })).toBeVisible();
  });

  it('never load the map again, however much goes on', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    act(() => game.map().options.onSelectBuilding(game.state().buildings[1]!.id));
    game.seconds(31);
    expect(game.asked).toHaveLength(1);
    expect(game.map().view.destroy).not.toHaveBeenCalled();
  });

  it('forget the old company when it is sold: nothing stays selected', async () => {
    const game = setUp({ storage: withSave(makeSample('huge')) });
    await game.mapComes();
    // The new company will have a building with this id.
    const { id } = newCompany(1).buildings[0]!;
    game.state().buildings[0]!.id = id;
    act(() => game.map().options.onSelectBuilding(id));
    const { user } = game;
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: t('ui.computer') }));
    await user.click(screen.getByRole('button', { name: t('ui.finances.title') }));
    await user.click(screen.getByRole('button', { name: t('ui.finances.sell') }));
    await user.click(within(screen.getByRole('alertdialog')).getAllByRole('button').at(-1)!);
    game.seconds(0.1);
    const state = game.state();
    expect(state.phase).toBe('choosingShop');
    expect(state.buildings[0]!.id).toBe(id);
    expect(screen.queryByRole('dialog', { name: buildingName(state.buildings[0]!) })).toBeNull();
  });
});

describe('after a game over', () => {
  it('starts a new company in the same page, with a new seed, and saves it', async () => {
    const over: GameState = { ...newCompany(9), phase: 'gameOver', buildings: [], cashCents: -4_000, tick: 9_000 };
    const game = setUp({ storage: withSave(over) });
    await game.mapComes();
    await game.user.click(screen.getByRole('button', { name: t('ui.ending.over.newGame') }));
    expect(game.saved()).toEqual(newCompany(101));
    game.seconds(0.1);
    expect(game.state()).toEqual(newCompany(101));
    expect(shopChoice()).toBeVisible();
    await chooseFirst(game.user);
    game.seconds(1);
    expect(game.state().tick).toBeGreaterThan(9);
  });
});

describe('starting again in the middle of a game', () => {
  /** No building, nothing to do, and too much money for the game to be over. */
  const stuck = () => {
    const state = makeSample('early');
    Object.assign(state, { buildings: [], tasks: [], proposals: [], workers: [], cashCents: 1_000_000, reputation: 0, paused: true });
    Object.assign(state.player, { job: null, movement: null });
    return state;
  };
  const again = async ({ user }: Game) => {
    await user.click(within(screen.getByRole('region', { name: t('ui.player') })).getByRole('button', { name: t('ui.startAgain') }));
    // Not yet.
    expect(shopChoice()).toBeNull();
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t('ui.startAgain.confirm') }));
  };

  it('is a new game like any other: saved at once, with a free desk, in a town of its own', async () => {
    layOut({ '.top-bar': [0, 0, 1_024, 80], '.first-shop': [40, 525, 940, 243], '.window': [100, 100, 880, 500] });
    const storage = withSave(stuck());
    createTutorialMemory(storage).save({ done: ['shop', 'bill'], over: true });
    const game = setUp({ storage, tutorial: true });
    await game.mapComes();
    await game.user.click(screen.getByRole('button', { name: t('ui.computer') }));
    await game.user.click(screen.getByRole('button', { name: t('ui.finances.title') }));
    expect(game.saved()).toEqual(stuck());
    await again(game);
    expect(game.saved()).toEqual(newCompany(101));
    game.seconds(0.1);
    expect(game.state()).toEqual(newCompany(101));
    expect(shopChoice()).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: t('ui.firstShop.lot', { number: 1 }) })).toHaveFocus();
    expect(game.map().view.frame.mock.lastCall![1]).toEqual({ left: 0, top: 80, right: 1_024, bottom: 525 });
    // The new money is no loss.
    expect(document.querySelector('.cash-change')).toBeNull();
    await chooseFirst(game.user);
    game.seconds(1);
    expect(game.state().tick).toBeGreaterThan(9);
    // Who knows the job is not taught it again.
    expect(screen.queryByRole('region', { name: t('tutorial.title') })).toBeNull();
  });

  it('leaves the save of the player alone in a sample', async () => {
    const storage = withSave(makeSample('busy'));
    const before = [...storage.all];
    const game = setUp({ storage, sample: stuck() });
    await game.mapComes();
    await again(game);
    game.seconds(0.1);
    expect(shopChoice()).toBeVisible();
    expect([...storage.all]).toEqual(before);
  });
});

describe('a crash', () => {
  it('stops the game, keeps the last good save and offers to reload', async () => {
    const early = makeSample('early');
    const game = setUp({ storage: withSave(early) });
    await game.mapComes();
    game.seconds(1);
    vi.spyOn(coreModule, 'tick').mockImplementation(() => { throw new Error('bug'); });
    await act(async () => game.frames.frame(100));
    expect(screen.getByRole('main', { name: t('app.crash.title') })).toHaveFocus();
    expect(screen.getByRole('button', { name: t('app.crash.reload') })).toBeVisible();
    act(() => setHidden(true));
    expect(game.saved()).toEqual(early);
    expect(game.map().view.destroy).toHaveBeenCalledTimes(1);
    expect(game.frames.waiting()).toBe(0);
  });
});

describe('a crash that comes back', () => {
  const crashed = async () => {
    const early = makeSample('early');
    const game = setUp({ storage: withSave(early) });
    await game.mapComes();
    const bug = vi.spyOn(coreModule, 'tick').mockImplementation(() => { throw new Error('bug'); });
    game.seconds(0.1);
    await game.user.click(screen.getByRole('button', { name: t('app.crash.newGame') }));
    bug.mockRestore();
    return { ...game, early };
  };

  it('can be left for a new game, with the save set aside', async () => {
    const { user, early, storage, saved, mapComes, state, seconds } = await crashed();
    const question = screen.getByRole('alertdialog', { name: t('app.crash.question') });
    // Nothing yet.
    expect(saved()).toEqual(early);
    await user.click(within(question).getByRole('button', { name: t('app.crash.confirm') }));
    expect(JSON.parse(storage.all.get(BACKUP_KEY)!)).toEqual(early);
    expect(saved()).toEqual(newCompany(101));
    await mapComes();
    await chooseFirst(user);
    seconds(2);
    expect(state()).toMatchObject({ seed: 101, phase: 'running' });
    expect(state().tick).toBeGreaterThan(18);
  });

  it('is not left by mistake', async () => {
    const { user, early, storage, saved } = await crashed();
    await user.click(screen.getByRole('button', { name: t('ui.cancel') }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('main', { name: t('app.crash.title') })).toBeVisible();
    expect(saved()).toEqual(early);
    expect(storage.all.has(BACKUP_KEY)).toBe(false);
  });

  it('leaves the save of the player alone when it was in a sample', async () => {
    const storage = withSave(makeSample('early'));
    const before = [...storage.all];
    const game = setUp({ storage, sample: makeSample('busy') });
    await game.mapComes();
    const bug = vi.spyOn(coreModule, 'tick').mockImplementation(() => { throw new Error('bug'); });
    game.seconds(0.1);
    bug.mockRestore();
    await game.user.click(screen.getByRole('button', { name: t('app.crash.newGame') }));
    await game.user.click(screen.getByRole('button', { name: t('app.crash.confirm') }));
    await game.mapComes();
    expect(shopChoice()).toBeVisible();
    expect([...storage.all]).toEqual(before);
  });
});

describe('two tabs', () => {
  it('the one that hears of the other stops saving, says so and offers to reload', async () => {
    const game = setUp({ storage: withSave(makeSample('early')) });
    await game.mapComes();
    game.storage.all.set(SAVE_KEY, 'from the other tab');
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: 'from the other tab' })));
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent(t('app.otherTab.title'));
    expect(within(notice).getByRole('button', { name: t('app.otherTab.reload') })).toBeVisible();
    game.seconds(31);
    act(() => setHidden(true));
    expect(game.storage.all.get(SAVE_KEY)).toBe('from the other tab');
    await game.user.click(within(notice).getByRole('button', { name: t('app.unsaved.close') }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the notices of the page', () => {
  it('come one at a time, what happens to the game before what happens to the map', async () => {
    const game = setUp({ blocked: true });
    await game.mapComes();
    game.map().view.render.mockImplementation(() => { throw new Error('lost'); });
    game.seconds(0.1);
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.unsaved.title'));
    await game.user.click(screen.getByRole('button', { name: t('app.unsaved.close') }));
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.map.lost'));
    await game.user.click(screen.getByRole('button', { name: t('app.map.goOn') }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('cannot be reached behind a meeting, and wait for its end', async () => {
    const game = setUp({ storage: withSave(makeMeeting()) });
    await game.mapComes();
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: 'from the other tab' })));
    expect(screen.getByText(t('app.otherTab.title'), { exact: false }).closest('[inert]')).not.toBeNull();
  });
});

describe('going faster', () => {
  /** Nothing to do, on a Wednesday morning. */
  const idle = () => {
    const state = makeSample('early');
    Object.assign(state, { tasks: [], workers: [], tick: 2 * 300 + 10 });
    Object.assign(state.player, { job: null, movement: null });
    return state;
  };
  const faster = () => screen.getByRole('button', { name: t('ui.fast') });

  it('makes five seconds of game time in one, until something needs the player', async () => {
    const game = setUp({ storage: withSave(idle()) });
    await game.mapComes(4);
    const { tick } = game.state();
    await game.user.keyboard('a');
    game.seconds(1);
    expect(game.state().tick).toBe(tick + 50);
    let seconds = 0;
    for (; faster().getAttribute('aria-pressed') === 'true' && seconds < 100; seconds += 1) game.seconds(1);
    expect(seconds).toBeLessThan(100);
    expect(faster()).toHaveAccessibleDescription(t('ui.fast.work'));
    const slow = game.state().tick;
    game.seconds(1);
    expect(game.state().tick).toBe(slow + 10);
  });

  it('is over once the tab was hidden, and after a reload', async () => {
    const storage = withSave(idle());
    const game = setUp({ storage });
    await game.mapComes(4);
    await game.user.click(faster());
    game.seconds(1);
    act(() => setHidden(true));
    const { tick } = game.saved();
    game.seconds(5);
    expect(game.state().tick).toBe(tick);
    act(() => setHidden(false));
    expect(faster()).toHaveAttribute('aria-pressed', 'false');
    // A reload in the middle of it.
    await game.user.click(faster());
    expect(faster()).toHaveAttribute('aria-pressed', 'true');
    game.unmount();
    const again = setUp({ storage });
    await again.mapComes(4);
    expect(again.state().tick).toBe(tick);
    expect(faster()).toHaveAttribute('aria-pressed', 'false');
    again.seconds(1);
    expect(again.state().tick).toBe(tick + 10);
  });
});

describe('starting and stopping', () => {
  it('leaves nothing behind when it is taken off the page', async () => {
    const game = setUp({ storage: withSave(makeSample('early')) });
    await game.mapComes();
    game.seconds(1);
    game.unmount();
    expect(game.map().view.destroy).toHaveBeenCalledTimes(1);
    expect(game.frames.waiting()).toBe(0);
    act(() => setHidden(true));
    expect(game.saved()).toEqual(makeSample('early'));
  });

  it('works when React starts everything twice to find mistakes', async () => {
    const early = makeSample('early');
    const game = setUp({ storage: withSave(early), strict: true });
    expect(game.asked).toHaveLength(2);
    await act(async () => game.asked[0]!.give());
    await game.mapComes();
    expect(game.views[0]!.view.destroy).toHaveBeenCalledTimes(1);
    game.seconds(2);
    expect(game.state().tick).toBe(early.tick + 20);
    act(() => setHidden(true));
    expect(game.saved()).toEqual(game.state());
  });
});

describe('the map and the places of the game', () => {
  it('is moved into the part that is free', async () => {
    layOut({ '.top-bar': [0, 0, 1_024, 80], '.window': [0, 80, 400, 688] });
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    const { id, lotId } = game.state().buildings[0]!;
    act(() => game.map().options.onSelectBuilding(id));
    await game.user.click(screen.getByRole('button', { name: t('ui.building.show') }));
    expect(game.map().view.focusOn.mock.calls).toEqual([
      [lotById(game.state(), lotId).tile, { left: 400, top: 80, right: 1_024, bottom: 768 }],
    ]);
  });
});

describe('the selected building on the map', () => {
  const played = async (sample = makeSample('busy')) => {
    const game = setUp({ storage: withSave(sample) });
    await game.mapComes();
    return game;
  };
  const select = (id: string) => act(async () => ui().onSelectBuilding(id));
  const chosen = (game: Game) => game.map().view.select.mock.lastCall![0];
  const tileOf = (game: Game, index: number) => lotById(game.state(), game.state().buildings[index]!.lotId).tile;
  /** The building window covers the right of the page, but only while it is there. */
  const windowOnTheRight = () => layOut({ '.window': [600, 80, 424, 600] });
  const BESIDE_WINDOW = { left: 0, top: 0, right: 600, bottom: 768 };
  const UNDER_WINDOW = { left: 700, top: 200, right: 760, bottom: 280 };
  const IN_SIGHT = { left: 200, top: 200, right: 260, bottom: 280 };

  it('is the one the map marks, until its window is closed', async () => {
    const game = await played();
    const { id } = game.state().buildings[1]!;
    await act(async () => game.map().options.onSelectBuilding(id));
    expect(chosen(game)).toBe(id);
    await game.user.click(screen.getByRole('button', { name: t('ui.closeWindow', { window: t('ui.building.title') }) }));
    expect(chosen(game)).toBeNull();
    await select(id);
    expect(chosen(game)).toBe(id);
    await game.user.keyboard('{Escape}');
    expect(chosen(game)).toBeNull();
  });

  it('is told to a map that comes late', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapFails();
    const id = makeSample('busy').buildings[1]!.id;
    await act(async () => ui().onSelectBuilding(id));
    await game.user.click(screen.getByRole('button', { name: t('app.map.retry') }));
    await game.mapComes();
    expect(chosen(game)).toBe(id);
  });

  it('is not moved to when it is in sight, and is when its window covers it', async () => {
    windowOnTheRight();
    const game = await played();
    game.map().view.boxOf.mockReturnValue(IN_SIGHT);
    await select(game.state().buildings[0]!.id);
    expect(game.map().view.focusOn).not.toHaveBeenCalled();
    await game.user.keyboard('{Escape}');
    // Nothing covers this place until the window is on the page.
    game.map().view.boxOf.mockReturnValue(UNDER_WINDOW);
    await select(game.state().buildings[1]!.id);
    expect(game.map().view.boxOf).toHaveBeenLastCalledWith(game.state().buildings[1]!.id);
    expect(game.map().view.focusOn.mock.calls).toEqual([[tileOf(game, 1), BESIDE_WINDOW]]);
    expect(game.map().view.point).not.toHaveBeenCalled();
  });

  it('has only the window of what is selected now waited for', async () => {
    const game = setUp();
    await game.mapComes();
    // While the first shop is chosen there are no windows.
    const { id } = game.state().buildings[0]!;
    await select(id);
    await act(async () => ui().onSelectBuilding(null));
    await chooseFirst(game.user);
    game.seconds(0.1);
    expect(game.map().view.boxOf).not.toHaveBeenCalled();
    await select(id);
    expect(game.map().view.boxOf).toHaveBeenCalledOnce();
  });

  it('is moved to as well when it takes the place of another in the open window', async () => {
    windowOnTheRight();
    const game = await played();
    game.map().view.boxOf.mockReturnValue(IN_SIGHT);
    await select(game.state().buildings[0]!.id);
    game.map().view.boxOf.mockReturnValue(UNDER_WINDOW);
    await select(game.state().buildings[1]!.id);
    expect(game.map().view.focusOn.mock.calls).toEqual([[tileOf(game, 1), BESIDE_WINDOW]]);
  });

  it('is brought beside its window when a notice asks to go there and opens it at once', async () => {
    windowOnTheRight();
    const game = await played();
    // In sight where the camera is now, which says nothing about where it was told to go.
    game.map().view.boxOf.mockReturnValue(IN_SIGHT);
    const [tile, { id }] = [tileOf(game, 1), game.state().buildings[1]!];
    await act(async () => {
      ui().focusOn(tile);
      ui().onSelectBuilding(id);
    });
    expect(game.map().view.focusOn.mock.calls).toEqual([[tile, expect.anything()], [tile, BESIDE_WINDOW]]);
    expect(game.map().view.point).not.toHaveBeenCalled();
    // Only that once: later a click on a building in sight moves nothing.
    await game.user.keyboard('{Escape}');
    await select(id);
    expect(game.map().view.focusOn).toHaveBeenCalledTimes(2);
  });

  it('is not moved to later for having been asked for before', async () => {
    windowOnTheRight();
    const game = await played();
    game.map().view.boxOf.mockReturnValue(IN_SIGHT);
    const [tile, { id }] = [tileOf(game, 1), game.state().buildings[1]!];
    await act(async () => ui().focusOn(tile));
    await select(id);
    expect(game.map().view.focusOn).toHaveBeenCalledOnce();
  });

  it('gets no second mark from the button in its window, while another place gets one', async () => {
    const game = await played();
    await select(game.state().buildings[0]!.id);
    await game.user.click(screen.getByRole('button', { name: t('ui.building.show') }));
    expect(game.map().view.focusOn).toHaveBeenLastCalledWith(tileOf(game, 0), expect.anything());
    expect(game.map().view.point).not.toHaveBeenCalled();
    await act(async () => ui().focusOn(tileOf(game, 1)));
    expect(game.map().view.point.mock.calls).toEqual([[tileOf(game, 1)]]);
  });

  it('is nothing after a sale', async () => {
    const game = await played(makeSample('huge'));
    await select(game.state().buildings[0]!.id);
    await game.user.click(screen.getByRole('button', { name: t('ui.computer') }));
    await game.user.click(screen.getByRole('button', { name: t('ui.finances.title') }));
    await game.user.click(screen.getByRole('button', { name: t('ui.finances.sell') }));
    await game.user.click(within(screen.getByRole('alertdialog')).getAllByRole('button').at(-1)!);
    game.seconds(0.1);
    expect(game.state().phase).toBe('choosingShop');
    expect(chosen(game)).toBeNull();
  });

  it('is nothing after starting again', async () => {
    const game = await played();
    await select(game.state().buildings[0]!.id);
    await act(async () => ui().onNewGame());
    expect(chosen(game)).toBeNull();
  });
});

describe('a place the player is taken to', () => {
  const played = async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    return game;
  };

  it('gets a mark, and again each time', async () => {
    const game = await played();
    const tile = { x: 3, y: 4 };
    act(() => ui().focusOn(tile));
    act(() => ui().focusOn(tile));
    expect(game.map().view.point.mock.calls).toEqual([[tile], [tile]]);
  });

  it('gets none when the place is only a rough one', async () => {
    const game = await played();
    act(() => ui().focusOn({ x: 36, y: 12 }, false));
    expect(game.map().view.focusOn).toHaveBeenCalledOnce();
    expect(game.map().view.point).not.toHaveBeenCalled();
  });

  it('gets none while the first shop is chosen', async () => {
    const game = setUp();
    await game.mapComes();
    await game.user.hover(screen.getAllByRole('button', { name: new RegExp(t('ui.firstShop.lot', { number: 1 })) })[0]!);
    expect(game.map().view.frame).toHaveBeenCalled();
    expect(game.map().view.point).not.toHaveBeenCalled();
  });
});

describe('another game and what was open', () => {
  const load = (other: OtherGame) => act(async () => vi.mocked(createProgressFiles).mock.lastCall![0].load(other));

  it('starts with no window, no selection and nobody picked, and keeps the map and the notice of the page', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    // Another tab saves, so the page has something to say.
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: 'from the other tab' })));
    const worker = () => game.state().workers[0]!;
    const open = async (program: string) => {
      await game.user.click(screen.getByRole('button', { name: t('ui.computer') }));
      await game.user.click(screen.getByRole('button', { name: program }));
    };
    await act(async () => ui().onSelectBuilding(game.state().buildings[0]!.id));
    await open(t('ui.workers.title'));
    const workers = screen.getByRole('dialog', { name: t('ui.workers.title') });
    await game.user.click(within(workers).getByRole('button', { name: new RegExp(peopleNames[worker().nameIndex]!) }));
    expect(within(workers).getByRole('button', { name: t('ui.workers.show') })).toBeVisible();
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.otherTab.title'));

    await load({ state: makeSample('busy'), learnt: null });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.otherTab.title'));
    expect(game.asked).toHaveLength(1);
    expect(game.map().view.destroy).not.toHaveBeenCalled();
    // The other game has a worker of the same id: the window starts from the whole team.
    await open(t('ui.workers.title'));
    expect(within(screen.getByRole('dialog', { name: t('ui.workers.title') })).queryByRole('button', { name: t('ui.workers.show') })).toBeNull();
  });
});

describe('another game in the place of this one', () => {
  const guide = () => screen.queryByRole('region', { name: t('tutorial.title') });
  beforeEach(() => layOut({ '.first-shop': [40, 525, 940, 243] }));

  /** What App gave to the files of the game, which will call it when one is opened. */
  const parts = () => vi.mocked(createProgressFiles).mock.lastCall![0];
  const load = (other: OtherGame) => act(async () => parts().load(other));
  const remembered = (storage: Game['storage']) => JSON.parse(storage.all.get(TUTORIAL_KEY) ?? 'null') as unknown;

  it('is played, saved at once and drawn, with nothing selected', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    act(() => game.map().options.onSelectBuilding(game.state().buildings[1]!.id));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    const other = makeSample('early');
    await load({ state: other, learnt: null });
    expect(game.saved()).toEqual(other);
    expect(screen.queryByRole('dialog')).toBeNull();
    game.seconds(0.1);
    expect(game.state()).toBe(other);
  });

  it('has nothing selected, also when it is in the same town', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    act(() => game.map().options.onSelectBuilding(game.state().buildings[1]!.id));
    await load({ state: { ...game.state() }, learnt: null });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('brings what was learnt in it, which the tutorial of the old game does not write over', async () => {
    const game = setUp({ tutorial: true });
    await game.mapComes();
    expect(guide()).toBeVisible();
    const learnt = { done: ['shop', 'bill'], over: false };
    await load({ state: makeSample('early'), learnt });
    expect(remembered(game.storage)).toEqual(learnt);
    expect(within(guide()!).getByRole('img', { name: t('tutorial.progress', { done: 2, total: 5 }) })).toBeVisible();
  });

  it('starts the tutorial again from what it brings: finished, and then not', async () => {
    const game = setUp({ tutorial: true });
    await game.mapComes();
    await load({ state: makeSample('early'), learnt: { done: [], over: true } });
    expect(guide()).toBeNull();
    await load({ state: newCompany(7), learnt: { done: [], over: false } });
    expect(guide()).toBeVisible();
  });

  it('forgets what was learnt before, when it brings nothing', async () => {
    const storage = fakeStorage();
    storage.all.set(TUTORIAL_KEY, '{"done":["shop"],"over":false}');
    const game = setUp({ tutorial: true, storage });
    await game.mapComes();
    await load({ state: makeSample('busy'), learnt: null });
    expect(remembered(game.storage)).toBeNull();
    // A company that far needs no lessons.
    expect(guide()).toBeNull();
  });

  it('gets its files made once, with the game, the saves and the tutorial of the app', async () => {
    vi.mocked(createProgressFiles).mockClear();
    const game = setUp({ tutorial: true });
    await game.mapComes();
    await chooseFirst(game.user);
    game.seconds(2);
    expect(createProgressFiles).toHaveBeenCalledOnce();
    expect(parts().store.getState()).toBe(game.state());
    expect(parts().saves).not.toBeNull();
    expect(parts().tutorial?.load()).toEqual({ done: ['shop'], over: false });
  });

  it('gets no saves and no tutorial in a sample', async () => {
    const game = setUp({ tutorial: true, sample: makeSample('busy') });
    await game.mapComes();
    expect(parts()).toMatchObject({ saves: null, tutorial: null });
  });
});

describe('what is said once another game is opened', () => {
  const opened = () => t('player.progress.opened');
  const computer = () => screen.getByRole('button', { name: t('ui.computer') });
  /** Everything a screen reader is told without being asked, one entry for each live region that has the text. */
  const heard = () => screen.queryAllByRole('status').filter((region) => region.textContent === opened());
  const seen = () => document.querySelector('.page-notice');

  async function finances(game: Game) {
    await game.user.click(computer());
    await game.user.click(screen.getByRole('button', { name: t('ui.finances.title') }));
    return screen.getByRole('dialog', { name: t('ui.finances.title') });
  }
  async function confirm(game: Game, key: 'player.progress.confirmFile' | 'player.progress.confirmBack') {
    await game.user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t(key) }));
  }
  async function openFile(game: Game, state: GameState = makeSample('early')) {
    const window = await finances(game);
    const file = new File([packGame({ state, learnt: null })], 'condo-semana-1.json', { type: 'application/json' });
    await game.user.upload(window.querySelector<HTMLInputElement>('input[type=file]')!, file);
    await screen.findByRole('alertdialog');
    await confirm(game, 'player.progress.confirmFile');
  }
  const played = async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapComes();
    return game;
  };

  it('is seen and heard after a file, with the focus on the computer', async () => {
    const game = await played();
    // A screen reader only tells what changes in a region that was already there.
    const before = screen.queryAllByRole('status');
    await openFile(game);
    expect(game.saved()).toEqual(makeSample('early'));
    expect(seen()).toHaveTextContent(opened());
    expect(heard()).toHaveLength(1);
    expect(before).toContain(heard()[0]);
    expect(computer()).toHaveFocus();
  });

  it('is said again after going back, as something new', async () => {
    const game = await played();
    await openFile(game);
    const first = heard()[0]!.firstChild;
    const window = await finances(game);
    await game.user.click(within(window).getByRole('button', { name: t('player.progress.back') }));
    await confirm(game, 'player.progress.confirmBack');
    expect(game.saved()).toEqual(makeSample('busy'));
    expect(seen()).toHaveTextContent(opened());
    expect(heard()).toHaveLength(1);
    expect(heard()[0]!.firstChild).not.toBe(first);
    expect(computer()).toHaveFocus();
  });

  it('can be dismissed, and the focus stays on the computer', async () => {
    const game = await played();
    await openFile(game);
    await game.user.click(within(seen() as HTMLElement).getByRole('button', { name: t('app.unsaved.close') }));
    expect(seen()).toBeNull();
    expect(computer()).toHaveFocus();
  });

  it('gives the focus to the first shop when the other game has yet to choose one', async () => {
    const game = await played();
    await openFile(game, newCompany(7));
    expect(seen()).toHaveTextContent(opened());
    expect(shopChoice()!.querySelector('button')).toHaveFocus();
  });

  it('waits behind a notice about saving', async () => {
    const storage = withSave(makeSample('busy'));
    const game = setUp({ storage });
    await game.mapComes();
    // Room for the swap, and then none for the save that follows it.
    const set = storage.setItem.bind(storage);
    let writes = 0;
    storage.setItem = (key, value) => {
      if (key === SAVE_KEY && (writes += 1) > 2) throw new Error('full');
      set(key, value);
    };
    await openFile(game);
    game.seconds(31);
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.unsaved.title'));
    expect(seen()).not.toHaveTextContent(opened());
    await game.user.click(within(seen() as HTMLElement).getByRole('button', { name: t('app.unsaved.close') }));
    expect(seen()).toHaveTextContent(opened());
  });

  /** It was there, something else took the row, and that was answered. */
  async function isOver(game: Game, answer: 'app.unsaved.close' | 'app.map.goOn') {
    await game.user.click(screen.getByRole('button', { name: t(answer) }));
    expect(seen()).toBeNull();
    expect(heard()).toHaveLength(0);
  }

  it('does not come back after a later notice about saving', async () => {
    const game = await played();
    await openFile(game);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: 'from the other tab' })));
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.otherTab.title'));
    await isOver(game, 'app.unsaved.close');
  });

  it('does not come back after a later notice about the map', async () => {
    const game = await played();
    await openFile(game);
    game.map().view.render.mockImplementation(() => { throw new Error('lost'); });
    game.seconds(0.1);
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.map.lost'));
    await isOver(game, 'app.map.goOn');
  });

  it('waits behind a notice about the map that was there before', async () => {
    const game = setUp({ storage: withSave(makeSample('busy')) });
    await game.mapFails();
    await openFile(game);
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.map.failed'));
    expect(seen()).not.toHaveTextContent(opened());
    await game.user.click(screen.getByRole('button', { name: t('app.map.goOn') }));
    expect(seen()).toHaveTextContent(opened());
  });

  it('ends with a sale', async () => {
    const game = await played();
    await openFile(game, makeSample('busy'));
    const { town } = game.state();
    act(() => ui().store.send({ type: 'sellCompany' }));
    game.seconds(0.1);
    expect(game.state().town).not.toBe(town);
    expect(seen()).toBeNull();
    expect(heard()).toHaveLength(0);
  });

  it('ends with a new game', async () => {
    const game = await played();
    await openFile(game);
    act(() => ui().onNewGame());
    expect(seen()).toBeNull();
    expect(heard()).toHaveLength(0);
  });

  it('is not said before anything is opened', async () => {
    await played();
    expect(heard()).toHaveLength(0);
    expect(seen()).toBeNull();
  });
});

describe('a player who is away', () => {
  const question = () => screen.queryByRole('alertdialog', { name: t('app.away.title') });
  const choose = (game: Game, key: 'app.away.pause' | 'app.away.goOn') =>
    game.user.click(within(question()!).getByRole('button', { name: t(key) }));

  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); });

  /** Nobody touches the page for so long. The clicks after it need real timers. */
  async function nobodyFor(minutes: number) {
    await act(async () => { vi.advanceTimersByTime(minutes * 60_000); });
    vi.useRealTimers();
  }
  async function playing(state = makeSample('early'), storage = withSave(state)) {
    const game = setUp({ storage });
    await game.mapComes();
    return game;
  }

  it('finds the game paused after 5 minutes, saved so, and the clock where it stopped', async () => {
    const game = await playing();
    await nobodyFor(5);
    expect(question()).toBeVisible();
    expect(game.saved().paused).toBe(true);
    const { tick } = game.state();
    game.seconds(60);
    expect(game.state()).toMatchObject({ tick, paused: true });
  });

  it('is asked nothing before that', async () => {
    const game = await playing();
    await nobodyFor(4.9);
    expect(question()).toBeNull();
    expect(game.state().paused).toBe(false);
  });

  it('finds the same after 5 minutes in another tab', async () => {
    const game = await playing();
    act(() => setHidden(true));
    await nobodyFor(5);
    act(() => setHidden(false));
    expect(question()).toBeVisible();
    expect(game.saved().paused).toBe(true);
  });

  it('goes on playing with either answer, and the game pauses again the next time', async () => {
    const game = await playing();
    await nobodyFor(5);
    await choose(game, 'app.away.pause');
    expect(question()).toBeNull();
    const { tick } = game.state();
    game.seconds(1);
    expect(game.state()).toMatchObject({ tick: tick + 10, paused: false });
    expect(createAwayMemory(game.storage).load()).toBe(true);
    expect(ui().pausesAway).toBe(true);
  });

  it('may want the game never to pause: it is asked no more, in this visit or the next', async () => {
    const game = await playing();
    await nobodyFor(5);
    await choose(game, 'app.away.goOn');
    game.seconds(0.1);
    expect(game.state().paused).toBe(false);
    expect(ui().pausesAway).toBe(false);
    game.unmount();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const next = await playing(undefined, game.storage);
    await nobodyFor(30);
    expect(question()).toBeNull();
    expect(next.state().paused).toBe(false);
  });

  it('has a game that goes on in a hidden tab only when they want that', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'setInterval', 'clearInterval', 'performance'] });
    const game = await playing();
    const inHiddenTab = () => {
      const { tick } = game.state();
      act(() => setHidden(true));
      act(() => { vi.advanceTimersByTime(10_000); });
      act(() => setHidden(false));
      game.seconds(0.1);
      return game.state().tick - tick;
    };
    expect(inHiddenTab()).toBeLessThanOrEqual(1);
    act(() => ui().setPausesAway(false));
    expect(game.storage.all.get(AWAY_KEY)).toBeDefined();
    expect(inHiddenTab()).toBeGreaterThanOrEqual(100);
  });

  it('is asked nothing about a game that stood still anyway', async () => {
    const state = makeSample('early');
    state.paused = true;
    const game = await playing(state);
    await nobodyFor(5);
    expect(question()).toBeNull();
    expect(game.state().paused).toBe(true);
  });

  it('is asked nothing before the first shop', async () => {
    const game = setUp();
    await game.mapComes();
    await nobodyFor(5);
    expect(question()).toBeNull();
  });

  it('loses no meeting: its countdown waits for the answer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'setInterval', 'clearInterval', 'performance'] });
    const game = await playing(makeMeeting());
    act(() => setHidden(true));
    act(() => { vi.advanceTimersByTime(5 * 60_000); });
    act(() => setHidden(false));
    expect(question()).toBeVisible();
    act(() => { vi.advanceTimersByTime(60_000); });
    game.seconds(0.1);
    expect(screen.getByRole('timer')).toHaveTextContent('12');
    expect(game.state().meeting).toMatchObject({ current: 0 });
    act(() => within(question()!).getByRole('button', { name: t('app.away.pause') }).click());
    expect(screen.queryByText(t('ui.reject.notNow'))).toBeNull();
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(screen.getByRole('timer')).toHaveTextContent('11');
  });
});
