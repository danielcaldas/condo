import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { loseBuilding } from '../../engine/helpers.ts';
import type { GameState } from '../../contracts/types.ts';
import { taskName } from '../format.ts';
import { renderUi } from '../testing/render.tsx';
import { MOMENT } from './useStill.ts';

const TODAY = 3_000;

/** Three to do, not listed in the order of their deadlines. The player is in the shop. */
function setUp() {
  const road = straightRoad();
  road.state.tick = TODAY;
  const late = { place: 'near', dueTick: TODAY + 900 } as const;
  const second = road.task('email', 4, { place: 'mid', dueTick: TODAY + 500 });
  const third = road.task('bill', 5, late);
  const first = road.task('bill', 5, { place: 'far', dueTick: TODAY - 1 });
  road.task('cleaning', 10, late);
  return { ...road, first, second, third };
}

async function open(state: GameState) {
  const ui = renderUi({ start: state });
  const inbox = await ui.open('ui.inbox.title');
  const ids = (list = 'Por tratar') => [...within(inbox).getByRole('list', { name: list }).querySelectorAll<HTMLElement>('[data-task]')]
    .map(({ dataset }) => dataset.task);
  /** The rows of a list, also those that somebody has and that have no `data-task` any more. */
  const rows = (list = 'Por tratar') => within(within(inbox).getByRole('list', { name: list })).getAllByRole('listitem');
  const button = (id: string, which = 0) => inbox.querySelectorAll<HTMLElement>(`[data-task="${id}"] button`)[which]!;
  /** What stands in a row that the player has, in the place of its buttons. */
  const mine = (id: string) => inbox.querySelector<HTMLElement>(`[data-mine="${id}"]`)!;
  return { ...ui, inbox, ids, rows, button, mine };
}

it('lists the bills and emails of every building, most urgent first, and starts the one that is picked', async () => {
  const { state, first, second, third } = setUp();
  const { ids, button, user, store, inbox } = await open(state);
  expect(ids()).toEqual([first.id, second.id, third.id]);
  expect(within(inbox).getAllByRole('listitem')[0]).toHaveTextContent('Em atraso');
  await user.click(button(second.id));
  expect(store.sent).toEqual([{ type: 'startTask', taskId: second.id }]);
});

it('shows bills or emails alone, with how many there are', async () => {
  const { state, first, second, third } = setUp();
  const { ids, user } = await open(state);
  expect(screen.getByRole('tab', { name: 'Tudo3' })).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('tab', { name: 'Contas2' }));
  expect(ids()).toEqual([first.id, third.id]);
  await user.click(screen.getByRole('tab', { name: 'Emails1' }));
  expect(ids()).toEqual([second.id]);
});

it('says when there is nothing to do', async () => {
  const { state } = setUp();
  state.tasks = [];
  expect((await open(state)).inbox).toHaveTextContent('Nada por ler');
});

