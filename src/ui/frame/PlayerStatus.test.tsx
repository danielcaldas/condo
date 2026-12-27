/** The straight road of the engine's fixture: shops at 0 and 30, a building at 12, the player at 0. */
import { act, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { buildingNames } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { newCompany } from '../../app/store.ts';
import { renderUi } from '../testing/render.tsx';

const status = () => screen.getByRole('region', { name: t('ui.player') });
/** What the pill says while the player is free, without the picture and what is under it. */
const free = () => status().querySelector('.player-free')!.textContent;
const picture = () => within(status()).getByRole('button', { name: /ficha/ });
const bar = () => within(status()).queryByRole('meter');
/** Only the message: what a screen reader is told. */
const region = () => status().querySelector('[role="log"]')!;
const spoken = () => region().textContent;

function setUp() {
  const { state, task } = straightRoad();
  state.tick = 3_000;
  const leak = task('issue', 18, { place: 'mid', issue: 'leakingPipe' });
  const building = state.buildings.find(({ id }) => id === leak.buildingId)!;
  building.nameIndex = 0;
  const ui = renderUi({ start: state });
  const begin = () => {
    ui.store.send({ type: 'startTask', taskId: leak.id });
    ui.tick();
  };
  return { ...ui, state, task, leak, begin };
}

const up = { type: 'skillUp', department: 'cleaning', level: 2 } as const;
const UP = t('player.levelUp', { department: 'Limpeza', level: 2 });
const level = (n: number) => t('player.level', { level: n });
const MAINTENANCE = t('ui.department.maintenance');

it('says when the player has nothing to do, and offers nothing', () => {
  setUp();
  expect(status().textContent).toBe(t('ui.player.idle'));
  // Only the picture.
  expect(within(status()).getAllByRole('button')).toEqual([picture()]);
});

it('follows the player there and through the work', () => {
  const { begin, tick } = setUp();
  begin();
  tick(11);
  expect(status()).toHaveTextContent('Cano a pingar');
  expect(status()).toHaveTextContent(buildingNames[0]!);
  // 12 of the 24 ticks it takes to walk 12 tiles.
  expect(status()).toHaveTextContent('A caminho, mais 2 s');
  expect(within(status()).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  expect(status()).toHaveTextContent('Ficas a meio do caminho.');
  tick(13);
  expect(status()).toHaveTextContent('A trabalhar');
  expect(status()).toHaveTextContent(t('ui.player.loseNothing'));
  tick(44);
  expect(status()).toHaveTextContent('A trabalhar, mais 14 s');
  expect(within(status()).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  expect(status()).toHaveTextContent('Perdes 4 s de trabalho.');
  tick(135);
  expect(status()).toHaveTextContent(t('ui.player.idle'));
});

it('says what was just done, for four seconds of game time', () => {
  const { begin, tick, store, change } = setUp();
  begin();
  // 24 ticks there and 180 of work, one of them already gone.
  tick(202);
  expect(status()).not.toHaveTextContent('Resolvido');
  tick(1);
  expect(store.getState().player.job).toBeNull();
  expect(status()).toHaveTextContent('Resolvido: cano a pingar');
  expect(status()).toHaveTextContent(t('ui.player.idle'));
  tick(39);
  expect(status()).toHaveTextContent('Resolvido');
  change((state) => { state.paused = true; });
  tick(50);
  expect(status()).toHaveTextContent('Resolvido');
  change((state) => { state.paused = false; });
  tick(1);
  expect(free()).toBe(t('ui.player.idle'));
});

it.each([['bill', 'Feito: pagar conta'], ['proposal', t('ui.player.proposalSent')]] as const)('has its own words for each kind of work: %s', (kind, words) => {
  const { task, store, tick } = setUp();
  store.send({ type: 'startTask', taskId: task(kind, 1, kind === 'bill' ? { place: 'mid' } : {}).id });
  tick(41);
  expect(status()).toHaveTextContent(words);
});

it('takes no credit for what a worker did, nor for what the player dropped', () => {
  const { begin, tick, store, emit, leak } = setUp();
  begin();
  store.send({ type: 'abandonTask' });
  tick();
  emit({ type: 'taskCompleted', taskId: leak.id, kind: 'issue', buildingId: leak.buildingId, actorId: 'worker-1' });
  expect(leak.assignee).toBeNull();
  expect(free()).toBe(t('ui.player.idle'));
});

it('leaves a meeting to its own screen', () => {
  const { begin, tick, store, emit, leak } = setUp();
  begin();
  // Free again, so that the corner has room to say it.
  store.send({ type: 'abandonTask' });
  tick();
  emit({ type: 'taskCompleted', taskId: leak.id, kind: 'meeting', buildingId: leak.buildingId, actorId: 'player' });
  expect(free()).toBe(t('ui.player.idle'));
});

it('says that paperwork is done at the shop', () => {
  const { state, task, store, tick } = setUp();
  const email = task('email', 4, { place: 'mid' });
  store.send({ type: 'startTask', taskId: email.id });
  tick();
  expect(state.player.job?.phase).toBe('work');
  expect(status()).toHaveTextContent(`Na loja, para o ${buildingNames[0]!}`);
});

it('stops the player by keyboard, and keeps the focus there', async () => {
  const { begin, user, store, tick, state } = setUp();
  begin();
  act(() => within(status()).getByRole('button', { name: 'Largar: Cano a pingar' }).focus());
  await user.keyboard('{Enter}');
  expect(store.sent.at(-1)).toEqual({ type: 'abandonTask' });
  tick();
  expect(state.player.job).toBeNull();
  expect(status()).toHaveTextContent(t('ui.player.idle'));
  expect(status()).toHaveFocus();
});

it('is not there before the first shop, and cannot be used in a meeting', () => {
  const { begin, change, leak } = setUp();
  begin();
  expect(status().closest('[inert]')).toBeNull();
  change((state) => { state.meeting = { buildingId: leak.buildingId!, complaints: [], current: 0, score: 0 }; });
  expect(status().closest('[inert]')).not.toBeNull();
  change((state) => { state.meeting = null; state.phase = 'choosingShop'; });
  expect(screen.queryByRole('region', { name: t('ui.player') })).toBeNull();
});

it('says for whom a proposal is', () => {
  const { state, task, store, tick } = setUp();
  const lines = { management: 0, cleaning: 0, maintenance: 0, others: 0 };
  state.proposals = [{ id: 'p', clientNameIndex: 1, lotId: 'mid', size: 'S', features: [], suggested: lines, lines, status: 'open', expiresTick: 9_000, answerTick: null }];
  store.send({ type: 'startTask', taskId: task('proposal', 10, { proposalId: 'p' }).id });
  tick();
  expect(status()).toHaveTextContent('Na loja, cliente: Rui Fonte');
});

it('forgets what was done when another game takes this one\u2019s place', () => {
  const { begin, tick, store } = setUp();
  begin();
  tick(203);
  expect(free()).toContain('Resolvido');
  const other = straightRoad().state;
  other.tick = 5;
  act(() => store.load(other));
  expect(free()).toBe(t('ui.player.idle'));
});

it('shows no level before the first task, then the department of the task in hand', () => {
  const { begin, tick, state } = setUp();
  state.player.skills = { office: 0, cleaning: 0, maintenance: 100 };
  tick();
  expect(bar()).toBeNull();
  expect(status()).not.toHaveTextContent(level(1).slice(0, -2));
  begin();
  // 100 points: level 3, from 80 to 250.
  expect(status()).toHaveTextContent(level(3));
  expect(bar()).toHaveAccessibleName(t('ui.department.maintenance'));
  expect(bar()).toHaveAttribute('aria-valuenow', '20');
  expect(bar()).toHaveAttribute('aria-valuemax', '170');
  expect(picture()).toHaveAccessibleName(t('player.openSkill', { department: MAINTENANCE, level: 3, max: 5 }));
});

it.each([[0, 1, 0, 12], [11, 1, 11, 12], [12, 2, 0, 68], [700, 5, 1, 1]])('draws the level and the bar at %i points', (points, at, gained, needed) => {
  const { begin, state } = setUp();
  state.player.skills.maintenance = points;
  begin();
  expect(status()).toHaveTextContent(level(at));
  expect(bar()).toHaveAttribute('aria-valuenow', String(gained));
  expect(bar()).toHaveAttribute('aria-valuemax', String(needed));
});

it('keeps the last department when idle, also after work that has none', () => {
  const { begin, tick, store, task, state } = setUp();
  state.player.skills = { office: 12, cleaning: 0, maintenance: 0 };
  store.send({ type: 'startTask', taskId: task('email', 4, { place: 'mid' }).id });
  tick();
  tick(100);
  expect(state.player.job).toBeNull();
  expect(bar()).toHaveAccessibleName(t('ui.department.office'));
  const look = task('inspection', 10, { place: 'mid', issue: 'leakingPipe' });
  store.send({ type: 'startTask', taskId: look.id });
  tick();
  expect(state.player.job?.taskId).toBe(look.id);
  expect(bar()).toHaveAccessibleName(t('ui.department.office'));
  tick(200);
  expect(state.player.job).toBeNull();
  expect(bar()).toHaveAccessibleName(t('ui.department.office'));
  // The next one with a department takes over.
  begin();
  expect(bar()).toHaveAccessibleName(t('ui.department.maintenance'));
});

it('starts a new game without a department, even if the pill never left', () => {
  const { begin, store } = setUp();
  begin();
  expect(bar()).not.toBeNull();
  act(() => store.load(straightRoad().state));
  expect(bar()).toBeNull();
  act(() => store.load(newCompany(3)));
  act(() => store.load(straightRoad().state));
  expect(bar()).toBeNull();
});

it('says that a level went up, for four seconds of game time, and tells the screen reader once', () => {
  const { tick, emit, change } = setUp();
  expect(spoken()).toBe('');
  // What is put into the region is what gets read out.
  const watch = new MutationObserver(() => {});
  watch.observe(region(), { childList: true, characterData: true, subtree: true });
  emit(up);
  expect(free()).toContain(UP);
  expect(spoken()).toBe(UP);
  tick(39);
  change((state) => { state.paused = true; });
  tick(50);
  expect(free()).toContain(UP);
  change((state) => { state.paused = false; });
  tick(1);
  expect(free()).toBe(t('ui.player.idle'));
  expect(spoken()).toBe('');
  const said = watch.takeRecords().flatMap((record) =>
    record.type === 'characterData' ? [record.target.textContent] : [...record.addedNodes].map((node) => node.textContent));
  expect(said.filter(Boolean)).toEqual([UP]);
  watch.disconnect();
});

it.each(['before', 'after'] as const)('keeps both messages when the level comes %s the end of the task', (order) => {
  const { begin, tick, emit, leak, store } = setUp();
  begin();
  store.send({ type: 'abandonTask' });
  tick();
  const done = { type: 'taskCompleted', taskId: leak.id, kind: 'issue', buildingId: leak.buildingId, actorId: 'player' } as const;
  emit(...(order === 'before' ? [up, done] : [done, up]));
  expect(free()).toContain('Resolvido: cano a pingar');
  expect(free()).toContain(UP);
  expect(free()).toContain(t('ui.player.idle'));
  // The level first: it is the news.
  expect(free()!.indexOf(UP)).toBeLessThan(free()!.indexOf('Resolvido'));
});

it('still says it when the player is already on the next task', () => {
  const { begin, emit, tick } = setUp();
  emit(up);
  begin();
  const shown = () => status().querySelector('.player-task')!.textContent;
  expect(shown()).toContain(UP);
  expect(status()).toHaveTextContent('Cano a pingar');
  expect(status()).toHaveTextContent('A caminho');
  tick(40);
  expect(shown()).not.toContain(UP);
});

it('forgets the level message when another game takes this one\u2019s place', () => {
  const { emit, store } = setUp();
  emit(up);
  const other = straightRoad().state;
  other.tick = 5;
  act(() => store.load(other));
  expect(status()).not.toHaveTextContent(UP);
  expect(spoken()).toBe('');
});

it('forgets it after a sale, which changes the town of the same game', () => {
  const { emit, change } = setUp();
  emit(up);
  change((state) => {
    state.town = structuredClone(state.town);
    state.tick = 0;
  });
  expect(status()).not.toHaveTextContent(UP);
});

it('opens the player\u2019s window from the picture, by keyboard, and gives the focus back', async () => {
  const { user } = setUp();
  act(() => picture().focus());
  await user.keyboard('{Enter}');
  expect(screen.getByRole('dialog', { name: 'A tua ficha' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'A tua ficha' })).toBeNull();
  expect(picture()).toHaveFocus();
});

it.each([1, 39])('drops both messages for another game that is %i ticks further on', (ahead) => {
  const { begin, tick, emit, store } = setUp();
  begin();
  tick(203);
  emit(up);
  expect(free()).toContain('Resolvido');
  expect(free()).toContain(UP);
  const other = straightRoad().state;
  other.tick = store.getState().tick + ahead;
  act(() => store.load(other));
  expect(free()).toBe(t('ui.player.idle'));
  expect(spoken()).toBe('');
});

it('says that a level went up without buildings too', () => {
  const { change, emit, tick } = setUp();
  change((state) => { state.buildings = []; });
  const shown = () => status().querySelector('.player-homeless')!.textContent;
  emit(up);
  expect(shown()).toContain(UP);
  tick(40);
  expect(shown()).not.toContain(UP);
  expect(shown()).toContain(t('ui.startAgain.homelessDetail'));
});

const LIVE = '[role="status"], [role="log"], [role="alert"], [aria-live]';

it('is heard once, whichever part of the pill would read it out, also when a task starts', () => {
  const { emit, begin, tick } = setUp();
  const watch = new MutationObserver(() => {});
  watch.observe(status(), { childList: true, characterData: true, subtree: true });
  const said: string[] = [];
  /** What was put into a live region, or came with one, since the last look. */
  const listen = () => {
    for (const record of watch.takeRecords()) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement!;
      const read = target.closest(LIVE) ? (record.type === 'characterData' ? [record.target] : [...record.addedNodes])
        : [...record.addedNodes].flatMap((node) => (node instanceof Element
          ? [...(node.matches(LIVE) ? [node] : []), ...node.querySelectorAll(LIVE)] : []));
      said.push(...read.map((node) => node.textContent ?? '').filter((text) => text.includes(UP)));
    }
  };
  emit(up);
  listen();
  begin();
  listen();
  tick(20);
  listen();
  expect(said).toEqual([UP]);
  watch.disconnect();
});

it('keeps the keyboard on the picture when a task starts and when it ends', () => {
  const { begin, tick, state } = setUp();
  act(() => picture().focus());
  begin();
  expect(state.player.job).not.toBeNull();
  expect(picture()).toHaveFocus();
  tick(203);
  expect(state.player.job).toBeNull();
  expect(picture()).toHaveFocus();
});

it('gives a second level within the four seconds its own four seconds', () => {
  const { emit, tick } = setUp();
  const second = t('player.levelUp', { department: t('ui.department.office'), level: 3 });
  emit(up);
  tick(30);
  emit({ type: 'skillUp', department: 'office', level: 3 });
  expect(free()).toContain(second);
  expect(free()).not.toContain(UP);
  tick(39);
  expect(free()).toContain(second);
  expect(spoken()).toBe(second);
  tick(1);
  expect(free()).toBe(t('ui.player.idle'));
});
