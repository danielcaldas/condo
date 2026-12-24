import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { t } from '../../copy/index.ts';
import { buildingNames } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { renderUi } from '../testing/render.tsx';

vi.mock('../pictures/index.ts', async (original) => ({
  ...await original<object>(),
  BuildingPicture: (props: { id: string; size: string; front: string }) => (
    <span data-testid="picture">{`${props.id} ${props.size} ${props.front}`}</span>
  ),
}));

it('shows each building as it stands on the map: its size, and its door on the side of the road', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.buildings = state.buildings.slice(0, 3);
    const lots = state.town.districts.flatMap((district) => district.lots);
    // The road to the east, to the south and to the west of the lot.
    [[1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], i) => {
      const building = state.buildings[i]!;
      Object.assign(building, { id: `b${i}`, size: (['S', 'M', 'L'] as const)[i], anger: 90 - i });
      const lot = lots.find(({ id }) => id === building.lotId)!;
      lot.access = { x: lot.tile.x + dx!, y: lot.tile.y + dy! };
    });
  });
  const list = within(await game.open('ui.buildings.title'));
  expect(list.getAllByTestId('picture').map(({ textContent }) => textContent)).toEqual(['b0 S r', 'b1 M l', 'b2 L l']);
});

describe('trouble', () => {
  const TODAY = 3_000;
  const rowsOf = (list: HTMLElement) => within(list).getAllByRole('listitem');
  const namesOf = (list: HTMLElement) => rowsOf(list).map((row) => (row.querySelector('button, strong')!).textContent);

  /** The four buildings of the straight road, named 0 to 3 in the order near, mid, far, end. */
  function setUp() {
    const road = straightRoad();
    road.state.tick = TODAY;
    road.state.buildings.forEach((building, i) => { building.nameIndex = i; });
    const named = (...indexes: number[]) => indexes.map((i) => buildingNames[i]);
    return { ...road, named };
  }

  it('comes first, and says what it is: meeting, severe with nobody on it, late, then the angriest', async () => {
    const { state, task, worker, assign, named } = setUp();
    const later = { dueTick: TODAY + 1_500 };
    // Handed over, so it can wait; but it is the angriest of the rest.
    assign(worker(0), task('issue', 60, { place: 'near', issue: 'fire', ...later }));
    task('email', 4, { place: 'mid', dueTick: TODAY - 1 });
    task('bill', 5, { place: 'mid', dueTick: TODAY - 1 });
    task('issue', 45, { place: 'far', issue: 'elevatorCrash', ...later });
    task('cleaning', 10, { place: 'far', dueTick: TODAY - 1 });
    // One tick went by handing the fire over.
    task('meeting', 0, { place: 'end', dueTick: TODAY + 132 });
    state.buildings.forEach((building, i) => { building.anger = [90, 50, 10, 100][i]!; });
    const game = renderUi({ start: state });
    const list = await game.open('ui.buildings.title');
    expect(namesOf(list)).toEqual(named(3, 2, 1, 0));
    ['Assembleia: 14 s', 'Queda do elevador', '2 em atraso', t('ui.buildings.handled', { issue: t('ui.issue.fire') })]
      .forEach((says, i) => expect(rowsOf(list)[i]).toHaveTextContent(says));
    // On its icon: the meeting and the severe one with nobody on it.
    expect(screen.getByRole('button', { name: t('ui.buildings.title') })).toHaveAccessibleDescription('2');

    game.change(() => { state.tasks = state.tasks.filter(({ kind }) => kind === 'email').map((email) => ({ ...email, dueTick: TODAY + 100 })); });
    expect(namesOf(list)).toEqual(named(1, 3, 0, 2));
    expect(rowsOf(list)[0]).toHaveTextContent('Por tratar: 1');
    expect(rowsOf(list)[1]).toHaveTextContent('Em ordem');
    expect(screen.getByRole('button', { name: t('ui.buildings.title') })).not.toHaveAccessibleDescription();
  }, 20_000);

  it('puts the meeting that starts soonest before the others', async () => {
    const { state, task, named } = setUp();
    task('meeting', 0, { place: 'near', dueTick: TODAY + 500 });
    task('meeting', 0, { place: 'mid', dueTick: TODAY + 100 });
    state.buildings[0]!.anger = 100;
    state.buildings[1]!.anger = 99;
    const list = await renderUi({ start: state }).open('ui.buildings.title');
    expect(namesOf(list).slice(0, 2)).toEqual(named(1, 0));
  });

  it('is handed over when a worker has the bill behind it', async () => {
    const { state, task, worker, assign } = setUp();
    const bill = task('bill', 5, { place: 'near', utility: 'power', dueTick: TODAY + 100 });
    task('issue', 35, { place: 'near', issue: 'powerFailure', dueTick: TODAY + 100, blockedBy: bill.id });
    const game = renderUi({ start: state });
    const list = await game.open('ui.buildings.title');
    expect(rowsOf(list)[0]).toHaveTextContent(/Falha de luz(?!,)/);
    game.change(() => { assign(worker(0), bill); });
    expect(rowsOf(list)[0]).toHaveTextContent(t('ui.buildings.handled', { issue: 'Falha de luz' }));
  });

  it('does not move the rows while the pointer is on them', async () => {
    const { state, task, named } = setUp();
    state.buildings.forEach((building, i) => { building.anger = 40 - i; });
    const game = renderUi({ start: state });
    const list = await game.open('ui.buildings.title');
    await game.user.hover(within(list).getByRole('button', { name: named(1)[0]! }));
    game.change(() => {
      task('meeting', 0, { place: 'end', dueTick: TODAY + 500 });
      state.buildings = state.buildings.slice(1);
    });
    expect(namesOf(list)).toEqual(named(0, 1, 2, 3));
    expect(rowsOf(list)[0]).toHaveTextContent(t('ui.buildings.gone'));
    expect(within(rowsOf(list)[0]!).queryByRole('button')).toBeNull();
    // The place holds, the news does not wait.
    expect(rowsOf(list)[3]).toHaveTextContent('Assembleia: 50 s');
    await game.user.hover(screen.getByRole('button', { name: 'Computador' }));
    expect(namesOf(list)).toEqual(named(3, 1, 2));
  });

  it('is still yours when it only left the chosen tab, and can be opened', async () => {
    const game = renderUi({ start: 'busy' });
    const state = game.store.getState();
    const late = state.buildings[0]!;
    late.nameIndex = 0;
    const like = state.tasks[0]!;
    game.change(() => {
      state.tasks = [{ ...like, id: 'x', kind: 'email', issue: null, utility: null, blockedBy: null, assignee: null, buildingId: late.id, dueTick: state.tick }];
    });
    const list = await game.open('ui.buildings.title');
    await game.user.click(screen.getByRole('tab', { name: 'Com atrasos1' }));
    await game.user.hover(within(list).getByRole('button', { name: buildingNames[0]! }));
    game.change(() => { state.tasks = []; });
    expect(rowsOf(list)[0]).toHaveTextContent('Em ordem');
    await game.user.click(within(list).getByRole('button', { name: buildingNames[0]! }));
    expect(screen.getByRole('dialog', { name: buildingNames[0]! })).toBeVisible();
  }, 20_000);

  it('leaves the keyboard on the next building when the row with the focus goes away', async () => {
    const { state, named } = setUp();
    state.buildings.forEach((building, i) => { building.anger = 40 - i; });
    const game = renderUi({ start: state });
    const list = await game.open('ui.buildings.title');
    const button = (i: number) => within(list).getByRole('button', { name: named(i)[0]! });
    act(() => button(1).focus());
    game.change(() => { state.buildings = state.buildings.filter(({ nameIndex }) => nameIndex !== 1); });
    expect(button(2)).toHaveFocus();
    act(() => button(3).focus());
    game.change(() => { state.buildings = state.buildings.filter(({ nameIndex }) => nameIndex !== 3); });
    expect(button(2)).toHaveFocus();
    game.change(() => { state.buildings = []; });
    expect(list).toHaveFocus();
  });

  it('can be listed alone once there are too many buildings to see at once', async () => {
    const game = renderUi({ start: 'busy' });
    const state = game.store.getState();
    const [a, b, c] = state.buildings;
    const like = state.tasks[0]!;
    game.change(() => {
      const base = { ...like, assignee: null, blockedBy: null, utility: null, issue: null, dueTick: state.tick + 900 };
      state.workers = [];
      state.tasks = [
        { ...base, id: 'x', kind: 'issue', issue: 'fire', buildingId: a!.id }, { ...base, id: 'y', kind: 'email', buildingId: b!.id, dueTick: state.tick },
        { ...base, id: 'z', kind: 'meeting', buildingId: c!.id },
      ];
      state.player.job = null;
      state.player.movement = null;
      a!.nameIndex = 0;
      b!.nameIndex = 1;
      c!.nameIndex = 2;
    });
    const list = await game.open('ui.buildings.title');
    expect(rowsOf(list)).toHaveLength(8);
    await game.user.click(screen.getByRole('tab', { name: 'Urgentes2' }));
    expect(namesOf(list)).toEqual([buildingNames[2], buildingNames[0]]);
    await game.user.click(screen.getByRole('tab', { name: 'Com atrasos1' }));
    expect(namesOf(list)).toEqual([buildingNames[1]]);
    game.change(() => { state.tasks = []; });
    expect(list).toHaveTextContent(t('ui.buildings.none'));
    game.change(() => { state.buildings = state.buildings.slice(0, 7); });
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    // Down to what fits without looking for it, the tabs would only be in the way.
    game.change(() => { state.buildings = state.buildings.slice(0, 6); });
    expect(screen.queryByRole('tab')).toBeNull();
    expect(rowsOf(list)).toHaveLength(6);
  }, 20_000);
});