describe('one after another', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('needs only the Enter key: the focus waits on the task and then goes to the next', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { state, first, second, third } = setUp();
    const { button, mine, user, store, tick, ids } = await open(state);
    const started = (...tasks: typeof first[]) => tasks.map(({ id }) => ({ type: 'startTask', taskId: id }));
    button(first.id).focus();
    for (const [done, task, next, ticks] of [[[], first, second, 100], [[first], second, third, 40]] as const) {
      expect(button(task.id)).toHaveFocus();
      await user.keyboard('{Enter}');
      tick(ticks - 1);
      vi.advanceTimersByTime(MOMENT);
      // The player has it: the focus stays on the row, on something that does nothing, however long after.
      expect(mine(task.id)).toHaveFocus();
      await user.keyboard('{Enter}');
      await user.keyboard(' ');
      expect(store.sent).toEqual(started(...done, task));
      expect(state.player.job?.taskId).toBe(task.id);
      tick(2);
      expect(ids()).not.toContain(task.id);
      expect(button(next.id)).toHaveFocus();
      // This one was meant for the task that has just gone.
      await user.keyboard('{Enter}');
      expect(store.sent).toEqual(started(...done, task));
      vi.advanceTimersByTime(MOMENT);
    }
    expect(button(third.id)).toHaveFocus();
    expect(store.sent).toEqual([first, second].map(({ id }) => ({ type: 'startTask', taskId: id })));
    await user.keyboard('{Enter}');
    tick(60);
    expect(screen.getByRole('dialog')).toHaveFocus();
  });

  it('puts what a worker has below, and the focus on the next one to do', async () => {
    const { state, worker, first, second, third } = setUp();
    worker(0);
    const { ids, rows, button, user, store, tick, inbox } = await open(state);
    button(first.id, 1).focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');
    expect(store.sent).toEqual([{ type: 'assignWorker', workerId: state.workers[0]!.id, taskId: first.id }]);
    tick();
    expect(ids()).toEqual([second.id, third.id]);
    expect(rows(t('ui.tasks.handed', { count: 1 }))).toHaveLength(1);
    // Still on "send someone", to hand out the next.
    expect(button(second.id, 1)).toHaveFocus();
    expect(inbox).toBeVisible();
  });

  it('goes on below the row that went away, not back to the top', async () => {
    const { state, first, second, third } = setUp();
    const { button, change } = await open(state);
    button(second.id).focus();
    change(() => { state.tasks = state.tasks.filter((task) => task !== second); });
    expect(button(third.id)).toHaveFocus();
    change(() => { state.tasks = state.tasks.filter((task) => task !== third); });
    expect(button(first.id)).toHaveFocus();
  });

  it('keeps the focus on the player\u2019s row when the list is sorted again', async () => {
    const { state, task, third } = setUp();
    const { button, mine, rows, user, store, tick, change } = await open(state);
    button(third.id).focus();
    await user.keyboard('{Enter}');
    tick();
    expect(mine(third.id)).toHaveFocus();
    const row = mine(third.id).closest('li')!;
    const place = () => rows().indexOf(row);
    const before = place();
    change(() => { task('bill', 5, { place: 'far', dueTick: TODAY - 100 }); });
    expect(place()).not.toBe(before);
    expect(mine(third.id)).toHaveFocus();
    change(() => { third.dueTick = TODAY - 500; });
    expect(place()).toBe(0);
    expect(mine(third.id)).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(store.sent).toHaveLength(1);
  });

  it('keeps the player\u2019s row on the page, however far down it is sorted', async () => {
    const { state, task } = setUp();
    state.tasks = [];
    const emails = Array.from({ length: 30 }, (_, i) => task('email', 4, { dueTick: TODAY + 600 + i }));
    const { button, mine, rows, user, tick, change, inbox } = await open(state);
    button(emails[29]!.id).focus();
    await user.keyboard('{Enter}');
    tick();
    change(() => { task('email', 4, { dueTick: TODAY + 100 }); });
    expect(mine(emails[29]!.id)).toHaveFocus();
    expect(rows()).toHaveLength(31);
    expect(inbox).not.toHaveTextContent('E mais');
  });

  it('goes on to the next row, not back to the top, when the player drops the task', async () => {
    const { state, first, second, third } = setUp();
    const { button, mine, user, tick, change } = await open(state);
    button(second.id).focus();
    await user.keyboard('{Enter}');
    tick();
    expect(mine(second.id)).toHaveFocus();
    change((game) => { game.player.job = null; game.player.movement = null; second.assignee = null; });
    expect(button(third.id)).toHaveFocus();
    expect(button(first.id)).not.toHaveFocus();
  });

  it('keeps the row the player is on where it was', async () => {
    const { state, second } = setUp();
    const { rows, button, user, tick } = await open(state);
    const before = rows();
    await user.click(button(second.id));
    tick();
    expect(rows()).toEqual(before);
    expect(rows()[1]).toHaveTextContent('Tu: a');
    expect(within(rows()[1]!).queryByRole('button')).toBeNull();
  });
});

