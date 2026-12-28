/** The straight road of the engine's fixture: shops at 0 and 30, buildings at 7, 12, 33 and 36, the player at 0. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TaskKind } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { roadDistance } from '../../town/roads.ts';
import { Icon, type IconName } from '../clay/index.ts';
import { renderUi } from '../testing/render.tsx';

vi.mock('../../town/roads.ts', async (original) => {
  const roads = await original<typeof import('../../town/roads.ts')>();
  return { ...roads, roadDistance: vi.fn(roads.roadDistance) };
});

const FIRE = t('ui.issue.fire');
const TODAY = 3_000;

function setUp() {
  const road = straightRoad();
  road.state.tick = TODAY;
  const show = () => {
    const ui = renderUi({ start: road.state });
    ui.clickOnMap(road.state.buildings.find(({ lotId }) => lotId === 'mid')!.id);
    const window = screen.getByRole('dialog');
    const row = (name: string) => within(window).getAllByRole('listitem').find((item) => item.querySelector('strong')?.textContent === name)!;
    const start = (name: string) => within(row(name)).getAllByRole('button')[0]!;
    return { ...ui, window, row, start };
  };
  return { ...road, show };
}

const pipe = { place: 'mid', issue: 'leakingPipe', dueTick: TODAY + 900 } as const;

describe('a task', () => {
  it('says where it is, how far that is for the player and how long it takes', () => {
    const { task, show } = setUp();
    task('issue', 18, pipe);
    task('email', 4, { place: 'mid', dueTick: TODAY + 900 });
    const { row } = show();
    // 12 tiles at 5 a second.
    expect(row('Cano a pingar')).toHaveTextContent(`${t('ui.task.site', { travel: 3 })}, trabalho 18 s`);
    expect(row('Responder a email')).toHaveTextContent(`${t('ui.task.atShop')}, trabalho 4 s`);
  });

  it('measures the trip again from where the player has got to, and with faster vehicles', () => {
    const { state, task, show } = setUp();
    state.player.pos = { x: 28, y: 0 };
    task('issue', 18, pipe);
    task('email', 4, { place: 'mid', dueTick: TODAY + 900 });
    const { row, change } = show();
    expect(row('Cano a pingar')).toHaveTextContent(t('ui.task.site', { travel: 4 }));
    // To the second shop, 2 tiles away.
    expect(row('Responder a email')).toHaveTextContent('Loja a 1 s');
    change(() => { state.player.pos = { x: 32, y: 0 }; });
    // 20 tiles at 5 a second, and at 5 * 1.5.
    expect(row('Cano a pingar')).toHaveTextContent(t('ui.task.site', { travel: 4 }));
    change(() => { state.vehicleLevel = 2; });
    expect(row('Cano a pingar')).toHaveTextContent(t('ui.task.site', { travel: 3 }));
  });

  it('measures the trip again once there is a shop closer by', () => {
    const { state, task, show } = setUp();
    const [first, second] = state.shops;
    state.shops = [first!];
    state.player.pos = { x: 28, y: 0 };
    task('email', 4, { place: 'mid', dueTick: TODAY + 900 });
    const { row, change } = show();
    expect(row('Responder a email')).toHaveTextContent('Loja a 6 s');
    change(() => { state.shops = [first!, second!]; });
    expect(row('Responder a email')).toHaveTextContent('Loja a 1 s');
  });

  it('takes 10 seconds for a bill that is late, or will be on arrival', () => {
    const { state, task, show } = setUp();
    state.player.pos = { x: 12, y: 0 };
    // The shop is 24 ticks away.
    task('bill', 5, { place: 'mid', utility: 'power', dueTick: TODAY + 25 });
    task('bill', 5, { place: 'mid', utility: 'water', dueTick: TODAY + 24 });
    const { row } = show();
    expect(row('Pagar conta da luz')).toHaveTextContent('trabalho 5 s');
    expect(row(t('ui.task.bill.water'))).toHaveTextContent('trabalho 10 s');
  });

  it.each([
    ['Pagar conta', 'bill', 4], ['Responder a email', 'email', 3], ['Limpeza das escadas', 'cleaning', 3], ['Tratar de obra grande', 'majorRepair', 5],
  ] as const)('%s says how much anger each late day adds', (name, kind, anger) => {
    const { task, show } = setUp();
    const { dueTick } = task(kind as TaskKind, 5, { place: 'mid', dueTick: TODAY + 1 });
    const { row, change } = show();
    expect(row(name)).toHaveTextContent(t('ui.task.dailyIfLate', { anger }));
    change((state) => { state.tick = dueTick; });
    // Red from the first tick, like the words.
    expect(within(row(name)).getByText('Em atraso')).toHaveClass('bad');
    expect(row(name)).not.toHaveTextContent('Fora do prazo');
    expect(row(name)).toHaveTextContent(t('ui.task.daily', { anger }));
    expect(row(name)).toHaveTextContent('Em atraso');
  });

  it('says that only the player can go to a meeting', () => {
    const { task, show } = setUp();
    task('meeting', 0, { place: 'mid', dueTick: TODAY + 300 });
    expect(show().row(t('ui.task.meeting'))).toHaveTextContent(`${t('ui.task.site', { travel: 3 })}, ${t('ui.task.playerOnly')}`);
  });

  it.each([[24, true], [22, false]])('says whether a meeting due in %i ticks can still be reached: %s', async (left, reachable) => {
    const { state, task, show } = setUp();
    // 12 tiles are 24 ticks.
    task('meeting', 0, { place: 'mid', dueTick: TODAY + left });
    const { row, start, user, tick } = show();
    const lost = t('ui.task.tooFar', { travel: 3 });
    if (reachable) expect(row(t('ui.task.meeting'))).not.toHaveTextContent(lost);
    else expect(row(t('ui.task.meeting'))).toHaveTextContent(lost);
    // The engine agrees.
    await user.click(start(t('ui.task.meeting')));
    tick(30);
    expect(state.buildings).toHaveLength(reachable ? 4 : 3);
  });

  it('has the icon that the sign on the map has', () => {
    const { task, show } = setUp();
    task('issue', 18, pipe);
    task('issue', 60, { place: 'mid', issue: 'fire', dueTick: TODAY + 400 });
    const { row } = show();
    const drawing = (name: IconName) => render(<Icon name={name} />).container.querySelector('svg')!.innerHTML;
    expect(row('Cano a pingar').querySelector('svg')!.innerHTML).toBe(drawing('leakingPipe'));
    expect(row(FIRE).querySelector('svg')!.innerHTML).toBe(drawing('fire'));
  });

  it('stands out in words when it is severe, and counts the seconds down', () => {
    const { task, show } = setUp();
    task('issue', 60, { place: 'mid', issue: 'fire', dueTick: TODAY + 400 });
    task('issue', 8, { place: 'mid', issue: 'brokenGlass', dueTick: TODAY + 1_000 });
    const { row, change } = show();
    expect(row(FIRE)).toHaveTextContent('Grave');
    expect(row(FIRE)).toHaveTextContent(t('ui.task.dailyIfLate', { anger: 25 }));
    expect(row(FIRE)).toHaveTextContent('Prazo: 40 s');
    expect(row('Vidro partido')).not.toHaveTextContent('Grave');
    expect(row('Vidro partido')).toHaveTextContent(t('ui.task.dailyIfLate', { anger: 2 }));
    expect(row('Vidro partido')).toHaveTextContent('Faltam 3 dias');
    change((state) => { state.tick += 11; });
    expect(row(FIRE)).toHaveTextContent('Prazo: 39 s');
    // Everything counts down on its last day.
    change((state) => { state.tick = TODAY + 700; });
    expect(row('Vidro partido')).toHaveTextContent('Prazo: 30 s');
  });

  it('says who is on it, whether they are there yet, and how far along', async () => {
    const { state, task, worker, show } = setUp();
    task('issue', 18, pipe);
    const ana = worker(0, { nameIndex: 3 });
    const name = nameAt(peopleNames, 3);
    const { row, store, tick, start, user } = show();
    store.send({ type: 'assignWorker', workerId: ana.id, taskId: state.tasks[0]!.id });
    tick(12);
    // Half of the 24 ticks of the trip.
    expect(row('Cano a pingar')).toHaveTextContent(`${name}: a caminho`);
    expect(within(row('Cano a pingar')).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    tick(12 + 36);
    expect(row('Cano a pingar')).toHaveTextContent(`${name}: a trabalhar`);
    expect(within(row('Cano a pingar')).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20');
    // The only button left opens the person: it sends nothing.
    await user.click(start('Cano a pingar'));
    expect(store.sent).toHaveLength(1);
  });
});

describe('a task that waits for another', () => {
  function outage() {
    const all = setUp();
    const bill = all.task('bill', 5, { place: 'mid', utility: 'power', dueTick: TODAY - 1_000 });
    const power = all.task('issue', 35, { place: 'mid', issue: 'powerFailure', dueTick: TODAY + 100, blockedBy: bill.id });
    all.task('issue', 35, { place: 'mid', issue: 'waterFailure', dueTick: TODAY + 100, blockedBy: power.id });
    all.worker(0);
    return { ...all, bill, ui: all.show() };
  }

  it.each([t('ui.issue.powerFailure'), t('ui.issue.waterFailure')])('%s says which one is behind it all, and starts that one', async (name) => {
    const { bill, ui } = outage();
    expect(ui.row(name)).toHaveTextContent(t('ui.task.waiting', { task: 'Pagar conta da luz' }));
    expect(ui.row(name)).toHaveTextContent(`${t('ui.task.atShop')}, trabalho 10 s`);
    expect(ui.row(name)).toHaveTextContent(t('ui.task.dailyIfLate', { anger: 25 }));
    expect(ui.row('Pagar conta da luz')).not.toHaveTextContent(t('ui.task.waiting', { task: '' }).trim());
    await ui.user.click(ui.start(name));
    expect(ui.store.sent).toEqual([{ type: 'startTask', taskId: bill.id }]);
    ui.tick();
    expect(ui.row(name)).toHaveTextContent('Tu: a trabalhar');
  });

  it('sends a worker to the other one too', async () => {
    const { bill, ui, state } = outage();
    await ui.user.click(within(ui.row('Falta de luz')).getByRole('button', { name: `${t('ui.send')}: Pagar conta da luz` }));
    await ui.user.click(within(screen.getByRole('dialog', { name: /Pagar conta da luz/ })).getByRole('button', { name: /^Enviar/ }));
    expect(ui.store.sent).toEqual([{ type: 'assignWorker', workerId: state.workers[0]!.id, taskId: bill.id }]);
  });
});

describe('one click', () => {
  it('starts the task as the player, and a second click does nothing', async () => {
    const { state, task, show } = setUp();
    const { id } = task('issue', 18, pipe);
    const { start, user, store, tick } = show();
    const button = start('Cano a pingar');
    expect(button).toHaveAccessibleName('Tratar: Cano a pingar');
    await user.click(button);
    expect(store.sent).toEqual([{ type: 'startTask', taskId: id }]);
    tick();
    expect(state.player.job?.taskId).toBe(id);
    // The button is gone, and nothing took its place that a second click could press.
    expect(button).not.toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /Cano a pingar/ })).toBeNull();
    expect(store.sent).toHaveLength(1);
  });

  it('says beforehand what a busy player would drop', async () => {
    const { task, show } = setUp();
    task('issue', 18, pipe);
    task('cleaning', 10, { place: 'mid', dueTick: TODAY + 900 });
    const { start, user, tick } = show();
    expect(start('Limpeza das escadas')).toHaveTextContent(/^Tratar$/);
    await user.click(start('Cano a pingar'));
    tick();
    expect(start('Limpeza das escadas')).toHaveTextContent('e mudas de rumo');
    expect(start('Limpeza das escadas')).toHaveAccessibleName('Tratar e largar a viagem (\u00abCano a pingar\u00bb): Limpeza das escadas');
    tick(40);
    expect(start('Limpeza das escadas')).toHaveTextContent('e perdes trabalho');
    expect(start('Limpeza das escadas')).toHaveAccessibleName(`${t('ui.start.loseFrom', { task: 'Cano a pingar' })}: Limpeza das escadas`);
  });

  it('is not possible while the clock is stopped, and says so', async () => {
    const { state, task, show } = setUp();
    task('issue', 18, pipe);
    state.paused = true;
    const { start, user, store } = show();
    expect(start('Cano a pingar')).toHaveAccessibleDescription(t('ui.cannotActNow'));
    await user.click(start('Cano a pingar'));
    expect(store.sent).toEqual([]);
  });
});

it('passes the focus over what somebody already has', () => {
  const { state, task, worker, assign, show } = setUp();
  task('issue', 18, pipe);
  assign(worker(0), task('cleaning', 10, { place: 'mid', dueTick: TODAY + 1_000 }));
  task('email', 4, { place: 'mid', dueTick: TODAY + 1_100 });
  const { start, change } = show();
  act(() => start('Cano a pingar').focus());
  change(() => { state.tasks = state.tasks.slice(1); });
  expect(start('Responder a email')).toHaveFocus();
});

it('does not work out a trip twice while nobody moves', () => {
  const ui = renderUi({ start: 'huge' });
  const count = vi.mocked(roadDistance).mock;
  const before = count.calls.length;
  ui.clickOnMap(ui.store.getState().buildings[0]!.id);
  const first = count.calls.length - before;
  expect(first).toBeGreaterThan(0);
  // At most the shop and the building, against 8 shops.
  expect(first).toBeLessThanOrEqual(20);
  for (let i = 0; i < 10; i += 1) ui.change((state) => { state.tick += 1; });
  expect(count.calls.length - before).toBe(first);
});

describe('who is on a task', () => {
  const PIPE = 'Cano a pingar';
  const actions = (row: HTMLElement) => row.querySelector('.clay-row-end > div')!;
  const open = (who: string, task: string) => t('help.task.open', { who, task });

  it('has the two buttons while free, and one with the face and name of the worker on the way and at work', () => {
    const { state, task, worker, show } = setUp();
    task('issue', 18, pipe);
    const ana = worker(0, { nameIndex: 3 });
    const name = nameAt(peopleNames, 3);
    const { row, store, tick } = show();
    expect(within(row(PIPE)).getAllByRole('button')).toHaveLength(2);
    expect(row(PIPE).querySelector('.portrait')).toBeNull();
    store.send({ type: 'assignWorker', workerId: ana.id, taskId: state.tasks[0]!.id });
    for (const [ticks, phase] of [[1, 'travel'], [30, 'work']] as const) {
      tick(ticks);
      expect(ana.job?.phase).toBe(phase);
      const [button, ...others] = within(row(PIPE)).getAllByRole('button');
      expect(others).toEqual([]);
      expect(button).toHaveAccessibleName(open(name, PIPE));
      expect(button).toHaveTextContent(name);
      expect(button).toHaveAttribute('aria-disabled', 'false');
      expect(button!.querySelector('.portrait')).toHaveAttribute('width', '40');
      expect(actions(row(PIPE))).toHaveClass('task-actions', 'taken');
      expect(row(PIPE)).not.toHaveTextContent('Entregue');
    }
  });

  it('says it is the player with the workers icon, and offers no button', async () => {
    const { task, show } = setUp();
    task('issue', 18, pipe);
    const { row, start, user, tick } = show();
    await user.click(start(PIPE));
    tick();
    expect(within(row(PIPE)).queryByRole('button')).toBeNull();
    const mine = actions(row(PIPE)).firstElementChild!;
    expect(mine).toHaveTextContent(/^Tu$/);
    // Where the keyboard rests: not in the order of Tab, with a name, and Space does not scroll the window.
    expect(mine).toHaveAttribute('tabindex', '-1');
    expect(mine).toHaveAccessibleName(t('help.task.mine', { task: PIPE }));
    expect(fireEvent.keyDown(mine, { key: ' ' })).toBe(false);
    expect(mine.querySelector('svg')!.innerHTML).toBe(render(<Icon name="workers" />).container.querySelector('svg')!.innerHTML);
    expect(row(PIPE).querySelector('.portrait')).toBeNull();
  });

  it('keeps the narrower box of a meeting, which only the player attends', async () => {
    const { task, show } = setUp();
    task('meeting', 0, { place: 'mid', dueTick: TODAY + 300 });
    const { row, start, user, tick } = show();
    await user.click(start(t('ui.task.meeting')));
    tick();
    expect(actions(row(t('ui.task.meeting')))).toHaveClass('task-actions', 'alone', 'taken');
  });

  it('opens the person who is on it, even while the game is stopped', async () => {
    const { state, task, worker, assign, show } = setUp();
    assign(worker(0, { nameIndex: 3 }), task('cleaning', 10, { place: 'mid', dueTick: TODAY + 900 }));
    assign(worker(0, { nameIndex: 4 }), task('issue', 18, pipe));
    state.paused = true;
    const { row, user } = show();
    await user.click(within(row(PIPE)).getByRole('button'));
    const team = screen.getByRole('dialog', { name: t('ui.workers.title') });
    expect(within(team).getByRole('heading', { level: 3 })).toHaveTextContent(nameAt(peopleNames, 4));
  });

  it('shows on a task that waits who has what it waits for, and opens them', async () => {
    const { task, worker, assign, show } = setUp();
    const bill = task('bill', 5, { place: 'mid', utility: 'power', dueTick: TODAY - 1_000 });
    task('issue', 35, { place: 'mid', issue: 'powerFailure', dueTick: TODAY + 100, blockedBy: bill.id });
    assign(worker(0, { nameIndex: 3 }), bill);
    const { row, user } = show();
    const outage = t('ui.issue.powerFailure');
    await user.click(within(row(outage)).getByRole('button', { name: open(nameAt(peopleNames, 3), outage) }));
    expect(screen.getByRole('dialog', { name: t('ui.workers.title') })).toBeInTheDocument();
  });

  it('gives the focus of a row that a worker takes to the next one that can be started, never to a face', () => {
    const { state, task, worker, show } = setUp();
    task('issue', 18, pipe);
    task('cleaning', 10, { place: 'mid', dueTick: TODAY + 1_000 });
    task('email', 4, { place: 'mid', dueTick: TODAY + 1_100 });
    const [ana, rui, eva] = [worker(0, { nameIndex: 3 }), worker(0, { nameIndex: 4 }), worker(0, { nameIndex: 5 })];
    const { start, row, store, tick, window } = show();
    act(() => start(PIPE).focus());
    store.send({ type: 'assignWorker', workerId: ana.id, taskId: state.tasks[0]!.id });
    store.send({ type: 'assignWorker', workerId: rui.id, taskId: state.tasks[1]!.id });
    tick();
    expect(start('Responder a email')).toHaveFocus();
    expect(within(row(PIPE)).getAllByRole('button')).toHaveLength(1);
    // Nothing left to start: the focus waits on the window.
    store.send({ type: 'assignWorker', workerId: eva.id, taskId: state.tasks[2]!.id });
    tick();
    expect(window).toHaveFocus();
  });
});
