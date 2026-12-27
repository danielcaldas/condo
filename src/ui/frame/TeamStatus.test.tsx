import { act, render, screen, within } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameState, Worker } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { buildingNames, peopleNames } from '../../copy/names.ts';
import { makeIssue, makeTask, makeWorker } from '../../testing/make.ts';
import { type GameAccess, GameProvider } from '../game.tsx';
import { createFakeStore, type Start } from '../testing/fakeStore.ts';
import { renderUi } from '../testing/render.tsx';
import { TeamStatus } from './TeamStatus.tsx';

const WEDNESDAY = 2 * 300 + 50;
const wide = window.innerWidth;
const resize = (width: number) => act(() => {
  window.innerWidth = width;
  window.dispatchEvent(new Event('resize'));
});
beforeEach(() => { window.innerWidth = 1280; });
afterEach(() => { window.innerWidth = wide; });

const walk = { route: { path: [{ x: 0, y: 0 }, { x: 1, y: 0 }], teleportAfter: null, distance: 1 }, elapsedTicks: 0, totalTicks: 900 };
const job = (taskId: string, phase: 'travel' | 'work', elapsedTicks = 0, totalTicks = 100) =>
  ({ taskId, phase, elapsedTicks, totalTicks, attempt: 1 as const });

/** The early game with this team and nothing that needs anybody. */
function setUp(team: Partial<Worker>[], edit: (state: GameState) => void = () => {}) {
  const game = renderUi();
  game.change((state) => {
    state.tick = WEDNESDAY;
    state.tasks = [];
    state.workers = team.map((one, i) => makeWorker({ id: `w${i}`, nameIndex: i, pos: { ...state.player.pos }, ...one }));
    edit(state);
  });
  return game;
}
const team = () => screen.queryByRole('region', { name: t('team.label') });
const pills = () => (team() ? within(team()!).queryAllByRole('button') : []);
const named = (i: number, what: string) => t('team.open', { name: peopleNames[i]!, what });
const waiting = t('ui.workers.waiting');

it('is not there without employees', () => {
  setUp([]);
  expect(team()).toBeNull();
});

it('gives each of four employees a pill, in the order they were hired, and one pill to five', () => {
  const { change } = setUp([{}, {}, {}, {}]);
  expect(pills().map((pill) => pill.getAttribute('aria-label'))).toEqual([0, 1, 2, 3].map((i) => named(i, waiting)));
  change((state) => { state.workers.push(makeWorker({ id: 'w4', nameIndex: 4 })); });
  expect(pills()).toHaveLength(1);
  expect(pills()[0]).toHaveTextContent('5 livres');
});

it('says what each one is doing, with the words of the employees window, and how long it takes', () => {
  setUp([
    { job: job('door', 'travel', 10, 100), movement: walk }, { job: job('mail', 'work', 75, 100) }, { absentToday: true },
    { departments: [] },
  ], (state) => {
    const buildingId = state.buildings[0]!.id;
    state.buildings[0]!.nameIndex = 3;
    state.tasks = [
      makeIssue({ id: 'door', issue: 'stuckDoor', buildingId, assignee: 'w0' }),
      makeTask({ id: 'mail', kind: 'email', buildingId, assignee: 'w1' }),
    ];
  });
  const [door, mail, absent, unused] = pills();
  const going = `${t('ui.workers.travelling', { task: t('ui.issue.stuckDoor') })} · ${buildingNames[3]}`;
  const writing = `${t('ui.workers.working', { task: t('ui.task.email') })} · ${t('ui.workers.atShop')}`;
  expect(door).toHaveAccessibleName(named(0, going));
  expect(door).toHaveTextContent(going);
  expect(door).toHaveTextContent('9 s');
  expect(within(door!).getByRole('progressbar', { hidden: true })).toHaveAttribute('aria-valuenow', '10');
  expect(within(door!).getByRole('progressbar', { hidden: true })).toHaveClass('warning');
  expect(mail).toHaveAccessibleName(named(1, writing));
  expect(mail).toHaveTextContent('3 s');
  expect(within(mail!).getByRole('progressbar', { hidden: true })).toHaveClass('good');
  expect(absent).toHaveAccessibleName(named(2, t('ui.workers.absent')));
  expect(within(absent!).queryByRole('progressbar', { hidden: true })).toBeNull();
  expect(unused).toHaveAccessibleName(named(3, t('ui.workers.awaitingOrders')));
});

