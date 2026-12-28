import { act, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ANGER } from '../../config/balance.ts';
import type { AngerEntry } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { lotById } from '../../engine/helpers.ts';
import { taskName } from '../format.ts';
import { readHelp } from '../testing/help.ts';
import { renderUi } from '../testing/render.tsx';

const TODAY = 3_000;

function setUp() {
  const road = straightRoad();
  road.state.tick = TODAY;
  const building = road.state.buildings.find(({ lotId }) => lotId === 'mid')!;
  const show = () => {
    const ui = renderUi({ start: road.state });
    ui.clickOnMap(building.id);
    const window = screen.getByRole('dialog');
    const lists = () => within(window).getAllByRole('list')
      .map((list) => [list.getAttribute('aria-label'), [...list.querySelectorAll<HTMLElement>('[data-task]')].map(({ dataset }) => dataset.task)])
      .filter(([label]) => label !== null);
    return { ...ui, window, lists };
  };
  return { ...road, building, show };
}

it('shows the contract and anger, and finds the building on the map', async () => {
  const game = renderUi({ start: 'busy' });
  const state = game.store.getState();
  const building = state.buildings[0]!;
  game.change(() => { building.anger = 42; building.weeklyFeeCents = 12_300; building.size = 'L'; building.features = ['elevator', 'alarm']; });
  game.clickOnMap(building.id);
  const shown = screen.getByRole('dialog');
  expect(within(shown).getByRole('progressbar', { name: t('ui.building.anger') })).toHaveAttribute('aria-valuenow', '42');
  expect(shown).toHaveTextContent('42 / 100');
  expect(shown).toHaveTextContent(t('ui.building.at100', { limit: 100 }));
  expect(shown.textContent).toContain(formatMoney(12_300));
  expect(shown).toHaveTextContent('Grande');
  expect(within(shown).getByText('Elevador e alarme')).toBeVisible();
  await game.user.click(within(shown).getByRole('button', { name: t('ui.building.show') }));
  expect(game.focusOn.mock.calls).toEqual([[lotById(state, building.lotId).tile]]);
});

it('lists first what cannot wait: the meeting, then severe, promised or behind an outage, then the rest by deadline', () => {
  const { state, task, show, building } = setUp();
  const mid = { place: 'mid' } as const;
  const email = task('email', 4, { ...mid, dueTick: TODAY + 400 });
  const glass = task('issue', 8, { ...mid, issue: 'brokenGlass', dueTick: TODAY - 300 });
  const service = task('bill', 5, { ...mid, dueTick: TODAY - 400 });
  // At the same deadline, the one that can cut a supply.
  const water = task('bill', 5, { ...mid, utility: 'water', dueTick: TODAY - 400 });
  const power = task('bill', 5, { ...mid, utility: 'power', dueTick: TODAY + 150 });
  const outage = task('issue', 35, { ...mid, issue: 'powerFailure', dueTick: TODAY + 100, blockedBy: power.id });
  const fire = task('issue', 60, { ...mid, issue: 'fire', dueTick: TODAY + 200 });
  // Long overdue, but its promise is the later one.
  const pipe = task('issue', 18, { ...mid, issue: 'leakingPipe', dueTick: TODAY - 900 });
  state.promises.push({ buildingId: building.id, taskId: pipe.id, dueTick: TODAY + 450 });
  const meeting = task('meeting', 0, { ...mid, dueTick: TODAY + 550 });
  // Equal but for being older.
  const older = task('email', 4, { ...mid, dueTick: TODAY + 400 });
  older.createdTick = TODAY - 500;
  task('email', 4, { place: 'near' });
  building.anger = 100;
  const { lists, window } = show();
  expect(lists()).toEqual([
    ['Por tratar', [meeting, outage, power, fire, pipe, water, service, glass, older, email].map(({ id }) => id)],
  ]);
  const first = within(window).getAllByRole('listitem')[0]!;
  expect(first).toHaveTextContent('Prazo: 55 s');
  expect(first).toHaveTextContent(t('ui.task.ifMissed', { reputation: 15 }));
  expect(window).toHaveTextContent(t('ui.building.called', { limit: 100 }));
});