describe('while the pointer is on the list', () => {
  const placed = (list: HTMLElement) => within(list).getAllByRole('listitem').map((row) => row.textContent);

  it('leaves every row where it is, done or handed over, until the pointer goes away', async () => {
    const { state, task, worker, first, second, third } = setUp();
    const ana = worker(0);
    const { ids, rows: listed, button, user, store, tick, inbox, change } = await open(state);
    const list = within(inbox).getByRole('list', { name: 'Por tratar' });
    await user.hover(button(third.id));
    const [, middle, last] = within(list).getAllByRole('listitem');
    change(() => { state.tasks = state.tasks.filter((other) => other !== first); });
    store.send({ type: 'assignWorker', workerId: ana.id, taskId: second.id });
    tick();
    const urgent = task('bill', 5, { place: 'far', dueTick: TODAY - 100 });
    change(() => {});
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('Resolvido');
    // As many lines as before, though hidden: the row must stay as high.
    expect(rows[0]!.querySelectorAll('.task-line')).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Em atraso');
    expect(within(rows[0]!).queryByRole('button')).toBeNull();
    expect(rows[1]).toBe(middle);
    expect(within(middle!).getByRole('button')).toHaveAccessibleName(t('help.task.open', { who: nameAt(peopleNames, ana.nameIndex), task: taskName(second) }));
    expect(rows[2]).toBe(last);
    // New ones last, however urgent.
    expect(ids()).toEqual([third.id, urgent.id]);
    // Not in both lists.
    expect(within(inbox).queryByRole('heading', { name: /entregues/ })).toBeNull();

    await user.unhover(button(third.id));
    await user.hover(screen.getByRole('button', { name: 'Computador' }));
    expect(ids()).toEqual([urgent.id, third.id]);
    expect(listed(t('ui.tasks.handed', { count: 1 }))).toEqual([middle]);
    expect(placed(list).join()).not.toContain('Resolvido');
  });

  it('does not call the mail of a lost building solved', async () => {
    const { state, second } = setUp();
    const { button, user, change, inbox } = await open(state);
    await user.hover(button(second.id));
    change(() => loseBuilding({ state, emit: () => {} }, second.buildingId!));
    const row = within(inbox).getAllByRole('listitem')[1]!;
    expect(row).toHaveTextContent(t('ui.buildings.gone'));
    expect(row).not.toHaveTextContent('Resolvido');
  });

  it('moves the keyboard on when the task is done all the same', async () => {
    const { state, first, second } = setUp();
    const { button, user, tick } = await open(state);
    await user.click(button(first.id));
    tick(102);
    expect(button(second.id)).toHaveFocus();
  });

  it('passes the focus over what a worker has taken meanwhile', async () => {
    const { state, worker, first, second, third } = setUp();
    worker(0);
    const { rows, button, user, store, tick, change } = await open(state);
    await user.hover(button(first.id));
    button(first.id).focus();
    store.send({ type: 'assignWorker', workerId: state.workers[0]!.id, taskId: second.id });
    tick();
    expect(within(rows()[1]!).getByRole('button')).toHaveAccessibleName(t('help.task.open', { who: nameAt(peopleNames, state.workers[0]!.nameIndex), task: taskName(second) }));
    change(() => { state.tasks = state.tasks.filter((other) => other !== first); });
    expect(button(third.id)).toHaveFocus();
  });

  it('starts afresh with another tab', async () => {
    const { state, first, third } = setUp();
    const { ids, button, user, change } = await open(state);
    await user.hover(button(first.id));
    change(() => { state.tasks = state.tasks.filter((other) => other !== first); });
    screen.getByRole('tab', { name: /^Tudo/ }).focus();
    await user.keyboard('{ArrowRight}');
    expect(ids()).toEqual([third.id]);
    expect(screen.getByRole('tabpanel')).not.toHaveTextContent('Resolvido');
  });
});

it('has the major repairs too, which are also arranged at the shop, but not what is done on site', async () => {
  const { state, task } = setUp();
  const repair = task('majorRepair', 10, { dueTick: TODAY + 100 });
  task('issue', 60, { issue: 'fire' });
  const { ids, user } = await open(state);
  expect(screen.getByRole('button', { name: t('ui.inbox.title') })).toHaveAccessibleDescription('4');
  await user.click(screen.getByRole('tab', { name: 'Obras1' }));
  expect(ids()).toEqual([repair.id]);
});

it('says what lateness costs only once it is late: the list is long', async () => {
  const { state } = setUp();
  const { inbox } = await open(state);
  const [late, soon] = within(inbox).getAllByRole('listitem');
  expect(late).toHaveTextContent(t('ui.task.daily', { anger: 4 }));
  expect(soon).toHaveTextContent('trabalho 4 s');
  expect(soon).not.toHaveTextContent('+3');
});

it('shows ten of what workers have, and says how many more there are', async () => {
  const { state, task, worker } = setUp();
  const { id } = worker(0);
  for (let i = 0; i < 12; i += 1) task('email', 4, { dueTick: TODAY + 600 + i }).assignee = id;
  const { rows, inbox } = await open(state);
  expect(rows(t('ui.tasks.handed', { count: 12 }))).toHaveLength(10);
  expect(inbox).toHaveTextContent('E mais 2.');
});

it('shows 30 at a time', async () => {
  const { state, task } = setUp();
  for (let i = 0; i < 40; i += 1) task('email', 4, { dueTick: TODAY + 600 + i });
  const { ids, user, inbox } = await open(state);
  expect(ids()).toHaveLength(30);
  expect(inbox).toHaveTextContent('E mais 13');
  await user.click(screen.getByRole('button', { name: 'Mostrar mais 13' }));
  expect(ids()).toHaveLength(43);
  expect(screen.queryByRole('button', { name: /^Mostrar mais/ })).toBeNull();
  expect(inbox).toHaveFocus();
  // And again after a look at another tab.
  await user.click(screen.getByRole('tab', { name: /^Contas/ }));
  await user.click(screen.getByRole('tab', { name: /^Tudo/ }));
  expect(ids()).toHaveLength(30);
});