it('adds the team up: free, on the way, working, absent and off, leaving out what is zero', () => {
  const { change } = setUp([
    {}, { job: job('a', 'travel'), movement: walk }, { job: job('b', 'travel'), movement: walk }, { job: job('c', 'work') },
    { absentToday: true },
  ]);
  expect(pills()[0]).toHaveTextContent(/^1 livre, 2 a caminho, 1 a trabalhar, 1 faltou$/);
  expect(pills()[0]).toHaveAccessibleName(t('team.openAll', { totals: '1 livre, 2 a caminho, 1 a trabalhar, 1 faltou' }));
  change((state) => {
    // Saturday: whoever has a job finishes it, and only one comes in.
    state.tick = 5 * 300 + 50;
    state.workers[0]!.weekend.sat = true;
    state.workers[4]!.absentToday = false;
    state.workers[1]!.job = null;
    state.workers[2]!.job = null;
  });
  expect(pills()[0]).toHaveTextContent(/^1 livre, 1 a trabalhar, 3 de folga$/);
  change((state) => {
    for (const worker of state.workers) Object.assign(worker, { absentToday: true, job: null });
  });
  expect(pills()[0]).toHaveTextContent(/^5 faltaram$/);
});

it('shows the totals from the first employee on a narrow screen, and follows a resize', () => {
  setUp([{}, {}]);
  expect(pills()).toHaveLength(2);
  resize(1279);
  expect(pills()).toHaveLength(1);
  expect(pills()[0]).toHaveTextContent(/^2 livres$/);
  resize(1280);
  expect(pills()).toHaveLength(2);
});

/** Without the rest of the interface, which would render it again for reasons of its own. */
function renderAlone(start: Start) {
  const store = createFakeStore(start);
  const access = { store, subscribe: (listener: () => void) => store.subscribe(listener) } as unknown as GameAccess;
  const rendered = vi.fn();
  render(<GameProvider value={access}><Profiler id="team" onRender={rendered}><TeamStatus /></Profiler></GameProvider>);
  return { store, rendered };
}

it('follows a resize on its own', () => {
  const { store } = renderAlone('early');
  act(() => store.change((state) => { state.workers = [makeWorker(), makeWorker({ id: 'w1', nameIndex: 1 })]; }));
  expect(pills()).toHaveLength(2);
  resize(1279);
  expect(pills()).toHaveLength(1);
});

it('opens the person that was clicked, also from another one, and the whole team from the totals', async () => {
  const { user, change } = setUp([{}, {}]);
  await user.click(pills()[1]!);
  const window = screen.getByRole('dialog', { name: t('ui.workers.title') });
  expect(within(window).getByRole('heading', { name: peopleNames[1]! })).toBeVisible();
  await user.click(pills()[0]!);
  expect(within(window).getByRole('heading', { name: peopleNames[0]! })).toBeVisible();
  change((state) => {
    for (const i of [2, 3, 4]) state.workers.push(makeWorker({ id: `w${i}`, nameIndex: i }));
  });
  await user.click(pills()[0]!);
  expect(within(window).queryByRole('heading', { name: peopleNames[0]! })).toBeNull();
  expect(within(window).getAllByRole('listitem')).toHaveLength(5);
});

it('drops the pill of who is dismissed', () => {
  const { store, tick } = setUp([{}, {}]);
  store.send({ type: 'dismiss', workerId: 'w0' });
  tick();
  expect(pills().map((pill) => pill.getAttribute('aria-label'))).toEqual([named(1, t('ui.workers.returning'))]);
});

it('hides while choosing a shop, during a meeting and after a game over', () => {
  const { change } = setUp([{}]);
  change((state) => { state.meeting = { buildingId: state.buildings[0]!.id, complaints: [], current: 0, score: 0 }; });
  expect(team()).toBeNull();
  change((state) => { state.meeting = null; state.phase = 'gameOver'; });
  expect(team()).toBeNull();
  change((state) => { state.phase = 'choosingShop'; });
  expect(team()).toBeNull();
  change((state) => { state.phase = 'running'; });
  expect(pills()).toHaveLength(1);
});

it('with a huge team renders only when a number of the totals changes', () => {
  const { store, rendered } = renderAlone('huge');
  expect(store.getState().workers).toHaveLength(100);
  expect(pills()).toHaveLength(1);
  rendered.mockClear();

  // Progress moves and tasks change, but everyone goes on doing the same.
  act(() => store.change((state) => {
    state.tick += 1;
    for (const worker of state.workers) if (worker.job) worker.job.elapsedTicks += 1;
    state.tasks = [...state.tasks];
  }));
  expect(rendered).not.toHaveBeenCalled();

  act(() => store.change((state) => {
    const busy = state.workers.find((worker) => worker.job)!;
    busy.job = null;
    busy.absentToday = true;
  }));
  expect(rendered).toHaveBeenCalledTimes(1);
});
