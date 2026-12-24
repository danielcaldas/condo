import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { AngerEntry } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { lotById } from '../../engine/helpers.ts';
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
  expect(within(shown).getByText('Elevador')).toBeVisible();
  expect(within(shown).getByText('Alarme')).toBeVisible();
  expect(within(shown).queryByText(t('ui.building.pump'))).toBeNull();
  await game.user.click(within(shown).getByRole('button', { name: t('ui.building.show') }));
  expect(game.focusOn.mock.calls).toEqual([[lotById(state, building.lotId).tile]]);
}, 20_000);

it('puts the called meeting before everything, then promises, issues and the rest, each task once', () => {
  const { state, task, show, building } = setUp();
  const mid = { place: 'mid' } as const;
  const email = task('email', 4, { ...mid, dueTick: TODAY + 400 });
  const bill = task('bill', 5, { ...mid, dueTick: TODAY - 400 });
  const glass = task('issue', 8, { ...mid, issue: 'brokenGlass', dueTick: TODAY - 300 });
  const fire = task('issue', 60, { ...mid, issue: 'fire', dueTick: TODAY + 200 });
  const pipe = task('issue', 18, { ...mid, issue: 'leakingPipe', dueTick: TODAY - 900 });
  state.promises.push({ buildingId: building.id, taskId: pipe.id, dueTick: TODAY + 450 });
  const meeting = task('meeting', 0, { ...mid, dueTick: TODAY + 550 });
  task('email', 4, { place: 'near' });
  building.anger = 100;
  const { lists, window } = show();
  expect(lists()).toEqual([
    ['Antes de mais', [meeting.id]],
    ['Promessas por cumprir', [pipe.id]],
    // Severe first, however late the other is.
    ['Avarias', [fire.id, glass.id]],
    ['Por tratar', [bill.id, email.id]],
  ]);
  const called = within(window).getByRole('list', { name: 'Antes de mais' });
  expect(called).toHaveTextContent('Prazo: 55 s');
  expect(called).toHaveTextContent(t('ui.task.ifMissed', { reputation: 15 }));
  // Before the picture too.
  expect(called.compareDocumentPosition(window.querySelector('canvas')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(window).toHaveTextContent(t('ui.building.called', { limit: 100 }));
});

it('gives a promise its own deadline and price', () => {
  const { state, task, show, building } = setUp();
  const pipe = task('issue', 18, { place: 'mid', issue: 'leakingPipe', dueTick: TODAY - 900 });
  state.promises.push({ buildingId: building.id, taskId: pipe.id, dueTick: TODAY + 450 });
  const { window } = show();
  const promise = within(window).getByRole('list', { name: 'Promessas por cumprir' });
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
