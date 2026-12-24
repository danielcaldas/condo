/** The straight road of the engine's fixture: shops at 0 and 30, buildings at 7, 12, 33 and 36, the player at 0. */
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Worker } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { buildingNames, peopleNames } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { renderUi } from '../testing/render.tsx';

/** A Monday. */
const TODAY = 2_100;
const SATURDAY = TODAY + 5 * 300;
const nameOf = ({ nameIndex }: Pick<Worker, 'nameIndex'>) => nameAt(peopleNames, nameIndex);

function setUp(tick = TODAY) {
  const road = straightRoad();
  road.state.tick = tick;
  // By the second shop, so 1.2 seconds away for a worker who jumps there and 7.2 for the player.
  const leak = road.task('issue', 18, { place: 'end', issue: 'leakingPipe', dueTick: tick + 900 });
  let hired = 0;
  const worker = (x: number, more: Partial<Worker> = {}) => road.worker(x, { nameIndex: hired++, ...more });
  const stars = (maintenance: number) => ({ stars: { office: 0, cleaning: 0, maintenance } });
  const open = async () => {
    const ui = renderUi({ start: road.state });
    ui.clickOnMap(leak.buildingId!);
    const opener = screen.getByRole('button', { name: `${t('ui.send')}: Cano a pingar` });
    await ui.user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Quem vai? Cano a pingar' });
    const rows = () => within(dialog).queryAllByRole('listitem');
    const names = () => rows().map((row) => row.querySelector('strong')!.textContent);
    return { ...ui, opener, dialog, rows, names };
  };
  return { ...road, leak, worker, stars, open };
}

describe('who can go', () => {
  it('puts the quickest of the free first, then the busy, then whoever is away', async () => {
    const { worker, stars, open, task, assign, state } = setUp();
    const away = worker(36, { ...stars(3), absentToday: true });
    const busy = worker(36, stars(3));
    const slow = worker(0, stars(0));
    const far = worker(15, stars(3));
    const best = worker(0, stars(3));
    assign(busy, task('cleaning', 40, { place: 'end' }));
    expect(state.workers).toHaveLength(5);
    state.buildings.find(({ lotId }) => lotId === 'end')!.nameIndex = 5;
    const { names, rows, dialog } = await open();
    expect(within(dialog).getByText(buildingNames[5]!)).toBeVisible();
    expect(names()).toEqual([best, far, slow, busy, away].map(nameOf));
    // 1.2 s of road after the jump, and 18 s of work: 0.8 of that with 3 stars, twice with none.
    expect(rows()[0]).toHaveTextContent('Livre');
    expect(rows()[0]).toHaveTextContent('Pronto em cerca de 16 s');
    expect(within(rows()[0]!).getByRole('img', { name: '3 de 3 estrelas' })).toBeVisible();
    // 21 tiles by road, the same as through the shops.
    expect(rows()[1]).toHaveTextContent('Pronto em cerca de 19 s');
    expect(rows()[2]).toHaveTextContent('Pronto em cerca de 38 s');
    expect(within(rows()[2]!).getByRole('img', { name: '0 de 3 estrelas' })).toBeVisible();
    expect(rows()[3]).toHaveTextContent('A trabalhar: Limpeza das escadas');
    expect(rows()[4]).toHaveTextContent('Faltou hoje');
  }, 20_000);

  it('gives the time the engine then takes', async () => {
    const { worker, stars, open, state, leak } = setUp();
    worker(3, { ...stars(1), speedLevel: 2, trait: 'quick', specialty: 'water' });
    const { rows, user, store, tick } = await open();
    const said = Number(/cerca de (\d+) s/.exec(rows()[0]!.textContent!)![1]);
    await user.click(within(rows()[0]!).getByRole('button'));
    let ticks = 0;
    while (state.tasks.includes(leak) && ticks < 1_000) {
      tick();
      ticks += 1;
    }
    expect(store.sent).toHaveLength(1);
    expect(said).toBe(Math.ceil(ticks / 10));
  }, 20_000);

  it('counts with half the speed for whoever only gets there on Saturday', async () => {
    const { worker, open } = setUp(SATURDAY - 10);
    // There after 15 ticks, for 18 s of work at half speed.
    worker(0);
    expect((await open()).rows()[0]).toHaveTextContent('Pronto em cerca de 38 s');
  });

  it('offers everyone, whatever their department, and says who has the day off', async () => {
    const { worker, open } = setUp(SATURDAY);
    worker(0, { departments: ['office'], weekend: { sat: true, sun: false } });
    worker(0, { departments: ['maintenance'], weekend: { sat: false, sun: true } });
    const { rows, user, store } = await open();
    const [there, off] = rows().map((row) => within(row).getByRole('button'));
    expect(there).toHaveAttribute('aria-disabled', 'false');
    expect(rows()[1]).toHaveTextContent('De folga hoje');
    expect(off).toHaveAttribute('aria-disabled', 'true');
    expect(off).toHaveAccessibleDescription('De folga hoje');
    await user.click(off!);
    expect(store.sent).toEqual([]);
  });

  it('is not asked about a meeting, which only the player can attend', () => {
    const { task, state, leak } = setUp();
    task('meeting', 0, { place: 'end', dueTick: TODAY + 600 });
    const ui = renderUi({ start: state });
    ui.clickOnMap(leak.buildingId!);
    expect(screen.getByRole('button', { name: `Tratar: ${t('ui.task.meeting')}` })).toBeVisible();
    expect(screen.queryByRole('button', { name: `${t('ui.send')}: ${t('ui.task.meeting')}` })).toBeNull();
    expect(screen.getByRole('button', { name: `${t('ui.send')}: Cano a pingar` })).toBeVisible();
  });

  it('is nobody without workers', async () => {
    const { dialog } = await setUp().open();
    expect(dialog).toHaveTextContent(t('ui.send.nobody'));
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  });
});