it('starts afresh with another building, even with the pointer on the list', async () => {
  const { state, task, show } = setUp();
  task('email', 4, { place: 'mid' });
  const bill = task('bill', 5, { place: 'near' });
  const { window, lists, user, clickOnMap } = show();
  await user.hover(within(window).getAllByRole('listitem')[0]!);
  clickOnMap(state.buildings.find(({ lotId }) => lotId === 'near')!.id);
  expect(lists()).toEqual([['Por tratar', [bill.id]]]);
  expect(window).not.toHaveTextContent('Responder a email');
});

it('starts at the top with another building, where what cannot wait is', () => {
  const { state, building, show } = setUp();
  const { window, clickOnMap, tick } = show();
  const body = window.querySelector('.window-body')!;
  body.scrollTop = 300;
  tick();
  expect(body.scrollTop).toBe(300);
  clickOnMap(state.buildings.find(({ id }) => id !== building.id)!.id);
  expect(body.scrollTop).toBe(0);
});

it('puts what workers have below what still needs somebody, with whatever waits for it', () => {
  const { task, show, worker, assign, start } = setUp();
  const mid = { place: 'mid' } as const;
  const bill = task('bill', 5, { ...mid, utility: 'power', dueTick: TODAY - 1_000 });
  const outage = task('issue', 35, { ...mid, issue: 'powerFailure', dueTick: TODAY + 100, blockedBy: bill.id });
  const own = task('issue', 60, { ...mid, issue: 'fire', dueTick: TODAY + 200 });
  const email = task('email', 4, { ...mid, dueTick: TODAY + 400 });
  assign(worker(5), bill);
  start(own);
  const { window } = show();
  const titles = (label: string) => [...within(window).getByRole('list', { name: label }).querySelectorAll('li strong:first-child')]
    .map((title) => title.textContent);
  // The player's own task stays where it was.
  expect(titles('Por tratar')).toEqual([taskName(own), taskName(email)]);
  expect(titles(t('ui.tasks.handed', { count: 2 }))).toEqual([taskName(bill), taskName(outage)]);
});

it('gives a promise its own deadline and price', () => {
  const { state, task, show, building } = setUp();
  const pipe = task('issue', 18, { place: 'mid', issue: 'leakingPipe', dueTick: TODAY - 900 });
  state.promises.push({ buildingId: building.id, taskId: pipe.id, dueTick: TODAY + 450 });
  const { window } = show();
  const promise = within(window).getByRole('listitem');
  expect(promise).toHaveTextContent('Prometido');
  expect(promise).toHaveTextContent('Prazo: 45 s');
  expect(promise).toHaveTextContent(t('ui.task.ifBroken', { anger: 40 }));
  // Late all the same, and adding anger every day.
  expect(promise).toHaveTextContent('Em atraso');
  expect(promise).toHaveTextContent(t('ui.task.daily', { anger: 5 }));
});

it('names the three tasks that angered the owners most, added up, and whether they are solved', () => {
  const { task, show, building } = setUp();
  const open = task('bill', 5, { place: 'mid', utility: 'water', dueTick: TODAY - 900 });
  const entry = (taskId: string, kind: AngerEntry['kind'], amount: number, issue: AngerEntry['issue'] = null) => ({ day: 9, taskId, kind, issue, amount });
  building.anger = 50;
  building.angerLog = [
    entry('task-900', 'email', 6), entry('task-901', 'cleaning', 9), entry(open.id, 'bill', 4),
    entry('task-902', 'issue', 15, 'fire'), entry(open.id, 'bill', 4), entry(open.id, 'bill', 4),
  ];
  const { window, change } = show();
  const causes = () => within(window).queryAllByRole('listitem').filter((item) => !item.querySelector('button')).map((item) => item.textContent);
  expect(causes()).toEqual([`+15 ${t('ui.issue.fire')} resolvido`, `+12 ${t('ui.task.bill.water')} por resolver`, '+9 Limpeza das escadas resolvido']);
  // The same choice as a meeting: the older of two equals, by number and not by spelling.
  change(() => { building.angerLog = ['task-1002', 'task-1001', 'task-1000', 'task-999'].map((id, i) => entry(id, 'issue', 5, (['fire', 'stuckDoor', 'deadLight', 'brokenGlass'] as const)[i]!)); });
  expect(causes()).toEqual(['+5 Vidro partido resolvido', '+5 Luz da escada fundida resolvido', '+5 Porta encravada resolvido']);
  change(() => { building.anger = 0; });
  expect(causes()).toEqual([]);
});

