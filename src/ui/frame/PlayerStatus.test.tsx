/** The straight road of the engine's fixture: shops at 0 and 30, a building at 12, the player at 0. */
import { act, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { buildingNames, theBuilding } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { renderUi } from '../testing/render.tsx';

const status = () => screen.getByRole('region', { name: t('ui.player') });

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

it('says when the player has nothing to do, and offers nothing', () => {
  setUp();
  expect(status().textContent).toBe(t('ui.player.idle'));
  expect(within(status()).queryByRole('button')).toBeNull();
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
  expect(status().textContent).toBe(t('ui.player.idle'));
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
  expect(status().textContent).toBe(t('ui.player.idle'));
});

it('leaves a meeting to its own screen', () => {
  const { begin, tick, store, emit, leak } = setUp();
  begin();
  // Free again, so that the corner has room to say it.
  store.send({ type: 'abandonTask' });
  tick();
  emit({ type: 'taskCompleted', taskId: leak.id, kind: 'meeting', buildingId: leak.buildingId, actorId: 'player' });
  expect(status().textContent).toBe(t('ui.player.idle'));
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