describe('sending', () => {
  it('sends the worker, closes, and gives the focus back', async () => {
    const { worker, open, leak, state } = setUp();
    const ana = worker(0);
    const { dialog, user, store, opener, tick } = await open();
    expect(within(dialog).getByRole('button', { name: /^Enviar/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(store.sent).toEqual([{ type: 'assignWorker', workerId: ana.id, taskId: leak.id }]);
    expect(dialog).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    tick();
    expect(state.workers[0]!.job?.taskId).toBe(leak.id);
  });

  it('says what a busy worker leaves behind', async () => {
    const { worker, open, task, assign } = setUp();
    const busy = worker(0);
    assign(busy, task('cleaning', 10, { place: 'far' }));
    const { rows } = await open();
    const button = within(rows()[0]!).getByRole('button', { name: `Enviar ${nameOf(busy)}, que larga: Limpeza das escadas` });
    expect(button).toHaveTextContent('e larga a outra');
    expect(rows()[0]).toHaveTextContent('A caminho: Limpeza das escadas');
  });

  it('keeps every row in its place while the clock runs', async () => {
    const { worker, stars, open } = setUp();
    const quick = worker(0, stars(3));
    const slow = worker(0, stars(1));
    const { names, change, rows } = await open();
    change((state) => { state.workers[0]!.absentToday = true; });
    expect(names()).toEqual([quick, slow].map(nameOf));
    expect(rows()[0]).toHaveTextContent('Faltou hoje');
  });

  it('is over when somebody else takes the task, and says who', async () => {
    const { worker, open, leak } = setUp();
    worker(0);
    const { dialog, rows, change, user, store } = await open();
    change(() => { leak.assignee = 'player'; });
    expect(within(dialog).getByRole('status')).toHaveTextContent(t('ui.send.taken', { who: 'Tu' }));
    expect(within(rows()[0]!).getByRole('button')).toHaveAccessibleDescription(t('ui.send.taken', { who: 'Tu' }));
    await user.click(within(rows()[0]!).getByRole('button'));
    expect(store.sent).toEqual([]);
  });

  it('survives the task going away with its building, keyboard included', async () => {
    const { worker, open } = setUp();
    worker(0);
    const { dialog, change, user } = await open();
    change((state) => { state.tasks = []; state.buildings = state.buildings.slice(0, 1); state.workers[0]!.pos = { x: 9, y: 0 }; });
    // The window closed with its building, and the question with it.
    expect(dialog).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
  });

  it('says so when the task is done meanwhile', async () => {
    const { worker, open } = setUp();
    worker(0);
    const { dialog, change, user } = await open();
    change((state) => { state.tasks = []; });
    expect(dialog).toHaveTextContent(t('ui.send.gone'));
    expect(within(dialog).getByRole('button', { name: 'Fechar' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(dialog).not.toBeInTheDocument();
    // The row is gone as well, so the window takes the focus.
    expect(screen.getByRole('dialog')).toHaveFocus();
  });

  it('waits while the game is paused', async () => {
    const { worker, open, state } = setUp();
    worker(0);
    state.paused = true;
    const { rows, user, store } = await open();
    await user.click(within(rows()[0]!).getByRole('button'));
    expect(store.sent).toEqual([]);
    expect(within(rows()[0]!).getByRole('button')).toHaveAccessibleDescription(t('ui.cannotActNow'));
  });

  it('closes alone on Escape', async () => {
    const { worker, open } = setUp();
    worker(0);
    const { dialog, user, opener } = await open();
    await user.keyboard('{Escape}');
    expect(dialog).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(opener).toHaveFocus();
  });
});

it('moves through 100 workers with the arrow keys, Home and End', async () => {
  const { worker, open } = setUp();
  for (let i = 0; i < 100; i += 1) worker(0);
  const { dialog, rows, user } = await open();
  expect(rows()).toHaveLength(100);
  const buttons = within(dialog).getAllByRole('button', { name: /^Enviar/ });
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}');
  expect(buttons[1]).toHaveFocus();
  await user.keyboard('{End}{ArrowDown}');
  expect(buttons[99]).toHaveFocus();
  await user.tab();
  expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  act(() => buttons[99]!.focus());
  await user.keyboard('{Home}');
  expect(buttons[0]).toHaveFocus();
}, 20_000);