it('counts down to a promise about a bill, cut or not', () => {
  const { state, task, show, building } = setUp();
  const bill = task('bill', 5, { place: 'mid', utility: 'power', dueTick: TODAY - 310 });
  state.promises.push({ buildingId: building.id, taskId: bill.id, dueTick: TODAY + 450 });
  const { window, change } = show();
  const row = () => within(window).getAllByRole('listitem').find((item) => item.textContent!.startsWith('Pagar conta da luz'))!;
  for (const cut of ['Corte em 59 s', 'Luz cortada']) {
    expect(row()).toHaveTextContent('Prometido');
    expect(row()).toHaveTextContent('Prazo: 45 s');
    expect(row()).toHaveTextContent(cut);
    task('issue', 35, { place: 'mid', issue: 'powerFailure', dueTick: TODAY + 300, blockedBy: bill.id });
    change(() => {});
  }
});

it('does not call a broken promise solved', async () => {
  const { state, task, show, building } = setUp();
  const visit = task('inspection', 10, { place: 'mid', dueTick: TODAY + 5 });
  state.promises.push({ buildingId: building.id, taskId: visit.id, dueTick: TODAY + 5 });
  const { window, user, tick } = show();
  await user.hover(within(window).getByRole('listitem'));
  tick(10);
  expect(state.tasks).not.toContain(visit);
  const [row] = within(window).getAllByRole('listitem');
  expect(row).toHaveTextContent('Promessa falhada');
  expect(row).not.toHaveTextContent('Resolvido');
});

it('warns of the cut that a late power or water bill leads to', () => {
  const { task, show } = setUp();
  // Cut 3 days after the deadline, which was 1 day and 1 second ago.
  const bill = task('bill', 5, { place: 'mid', utility: 'power', dueTick: TODAY - 310 });
  const { window, change } = show();
  const row = () => within(window).getAllByRole('listitem')[0]!;
  expect(row()).toHaveTextContent('Corte em 59 s');
  change(() => { bill.dueTick = TODAY + 1; });
  expect(row()).not.toHaveTextContent('Corte');
  // From the very tick it is late: 3 days of 30 seconds.
  change(() => { bill.dueTick = TODAY; });
  expect(row()).toHaveTextContent('Corte em 90 s');
  change(() => { bill.dueTick = TODAY - 900; });
  expect(row()).toHaveTextContent('Em atraso');
  change(() => { bill.utility = null; bill.dueTick = TODAY - 310; });
  expect(row()).not.toHaveTextContent('Corte');
  change(() => { bill.utility = 'water'; });
  task('issue', 35, { place: 'mid', issue: 'waterFailure', dueTick: TODAY + 300, blockedBy: bill.id });
  change(() => {});
  const paying = within(window).getAllByRole('listitem').find((item) => item.textContent!.startsWith(t('ui.task.bill.water')))!;
  expect(paying).toHaveTextContent(t('ui.task.cut.water'));
});

it('says what a major repair earns', () => {
  const { task, show, building } = setUp();
  building.size = 'M';
  task('majorRepair', 10, { place: 'mid' });
  // Whatever space the browser's own format uses.
  expect(within(show().window).getByRole('listitem')).toHaveTextContent(t('ui.task.commission', { amount: formatMoney(20_000).replace(/\s/g, ' ') }));
});

it('says which supplies are off', () => {
  const { task, show } = setUp();
  task('issue', 35, { place: 'mid', issue: 'waterFailure' });
  task('issue', 35, { place: 'near', issue: 'powerFailure' });
  const { window } = show();
  expect(within(window).getByText(t('ui.building.noWater'))).toBeVisible();
  expect(within(window).queryByText('Sem luz')).toBeNull();
});

it('says when all is well', () => {
  expect(setUp().show().window).toHaveTextContent('Tudo em ordem');
});

