import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../contracts/types.ts';
import type { Box } from '../contracts/view.ts';
import { t } from '../copy/index.ts';
import { lotById } from '../engine/helpers.ts';
import { makeIssue, makeTask, makeWorker } from '../testing/make.ts';
import { makeSample } from '../testing/samples.ts';
import { fakeProgress } from '../ui/testing/render.tsx';
import { GameUi } from '../ui/index.ts';
import { createGameStore, newCompany } from './store.ts';
import { fakeFrames, fakeStorage, layOut } from './testing.ts';
import { Tutorial } from './Tutorial.tsx';
import { createTutorialMemory, type Learnt, type Lesson, TUTORIAL_KEY } from './TutorialMemory.ts';

const PLACES = {
  '.app-map': [0, 0, 1_280, 720], '.pause button': [1_112, 14, 150, 54], '.first-shop': [40, 525, 1_200, 180],
  '#computer-button': [18, 616, 112, 92], '[data-program]': [600, 616, 90, 88], '[data-program="inbox"]': [248, 616, 90, 88], '.window': [30, 96, 600, 330], '.window-body': [30, 150, 600, 270],
  '.window .primary': [410, 230, 130, 50], '.tutorial-card': [872, 92, 390, 180],
} as const;

let frames: ReturnType<typeof fakeFrames>;
beforeEach(() => {
  frames = fakeFrames();
  vi.spyOn(performance, 'now').mockReturnValue(5_000);
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
  layOut(Object.fromEntries(Object.entries(PLACES).map(([css, place]) => [css, [...place]])));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** On the first Monday, with the shop open and one bill to pay. */
function firstDay(): GameState {
  const store = createGameStore(newCompany(7));
  store.send({ type: 'chooseFirstShop', lotId: store.getState().town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id });
  store.tick();
  const state = store.getState();
  state.tasks.splice(1);
  return state;
}

/** `home` is where the map draws the first building. */
function setUp(state: GameState, { learnt, storage = fakeStorage(), home = null }: {
  learnt?: Learnt; storage?: ReturnType<typeof fakeStorage>; home?: Box | null;
} = {}) {
  const user = userEvent.setup();
  const store = createGameStore(state);
  const memory = createTutorialMemory(storage);
  if (learnt) memory.save(learnt);
  const map = { boxOf: vi.fn(() => home), frame: vi.fn() };
  const { unmount } = render(
    <>
      <div className="app-map" />
      <GameUi store={store} focusOn={() => {}} progress={fakeProgress()} highlightLots={() => {}} selectedBuildingId={null} onSelectBuilding={() => {}} onNewGame={() => {}} pausesAway setPausesAway={() => {}} />
      <Tutorial store={store} map={map} memory={memory} />
    </>,
  );
  const look = (ms = 200) => act(() => { frames.frame(ms); });
  look();
  return {
    user, store, storage, map, unmount, look,
    learnt: () => memory.load(),
    play(ticks: number) {
      act(() => { for (let i = 0; i < ticks; i += 1) store.tick(); });
      look();
    },
    async click(name: string) {
      await user.click(screen.getAllByRole('button', { name: new RegExp(`^${name}`) })[0]!);
      look();
    },
  };
}

const card = () => screen.queryByRole('region', { name: t('tutorial.title') });
const says = () => within(card()!).getByRole('status').textContent;
const pointer = () => document.querySelector<HTMLElement>('.tutorial-pointer')!;
/** Where the ring is, or null. */
const pointsAt = () => (pointer().hidden ? null : pointer().style.translate);
const done = (...lessons: Lesson[]): Learnt => ({ done: lessons, over: false });
const controls = { computer: t('ui.computer'), inbox: t('ui.inbox.title'), start: t('ui.start'), pause: t('ui.pause'), resume: t('ui.resume'), jobs: t('ui.jobs.title') };

describe('teaching by doing', () => {
  it('starts with the shop, and goes on when it is chosen, not before', async () => {
    const { user, learnt, look } = setUp(newCompany(7));
    expect(says()).toBe(t('tutorial.shop'));
    expect(pointsAt()).toBe('40px 525px');
    look(60_000);
    expect(says()).toBe(t('tutorial.shop'));
    expect(learnt()).toBeNull();
    await user.click(document.querySelector('.lot .primary, button.lot')!);
    await act(async () => {});
    look();
    expect(learnt()).toEqual(done('shop'));
    expect(says()).toBe(t('tutorial.bill.computer', controls));
  });

  it('leads to a bill click by click, and counts it when it is paid', async () => {
    const game = setUp(firstDay());
    expect(pointsAt()).toBe('18px 616px');
    await game.click(t('ui.computer'));
    expect(says()).toBe(t('tutorial.bill.program', controls));
    expect(pointsAt()).toBe('248px 616px');
    await game.click(t('ui.inbox.title'));
    expect(says()).toBe(t('tutorial.bill.row', controls));
    expect(pointsAt()).toBe('410px 230px');
    expect(pointer()).not.toHaveClass('arrow');
    await game.click(t('ui.start'));
    game.play(1);
    expect(says()).toBe(t('tutorial.doing.bill'));
    expect(pointsAt()).toBeNull();
    expect(screen.getByRole('img', { name: t('tutorial.progress', { done: 1, total: 5 }) })).toBeVisible();
    // Five seconds of work, and a quarter more for a player who is just starting: 63 ticks.
    game.play(61);
    expect(game.learnt()).toEqual(done('shop'));
    game.play(3);
    expect(game.learnt()).toEqual(done('shop', 'bill'));
    expect(screen.getByRole('img', { name: t('tutorial.progress', { done: 2, total: 5 }) })).toBeVisible();
  });

  it('goes back a step when the window is closed', async () => {
    const game = setUp(firstDay());
    await game.click(t('ui.computer'));
    await game.click(t('ui.inbox.title'));
    await game.user.click(document.querySelector('.window-knob:not(.grip)')!);
    game.look();
    expect(says()).toBe(t('tutorial.bill.program', controls));
  });

  it('goes back to the lesson when the task is dropped', () => {
    const game = setUp(firstDay());
    act(() => game.store.send({ type: 'startTask', taskId: game.store.getState().tasks[0]!.id }));
    game.play(5);
    expect(says()).toBe(t('tutorial.doing.bill'));
    act(() => game.store.send({ type: 'abandonTask' }));
    game.play(1);
    expect(says()).toBe(t('tutorial.bill.computer', controls));
    expect(game.learnt()).toEqual(done('shop'));
  });

  it('counts what a worker does as well', () => {
    const state = firstDay();
    const [bill] = state.tasks;
    const worker = makeWorker({ pos: { ...state.player.pos }, accuracyLevel: 5, stars: { office: 3, cleaning: 1, maintenance: 1 } });
    state.workers = [worker];
    const game = setUp(state, { learnt: done('shop') });
    act(() => game.store.send({ type: 'assignWorker', workerId: worker.id, taskId: bill!.id }));
    game.play(200);
    expect(game.learnt()?.done).toContain('bill');
  });
});

describe('while the clock is stopped', () => {
  it('says so, and points at the clock first for what cannot be done now', async () => {
    const game = setUp(firstDay());
    await game.click(t('ui.pause'));
    game.play(1);
    expect(says()).toContain(t('tutorial.paused', controls));
    // The computer opens all the same.
    expect(pointsAt()).toBe('18px 616px');
    await game.click(t('ui.computer'));
    await game.click(t('ui.inbox.title'));
    expect(pointsAt()).toBe('1112px 14px');
    expect(pointer()).toHaveClass('arrow', 'below');
    await game.click(t('ui.resume'));
    expect(says()).toBe(t('tutorial.bill.row', controls));
    expect(pointsAt()).toBe('410px 230px');
  });
});

describe('a building that cannot be seen', () => {
  const cleaning = () => {
    const state = firstDay();
    state.tasks = [makeTask({ kind: 'cleaning', buildingId: state.buildings[0]!.id })];
    return state;
  };
  const inSight = { left: 700, top: 300, right: 790, bottom: 400 };

  it('is brought into view once: after that the map belongs to the player', () => {
    const state = cleaning();
    const { map, look, play } = setUp(state, { learnt: done('shop', 'bill'), home: { left: -300, top: 300, right: -200, bottom: 400 } });
    expect(map.frame).toHaveBeenCalledTimes(1);
    expect(map.frame.mock.calls[0]).toEqual([[lotById(state, state.buildings[0]!.lotId).tile], expect.anything()]);
    look(2_000);
    play(20);
    look(2_000);
    expect(map.frame).toHaveBeenCalledTimes(1);
  });

  it('is what she talks about while the map goes there', () => {
    const { map, look } = setUp(cleaning(), { learnt: done('shop', 'bill'), home: { left: -300, top: 300, right: -200, bottom: 400 } });
    const way = t('tutorial.cleaning.way', { ...controls, buildings: t('ui.buildings.title') });
    expect(says()).toBe(way);
    expect(pointsAt()).toBeNull();
    look(700);
    expect(says()).toBe(way);
    map.boxOf.mockReturnValue(inSight);
    look();
    expect(says()).toBe(way);
    expect(pointsAt()).toBe('700px 300px');
    // The player went elsewhere: now it is found through the computer.
    map.boxOf.mockReturnValue(null);
    look(1_000);
    expect(says()).not.toBe(way);
    expect(pointsAt()).toBe('18px 616px');
  });

  it('is left where it is when it can be seen', () => {
    const { map } = setUp(cleaning(), { learnt: done('shop', 'bill'), home: inSight });
    expect(map.frame).not.toHaveBeenCalled();
    expect(pointsAt()).toBe('700px 300px');
    expect(pointer()).toHaveClass('arrow');
  });

  it('is found by its name when there is no map', async () => {
    const game = setUp(cleaning(), { learnt: done('shop', 'bill') });
    expect(game.map.frame).not.toHaveBeenCalled();
    expect(pointsAt()).toBe('18px 616px');
    await game.click(t('ui.computer'));
    expect(pointsAt()).toBe('600px 616px');
  });
});

describe('keeping out of the way', () => {
  it('sends no command and takes no focus', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const game = setUp(firstDay());
    const send = vi.spyOn(game.store, 'send');
    game.play(300);
    expect(send).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
    expect(document.body).toHaveFocus();
  });

  it('is only decoration where it points, for who listens', () => {
    setUp(firstDay());
    expect(pointer()).toHaveAttribute('aria-hidden', 'true');
  });

  it('stops when it is taken off the page', () => {
    const { store, unmount, storage } = setUp(firstDay());
    unmount();
    expect(frames.waiting()).toBe(0);
    const kept = storage.all.get(TUTORIAL_KEY);
    act(() => store.send({ type: 'startTask', taskId: store.getState().tasks[0]!.id }));
    act(() => { for (let i = 0; i < 60; i += 1) store.tick(); });
    expect(storage.all.get(TUTORIAL_KEY)).toBe(kept);
  });

  it('hides behind a question of the game', async () => {
    const { user, look } = setUp(makeSample('huge'), { learnt: done('shop') });
    expect(card()).toBeVisible();
    await user.click(screen.getByRole('button', { name: t('ui.computer') }));
    await user.click(screen.getByRole('button', { name: new RegExp(t('ui.finances.title')) }));
    await user.click(screen.getByRole('button', { name: t('ui.finances.sell') }));
    look();
    expect(card()).toBeNull();
    expect(pointsAt()).toBeNull();
    await user.click(screen.getByRole('button', { name: t('ui.cancel') }));
    look();
    expect(card()).toBeVisible();
  });
});

describe('a card with nothing to do on it', () => {
  const idle = () => {
    const state = firstDay();
    state.tasks = [];
    return state;
  };
  const face = () => within(card()!).getByRole('button', { name: new RegExp(`^(${t('tutorial.fold')}|${t('tutorial.unfold')})$`) });
  const isFolded = () => face().getAttribute('aria-expanded') === 'false';

  it('folds after it could be read, and is not said again until there is news', () => {
    const state = idle();
    const game = setUp(state, { learnt: done('shop', 'bill', 'cleaning') });
    expect(says()).toBe(t('tutorial.wait.issue'));
    game.look(7_000);
    expect(isFolded()).toBe(false);
    game.look(1_500);
    expect(isFolded()).toBe(true);
    expect(within(card()!).queryByRole('button', { name: t('tutorial.skip') })).toBeNull();
    // Something to learn: she is back. After it she waits, folded.
    const issue = makeIssue({ id: 'task-90', buildingId: state.buildings[0]!.id });
    state.tasks = [issue];
    game.play(1);
    expect(isFolded()).toBe(false);
    game.look(60_000);
    expect(isFolded()).toBe(false);
    state.tasks = [];
    game.play(1);
    expect(says()).toBe(t('tutorial.wait.issue'));
    expect(isFolded()).toBe(true);
  });

  it('waits while the clock is stopped or someone is on it with the keyboard', async () => {
    const game = setUp(idle(), { learnt: done('shop', 'bill') });
    await game.click(t('ui.pause'));
    game.play(1);
    game.look(60_000);
    expect(isFolded()).toBe(false);
    await game.click(t('ui.resume'));
    act(() => screen.getByRole('button', { name: t('tutorial.skip') }).focus());
    game.look(60_000);
    expect(isFolded()).toBe(false);
    act(() => screen.getByRole('button', { name: t('tutorial.skip') }).blur());
    game.look(100);
    expect(isFolded()).toBe(true);
  });

  it('opens and folds when asked, also with a lesson on it, which goes on being shown', async () => {
    const game = setUp(firstDay());
    await game.user.click(face());
    game.look();
    expect(isFolded()).toBe(true);
    expect(face()).toHaveFocus();
    expect(pointsAt()).toBe('18px 616px');
    await game.user.click(face());
    game.look();
    expect(isFolded()).toBe(false);
    expect(screen.getByRole('button', { name: t('tutorial.skip') })).toBeVisible();
  });
});

describe('the end', () => {
  const all = done('shop', 'bill', 'cleaning', 'issue');

  it('is said once everything was done, and closed by the player', async () => {
    const state = firstDay();
    state.tasks = [];
    const game = setUp(state, { learnt: { done: [...all.done, 'proposal'], over: false } });
    game.play(50);
    expect(says()).toBe(t('tutorial.end', controls));
    expect(screen.queryByRole('button', { name: t('tutorial.skip') })).toBeNull();
    await game.click(t('tutorial.end.close'));
    expect(card()).toBeNull();
    expect(game.learnt()?.over).toBe(true);
  });

  it('comes early for whoever skips it, but not by mistake', async () => {
    const game = setUp(firstDay());
    await game.click(t('tutorial.skip'));
    // The question itself does not hide the guide who asks it.
    expect(card()).toBeVisible();
    await game.click(t('ui.cancel'));
    expect(card()).toBeVisible();
    await game.click(t('tutorial.skip'));
    await game.click(t('tutorial.skip.confirm'));
    expect(card()).toBeNull();
    expect(game.learnt()).toEqual({ done: ['shop'], over: true });
    game.play(20);
    expect(game.learnt()?.over).toBe(true);
  });

  it('comes with the sale of a company, and the next one starts without lessons', async () => {
    const game = setUp(makeSample('huge'), { learnt: done('shop', 'bill') });
    act(() => game.store.send({ type: 'sellCompany' }));
    game.play(1);
    expect(game.store.getState().phase).toBe('choosingShop');
    expect(card()).toBeNull();
    expect(game.learnt()).toEqual({ done: ['shop', 'bill'], over: true });
  });
});

describe('another visit', () => {
  it('goes on where the last one stopped', () => {
    const state = firstDay();
    state.tasks = [makeIssue({ buildingId: state.buildings[0]!.id }), ...state.tasks];
    const { storage, unmount } = setUp(state, { learnt: done('shop', 'bill') });
    expect(pointsAt()).toBe('18px 616px');
    const before = says();
    unmount();
    setUp(state, { storage });
    expect(says()).toBe(before);
    expect(screen.getByRole('img', { name: t('tutorial.progress', { done: 2, total: 5 }) })).toBeVisible();
  });

  it.each([['finished', { done: [], over: true }], ['new, with a company that is far ahead', undefined]] as const)(
    'has no lessons for a player who is %s', (_, learnt) => {
      setUp(learnt ? firstDay() : makeSample('busy'), learnt ? { learnt } : {});
      expect(card()).toBeNull();
    },
  );

  it.each([
    ['a second building', (state: GameState) => { state.buildings.push({ ...state.buildings[0]!, id: 'building-9' }); }],
    ['a worker', (state: GameState) => { state.workers = [makeWorker()]; }],
    // Seven days of 300 ticks.
    ['a week behind it', (state: GameState) => { state.tick = 2_100; }],
  ])('has no lessons for a company with %s, saved before there were any', (_, grow) => {
    const state = firstDay();
    const { unmount } = setUp(state);
    expect(card()).toBeVisible();
    unmount();
    grow(state);
    setUp(state);
    expect(card()).toBeNull();
  });

  it('still has them on the last day of the first week', () => {
    const state = firstDay();
    state.tick = 2_099;
    setUp(state);
    expect(card()).toBeVisible();
  });

  it('does not explain the shop twice, after a game over', () => {
    const { store, look } = setUp(firstDay(), { learnt: done('shop', 'bill') });
    act(() => store.replace(newCompany(8)));
    look();
    expect(card()).toBeNull();
    act(() => store.send({ type: 'chooseFirstShop', lotId: store.getState().town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id }));
    act(() => store.tick());
    look();
    expect(card()).toBeVisible();
  });
});