describe('who is in this building', () => {
  const PIPE = 'Cano a pingar';
  const line = (window: HTMLElement) => within(window).getByRole('group', { name: t('help.building.who') });
  const faces = (window: HTMLElement) => within(line(window)).queryAllByRole('button').map((button) => button.getAttribute('aria-label'));
  const open = (nameIndex: number, task = PIPE) => t('help.task.open', { who: nameAt(peopleNames, nameIndex), task });
  const pipe = { place: 'mid', issue: 'leakingPipe', dueTick: TODAY + 900 } as const;

  it('keeps an empty line while nobody is there, under the facts', () => {
    const { task, show } = setUp();
    task('issue', 18, pipe);
    const { window } = show();
    expect(line(window)).toBeEmptyDOMElement();
    expect(line(window).previousElementSibling).toHaveClass('hero');
  });

  it('shows those on the way and at work here, and not those busy elsewhere or free', () => {
    const { task, show, worker, assign } = setUp();
    assign(worker(0, { nameIndex: 3 }), task('issue', 18, pipe));
    assign(worker(0, { nameIndex: 4 }), task('cleaning', 10, { place: 'near' }));
    worker(0, { nameIndex: 5 });
    const { window, tick, store } = show();
    expect(store.getState().workers[0]!.job!.phase).toBe('travel');
    expect(faces(window)).toEqual([open(3)]);
    expect(line(window).querySelector('.portrait')).toHaveAttribute('width', '28');
    tick(30);
    expect(store.getState().workers[0]!.job!.phase).toBe('work');
    expect(faces(window)).toEqual([open(3)]);
    tick(200);
    expect(faces(window)).toEqual([]);
  });

  it('shows four and how many more there are', () => {
    const { task, show, worker, assign } = setUp();
    for (let i = 0; i < 4; i += 1) assign(worker(0, { nameIndex: i }), task('issue', 18, pipe));
    const { window, change } = show();
    expect(faces(window)).toHaveLength(4);
    expect(line(window)).not.toHaveTextContent('+');
    change(() => { assign(worker(0, { nameIndex: 4 }), task('issue', 18, pipe)); });
    expect(faces(window)).toEqual([0, 1, 2, 3].map((i) => open(i)));
    expect(line(window)).toHaveTextContent('+1');
  });

  it('opens the person whose face is picked', async () => {
    const { task, show, worker, assign } = setUp();
    assign(worker(0, { nameIndex: 3 }), task('issue', 18, pipe));
    assign(worker(0, { nameIndex: 4 }), task('issue', 18, pipe));
    const { window, user } = show();
    await user.click(within(line(window)).getByRole('button', { name: open(4) }));
    const team = screen.getByRole('dialog', { name: t('ui.workers.title') });
    expect(within(team).getByRole('heading', { level: 3 })).toHaveTextContent(nameAt(peopleNames, 4));
  });

  it('keeps the keyboard in the line when the focused face leaves', () => {
    const { task, show, worker, assign } = setUp();
    const [ana, rui] = [worker(0, { nameIndex: 3 }), worker(0, { nameIndex: 4 })];
    assign(ana, task('issue', 18, pipe));
    assign(rui, task('issue', 18, pipe));
    const { window, change } = show();
    const button = (name: string) => within(line(window)).getByRole('button', { name });
    act(() => button(open(3)).focus());
    change((state) => { state.workers[0]!.job = null; });
    expect(button(open(4))).toHaveFocus();
    change((state) => { state.workers[1]!.job = null; });
    expect(window).toHaveFocus();
  });
});

it('explains anger next to it, with the cooling that balance.ts has', async () => {
  const cooling = ANGER as { coolPerCalmDay: number };
  const before = cooling.coolPerCalmDay;
  cooling.coolPerCalmDay = 7;
  const { show } = setUp();
  const { user, window } = show();
  await readHelp(user, window, t('ui.building.anger'), t('help.anger', { cool: 7 }));
  cooling.coolPerCalmDay = before;
  expect(t('help.anger', { cool: 7 })).toContain('7');
});

it('keeps the focus on the player\u2019s row until the task ends, then goes to the next', async () => {
  const { task, show } = setUp();
  const first = task('cleaning', 10, { place: 'mid', dueTick: TODAY + 900 });
  const second = task('email', 4, { place: 'mid', dueTick: TODAY + 1_000 });
  const { window, user, store, tick } = show();
  const button = (id: string) => window.querySelector<HTMLElement>(`[data-task="${id}"] button`)!;
  act(() => button(first.id).focus());
  await user.keyboard('{Enter}');
  tick();
  expect(window.querySelector(`[data-mine="${first.id}"]`)).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(store.sent).toHaveLength(1);
  tick(200);
  expect(button(second.id)).toHaveFocus();
});
