import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent, RejectReason } from '../../contracts/api.ts';
import type { GameState, IssueType } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { buildingNames, peopleNames } from '../../copy/names.ts';
import { lotById } from '../../engine/helpers.ts';
import { makeIssue, makeTask, makeWorker } from '../../testing/make.ts';
import { makeMeeting } from '../../testing/samples.ts';
import { renderUi } from '../testing/render.tsx';

beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

const list = () => screen.getByRole('list', { name: 'Avisos' });
const notices = () => within(list()).queryAllByRole('listitem').map(({ textContent }) => textContent);
const notice = (name: RegExp) => within(list()).getByRole('button', { name });
const said = () => document.querySelector('[aria-live=polite]')!.textContent;

/** The names of the first four buildings. */
const AT = buildingNames.slice(0, 4) as [string, string, string, string];
const fire = (building: 0 | 1 | 2 | 3) => `${t('ui.issue.fire')}: ${AT[building]}`;
const TODAY = t('ui.due.today');
const TOMORROW = t('ui.due.tomorrow');

/** Buildings b0, b1 and so on, called Aurora, Mirante, Sao Joao, Andorinha: calm, and far from any deadline. */
function calm(edit?: (state: GameState) => void) {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.buildings.forEach((building, i) => Object.assign(building, { id: `b${i}`, nameIndex: i, anger: 0, angerLog: [] }));
    Object.assign(state, { tasks: [], proposals: [], promises: [], relapses: [], workers: [], meeting: null, tick: 300 });
    Object.assign(state.player, { job: null, movement: null });
    edit?.(state);
  });
  return game;
}
type Game = ReturnType<typeof calm>;

/** As the engine does it: the task is there when its event arrives. */
function breakdown(game: Game, building: number, issue: IssueType = 'fire', more = {}) {
  const id = `${issue}-${building}`;
  game.change((state) => { state.tasks.push(makeIssue({ id, buildingId: `b${building}`, issue, dueTick: 90_000, ...more })); });
  game.emit({ type: 'taskCreated', taskId: id, kind: 'issue', buildingId: `b${building}` });
}
const callMeeting = (game: Game, building: number, more = {}) => {
  game.change((state) => {
    state.tasks.push(makeTask({ kind: 'meeting', id: `m${building}`, buildingId: `b${building}`, dueTick: state.tick + 600 - building, ...more }));
  });
  game.emit({ type: 'meetingCalled', buildingId: `b${building}` });
};
/** Without the engine, so that nothing else happens. */
const wait = (game: Game, ticks: number) => game.change((state) => { state.tick += ticks; });

describe('a severe issue', () => {
  it('shows a notice that jumps to the building and its window, by keyboard, without taking the focus', async () => {
    const game = calm();
    const computer = screen.getByRole('button', { name: 'Computador' });
    act(() => computer.focus());
    breakdown(game, 1);
    expect(computer).toHaveFocus();
    expect(notices()).toEqual([fire(1)]);
    expect(said()).toBe(fire(1));
    // Past the player's picture, which opens their sheet.
    await game.user.tab();
    await game.user.tab();
    expect(notice(/Mirante/)).toHaveFocus();
    await game.user.keyboard('{Enter}');
    const state = game.store.getState();
    expect(game.focusOn.mock.lastCall).toEqual([lotById(state, state.buildings[1]!.lotId).tile]);
    expect(screen.getByRole('dialog', { name: AT[1] })).toHaveFocus();
    expect(notices()).toEqual([]);
  });

  it('is news; smaller ones, and what waits for something else, are not', () => {
    const game = calm();
    breakdown(game, 0, 'stuckElevator');
    breakdown(game, 1, 'waterFailure', { blockedBy: 'bill-1' });
    expect(notices()).toEqual([]);
  });

  it('goes away by itself after half a day of game time, or once it is solved', () => {
    const game = calm();
    breakdown(game, 0);
    wait(game, 149);
    expect(notices()).toHaveLength(1);
    wait(game, 1);
    expect(notices()).toEqual([]);
    expect(said()).toBe('');
    breakdown(game, 1);
    game.change((state) => { state.tasks = []; });
    expect(notices()).toEqual([]);
  });

  it.each<[string, GameEvent]>([
    ['a broken promise', { type: 'promiseBroken', buildingId: 'b1' }],
    ['a cut', { type: 'utilityCut', buildingId: 'b1', utility: 'power' }],
  ])('goes with its building, as does %s: there is nowhere left to go', (_, event) => {
    const game = calm();
    breakdown(game, 1);
    game.emit(event);
    expect(notices()).toHaveLength(2);
    game.change((state) => { state.buildings = state.buildings.filter(({ id }) => id !== 'b1'); });
    expect(notices()).toEqual([]);
  });

  it('stays while the keyboard is on it', () => {
    const game = calm();
    breakdown(game, 0);
    act(() => notice(/Aurora/).focus());
    wait(game, 500);
    expect(notice(/Aurora/)).toHaveFocus();
    act(() => notice(/Aurora/).blur());
    wait(game, 1);
    expect(notices()).toEqual([]);
  });

  it('shares one notice with the others, which goes through them one by one', async () => {
    const game = calm();
    for (const i of [0, 1, 2]) breakdown(game, i);
    expect(notices()).toEqual([t('ui.alert.severe.many', { count: 3, first: fire(0) })]);
    await game.user.click(notice(/graves/));
    expect(screen.getByRole('dialog', { name: AT[0] })).toBeVisible();
    await game.user.click(notice(/graves/));
    expect(screen.getByRole('dialog', { name: AT[1] })).toBeVisible();
    expect(notices()).toEqual([fire(2)]);
  });
});

describe('a called meeting', () => {
  it('stays until it is dealt with, however long that takes, and jumps to the building', async () => {
    const game = calm();
    callMeeting(game, 1);
    expect(said()).toBe(`Assembleia: ${AT[1]}. ${TOMORROW}.`);
    wait(game, 310);
    expect(notices()).toEqual([`Assembleia: ${AT[1]}. ${TODAY}.`]);
    await game.user.click(notice(/Assembleia/));
    expect(screen.getByRole('dialog', { name: AT[1] })).toBeVisible();
    expect(notices()).toHaveLength(1);
    game.change((state) => { state.tasks[0]!.assignee = 'player'; });
    expect(notices()).toEqual([`Assembleia: ${AT[1]}. Vais a caminho.`]);
    game.change((state) => { state.tasks = []; });
    expect(notices()).toEqual([]);
  });

  it('is there after loading a game', () => {
    calm((state) => { state.tasks = [makeTask({ kind: 'meeting', buildingId: 'b0', dueTick: 600 })]; });
    expect(notices()).toEqual([`Assembleia: ${AT[0]}. ${TODAY}.`]);
  });

  it('shares one notice, about the most urgent that nobody is going to', () => {
    const game = calm();
    callMeeting(game, 0);
    callMeeting(game, 1);
    callMeeting(game, 2, { assignee: 'player' });
    expect(notices()).toEqual([`3 assembleias. A mais urgente: ${AT[1]}. ${TOMORROW}.`]);
  });
});

describe('many at once', () => {
  it('shows three, the most important first, and the rest as room appears', () => {
    const game = calm((state) => { state.proposals = [{ id: 'p1', clientNameIndex: 0 }] as GameState['proposals']; });
    game.emit({ type: 'proposalRequested', proposalId: 'p1' });
    game.emit({ type: 'promiseBroken', buildingId: 'b3' });
    breakdown(game, 0);
    callMeeting(game, 1);
    expect(notices()).toEqual([
      `Assembleia: ${AT[1]}. ${TOMORROW}.`,
      fire(0),
      t('ui.alert.promise', { building: AT[3], anger: 40 }),
    ]);
    expect(within(list()).getAllByRole('button').map((each) => each.classList.contains('urgent'))).toEqual([true, true, false]);
    game.change((state) => { state.tasks = state.tasks.filter(({ kind }) => kind !== 'meeting'); });
    expect(notices()).toHaveLength(3);
    expect(notices()[2]).toBe('Novo pedido de proposta: Ana Ribeiro');
  });

  it('stays at three with a refused command among them', () => {
    const game = calm();
    breakdown(game, 0);
    callMeeting(game, 1);
    game.emit({ type: 'promiseBroken', buildingId: 'b3' }, { type: 'commandRejected', command: 'hire', reason: 'notEnoughCash' });
    expect(notices()).toHaveLength(3);
    expect(notices()[0]).toBe(t('ui.reject.notEnoughCash'));
  });

  it.each(['gameOver', 'choosingShop'] as const)('says nothing in the phase %s', (phase) => {
    const game = calm();
    breakdown(game, 0);
    expect(notices()).toHaveLength(1);
    game.change((state) => { state.phase = phase; });
    expect(notices()).toEqual([]);
    expect(said()).toBe('');
  });

  it('waits until a meeting is over', () => {
    const game = calm();
    breakdown(game, 0);
    const { meeting } = makeMeeting();
    game.change((state) => { state.meeting = { ...meeting!, buildingId: 'b0' }; });
    expect(notices()).toEqual([]);
    expect(said()).toBe('');
    game.change((state) => { state.meeting = null; });
    expect(notices()).toHaveLength(1);
  });
});

describe('the place of a notice', () => {
  /** What is in each of the three places, from the left. */
  const places = () => [1, 2, 3].map((place) =>
    within(list()).queryAllByRole('listitem').find(({ style }) => style.gridColumn === String(place))?.textContent ?? null);
  const promise = (building: 0 | 1 | 2 | 3) => t('ui.alert.promise', { building: AT[building], anger: 40 });
  const request = 'Novo pedido de proposta: Ana Ribeiro';
  const meeting = (building: 0 | 1 | 2 | 3) => `Assembleia: ${AT[building]}. ${TOMORROW}.`;
  const withRequest = () => {
    const game = calm((state) => { state.proposals = [{ id: 'p1', clientNameIndex: 0 }] as GameState['proposals']; });
    game.emit({ type: 'proposalRequested', proposalId: 'p1' });
    return game;
  };
  let hovered: Element | null = null;
  /** jsdom knows nothing of the pointer. */
  function pointAt(element: Element | null) {
    hovered = element?.closest('li') ?? null;
    if (element) fireEvent.pointerEnter(list());
  }
  beforeEach(() => {
    hovered = null;
    const { matches } = Element.prototype;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function on(this: Element, selector) {
      return selector === ':hover' ? this === hovered : matches.call(this, selector);
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('goes by importance, from the left', () => {
    const game = withRequest();
    expect(places()).toEqual([request, null, null]);
    breakdown(game, 0);
    expect(places()).toEqual([fire(0), request, null]);
  });

  it.each(['pointer', 'keyboard'])('does not change under the %s, whatever comes', (by) => {
    const game = withRequest();
    const mine = notice(/Ana Ribeiro/);
    const release = () => (by === 'pointer' ? pointAt(null) : act(() => mine.blur()));
    if (by === 'pointer') pointAt(mine);
    else act(() => mine.focus());
    breakdown(game, 0);
    expect(places()).toEqual([request, fire(0), null]);
    game.emit({ type: 'promiseBroken', buildingId: 'b3' });
    callMeeting(game, 1);
    // The least important of four, and still there.
    expect(places()).toEqual([request, meeting(1), fire(0)]);
    expect(notices()).toHaveLength(3);
    game.emit({ type: 'commandRejected', command: 'hire', reason: 'notEnoughCash' });
    expect(places()).toEqual([request, t('ui.reject.notEnoughCash'), meeting(1)]);
    expect(notice(/Ana Ribeiro/)).toBe(mine);
    if (by === 'keyboard') expect(mine).toHaveFocus();
    release();
    wait(game, 1);
    expect(places()).toEqual([t('ui.reject.notEnoughCash'), meeting(1), fire(0)]);
  });

  it('stays the same in the middle, when the first one goes', () => {
    const game = withRequest();
    breakdown(game, 0);
    callMeeting(game, 1);
    pointAt(notice(/Aurora/));
    game.change((state) => { state.tasks = state.tasks.filter(({ kind }) => kind !== 'meeting'); });
    expect(places()).toEqual([request, fire(0), null]);
  });

  it('is given up when its notice goes away under the pointer', () => {
    const game = withRequest();
    breakdown(game, 0);
    callMeeting(game, 1);
    pointAt(notice(/Assembleia/));
    game.emit({ type: 'promiseBroken', buildingId: 'b3' });
    game.change((state) => { state.tasks = state.tasks.filter(({ kind }) => kind !== 'meeting'); });
    expect(places()).toEqual([fire(0), promise(3), request]);
  });

  it('is kept past its time under the pointer, but not once the player has followed it', async () => {
    const game = calm();
    breakdown(game, 0);
    breakdown(game, 1);
    pointAt(notice(/graves/));
    wait(game, 200);
    expect(notices()).toHaveLength(1);
    await game.user.click(notice(/graves/));
    breakdown(game, 3);
    wait(game, 1);
    expect(notices()).toEqual([fire(3)]);
    // The pointer comes back to another.
    pointAt(notice(/Andorinha/));
    wait(game, 200);
    expect(notices()).toEqual([fire(3)]);
  });
});

describe('other news', () => {
  it('leads a new request to the proposals, and leaves with it', async () => {
    const game = calm((state) => { state.proposals = [{ id: 'p1', clientNameIndex: 0 }] as GameState['proposals']; });
    game.emit({ type: 'proposalRequested', proposalId: 'p1' });
    game.change((state) => { state.proposals = []; });
    expect(notices()).toEqual([]);
    // Only what the notice needs: the window is not under test, so it opens empty.
    game.change((state) => { state.proposals = [{ id: 'p2', clientNameIndex: 0 }] as GameState['proposals']; });
    game.emit({ type: 'proposalRequested', proposalId: 'p2' });
    const request = notice(/Ana Ribeiro/);
    game.store.getState().proposals = [];
    await game.user.click(request);
    expect(screen.getByRole('dialog', { name: 'Propostas' })).toHaveFocus();
  });

  /** The engine itself, one tick before the answer or the deadline of a request of 115 euros a week. */
  function requestAbout(more: Partial<GameState['proposals'][number]>, count = 1) {
    const lines = { management: 5_000, cleaning: 3_000, maintenance: 2_000, others: 1_500 };
    return calm((state) => {
      const taken = new Set(state.buildings.map(({ lotId }) => lotId));
      const free = state.town.districts[0]!.lots.filter(({ id, kind }) => kind === 'building' && !taken.has(id));
      state.proposals = free.slice(0, count).map(({ id: lotId }, i) => ({
        id: `p${i}`, clientNameIndex: i, lotId, size: 'S', features: [], status: 'open', suggested: lines, lines, expiresTick: 9_000, answerTick: null, ...more,
      }));
    });
  }

  it('celebrates a contract with its name and its fee, and leads to the building', async () => {
    // A thousandth of the price: nobody says no.
    const cheap = { management: 12, cleaning: 0, maintenance: 0, others: 0 };
    const game = requestAbout({ status: 'sent', answerTick: 300, lines: cheap });
    const before = game.store.getState().buildings.length;
    game.tick();
    const { buildings } = game.store.getState();
    expect(buildings).toHaveLength(before + 1);
    const gained = buildings.at(-1)!;
    const name = buildingNames[gained.nameIndex]!;
    expect(notices()).toEqual([t('ui.alert.won', { building: name, amount: formatMoney(12) })]);
    await game.user.click(notice(/^Contrato ganho/));
    expect(screen.getByRole('dialog', { name })).toBeVisible();
    expect(game.focusOn.mock.lastCall).toEqual([lotById(game.store.getState(), gained.lotId).tile]);
  });

  it('tells who said no, though the proposal is gone by then', () => {
    // A thousand times the price: nobody says yes.
    const dear = { management: 11_500_000, cleaning: 0, maintenance: 0, others: 0 };
    const game = requestAbout({ status: 'sent', answerTick: 300, lines: dear });
    game.tick();
    expect(game.store.getState().proposals).toEqual([]);
    expect(notices()).toEqual(['Ana Ribeiro recusou a tua proposta']);
    expect(within(list()).queryByRole('button')).toBeNull();
  });

  it('tells who got tired of waiting, also of a request that came while playing', () => {
    const game = requestAbout({ expiresTick: 300 }, 0);
    game.change((state) => {
      // As the engine does it: in the same list.
      state.proposals.push({ id: 'late', clientNameIndex: 1, lotId: 'x', expiresTick: 300, status: 'open' } as GameState['proposals'][number]);
    });
    game.emit({ type: 'proposalRequested', proposalId: 'late' });
    game.tick();
    expect(notices()).toEqual([t('ui.alert.expired', { client: 'Rui Fonte' })]);
  });

  it.each([['won', 'Ganhaste 2 contratos'], ['refused', '2 propostas'], ['expired', '2 clientes']] as const)('counts several of the same: %s', (kind, words) => {
    const game = requestAbout({}, 2);
    game.emit(...([0, 1] as const).map((i): GameEvent => (kind === 'won' ? { type: 'buildingGained', buildingId: `b${i}` }
      : kind === 'refused' ? { type: 'proposalAnswered', proposalId: `p${i}`, won: false } : { type: 'proposalExpired', proposalId: `p${i}` })));
    expect(notices()).toEqual([expect.stringMatching(`^${words}`)]);
  });

  it('puts a new contract before new work, and both after trouble', () => {
    const game = requestAbout({});
    game.emit({ type: 'proposalExpired', proposalId: 'p0' }, { type: 'proposalRequested', proposalId: 'p0' }, { type: 'buildingGained', buildingId: 'b1' });
    expect(notices().map((text) => text!.split(' ')[0])).toEqual(['Contrato', 'Novo', 'Ana']);
    breakdown(game, 0);
    expect(notices()[0]).toBe(fire(0));
    expect(notices()[1]).toMatch(/^Contrato ganho/);
  });

  it.each([['power', 0], ['water', 1]] as const)('says that the %s was cut, and why', (utility, at) => {
    const game = calm();
    game.emit({ type: 'utilityCut', buildingId: `b${at}`, utility });
    expect(notices()).toEqual([t(`ui.alert.cut.${utility}`, { building: AT[at] })]);
    expect(notices()[0]).toMatch(utility === 'power' ? /^Luz .*conta por pagar/ : /gua .*conta por pagar/);
  });

  it('says which building was lost for a missed meeting, through the engine', () => {
    const game = calm((state) => { state.reputation = 80; });
    callMeeting(game, 1, { dueTick: 300 });
    game.tick();
    expect(notices()).toEqual([t('ui.alert.lost', { building: AT[1], reputation: 15 })]);
    expect(within(list()).queryByRole('button')).toBeNull();
    expect(game.store.getState().reputation).toBe(65);
  });

  it('says what each loss costs when there are several, not what one did', () => {
    const game = calm();
    game.emit({ type: 'buildingLost', buildingId: 'b1' });
    game.emit({ type: 'buildingLost', buildingId: 'b2' }, { type: 'buildingLost', buildingId: 'b3' });
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toMatch(/perdeste 3 contratos. .*\u221215 por cada um/);
  });

  it('does not repeat a loss that the meeting itself has just shown', () => {
    const game = calm();
    game.emit({ type: 'buildingLost', buildingId: 'b1' }, { type: 'meetingEnded', buildingId: 'b1', won: false, score: 0 });
    expect(notices()).toEqual([]);
  });

  it('leads to the workers when they all left', async () => {
    const game = calm();
    game.emit({ type: 'workersQuit', count: 4 });
    expect(notices()[0]).toMatch(/perdidos: 4/);
    await game.user.click(notice(/embora/));
    expect(screen.getByRole('dialog', { name: t('ui.workers.title') })).toBeVisible();
  });

  it('shows only the latest of what the next one replaces', () => {
    const game = calm();
    game.emit({ type: 'workersQuit', count: 4 });
    game.emit({ type: 'workersQuit', count: 2 });
    expect(notices()).toEqual([t('ui.alert.quit', { count: 2 })]);
  });

  it('mentions a payday only when the week lost money', () => {
    const game = calm();
    game.emit({ type: 'payday', profitCents: 5_000 });
    game.emit({ type: 'payday', profitCents: 0 });
    expect(notices()).toEqual([]);
    game.emit({ type: 'payday', profitCents: -5_000 });
    expect(notices()[0]).toMatch(/^A semana deu .*: -50,00/);
  });

  it('shows the middle of a new district on the map, and keeps the place of the keyboard', async () => {
    const game = calm((state) => {
      state.town.districts = [state.town.districts[0]!, { ...state.town.districts[0]!, index: 1, origin: { x: 24, y: 48 } }];
    });
    game.emit({ type: 'districtOpened', index: 1 });
    await game.user.click(notice(/Ribeirinha/));
    // Only a rough place, so it is not marked.
    expect(game.focusOn.mock.lastCall).toEqual([{ x: 36, y: 60 }, false]);
    expect(screen.getByRole('button', { name: 'Computador' })).toHaveFocus();
  });
});

describe('the first hire', () => {
  const words = (i: number, departments: string) => t('team.firstHire', { name: peopleNames[i]!, departments });
  const office = t('ui.department.office');
  const cleaning = t('ui.department.cleaning');
  /** As the engine does it: the worker is there when the event arrives. */
  function hire(game: Game, i: number, more = {}) {
    game.change((state) => { state.workers.push(makeWorker({ id: `w${i}`, nameIndex: i, departments: ['cleaning', 'office'], ...more })); });
    game.emit({ type: 'workerHired', workerId: `w${i}` });
  }

  it('says what they see to on their own, through the engine, and opens their details', async () => {
    const game = calm((state) => { state.cashCents = 1_000_000; });
    const candidate = game.store.getState().candidates[0]!;
    game.store.send({ type: 'hire', candidateId: candidate.id });
    game.tick();
    const worker = game.store.getState().workers[0]!;
    const departments = worker.departments.map((one) => t(`ui.department.${one}`)).join(', ');
    expect(notices()).toEqual([words(worker.nameIndex, departments)]);
    await game.user.click(within(list()).getByRole('button'));
    const window = screen.getByRole('dialog', { name: t('ui.workers.title') });
    expect(within(window).getByRole('heading', { name: peopleNames[worker.nameIndex]! })).toBeVisible();
    expect(notices()).toEqual([]);
  });

  it('comes once in each company, not for a second hire', () => {
    const game = calm();
    hire(game, 0);
    expect(notices()).toEqual([words(0, `${office}, ${cleaning}`)]);
    wait(game, 150);
    hire(game, 1);
    expect(notices()).toEqual([]);
    game.change((state) => { state.seed += 1; state.workers = []; });
    hire(game, 2);
    expect(notices()).toEqual([words(2, `${office}, ${cleaning}`)]);
  });

  it('is not said when two were hired before the news arrived', () => {
    const game = calm();
    game.change((state) => { state.workers = [makeWorker({ id: 'w0' }), makeWorker({ id: 'w1', nameIndex: 1 })]; });
    game.emit({ type: 'workerHired', workerId: 'w0' }, { type: 'workerHired', workerId: 'w1' });
    expect(notices()).toEqual([]);
  });

  it('is not said of a game that is opened with one employee', () => {
    calm((state) => { state.workers = [makeWorker()]; });
    expect(notices()).toEqual([]);
  });

  it('goes with whoever it is about, and waits for all other news', () => {
    const game = calm((state) => { state.proposals = [{ id: 'p1', clientNameIndex: 0 }] as GameState['proposals']; });
    hire(game, 0);
    game.emit({ type: 'payday', profitCents: -5_000 }, { type: 'proposalRequested', proposalId: 'p1' });
    expect(notices().at(-1)).toBe(words(0, `${office}, ${cleaning}`));
    breakdown(game, 0);
    breakdown(game, 1);
    game.emit({ type: 'promiseBroken', buildingId: 'b3' });
    // Four kinds come first.
    expect(notices()).not.toContain(words(0, `${office}, ${cleaning}`));
    game.change((state) => { state.workers = []; state.proposals = []; state.tasks = []; });
    expect(notices()).not.toContain(words(0, `${office}, ${cleaning}`));
    expect(notices()).toHaveLength(2);
  });
});

describe('a refused command', () => {
  const messages: Record<RejectReason, RegExp> = {
    notNow: /^Agora/, notFound: /^Chegaste tarde/, notEnoughCash: /dinheiro/, taskTaken: /tratar disso/, taskBlocked: /antes/,
    playerOnly: /tu podes/, workerOffDuty: /Essa pessoa/, maxLevel: /no n.vel/, notQualified: /estrelas/, alreadySpecialized: /especialidade/,
    lotTaken: /ocupado/, tooFewBuildings: /tens poucos/, invalidValue: /Esse valor/,
  };
  it.each(Object.entries(messages) as [RejectReason, RegExp][])('says why: %s', (reason, message) => {
    const game = calm();
    game.emit({ type: 'commandRejected', command: 'startTask', reason });
    expect(notices()).toEqual([expect.stringMatching(message)]);
    expect(said()).toMatch(message);
  });

  it('does not stack when repeated: it stays for five more seconds', () => {
    const game = calm();
    const refuse = () => game.emit({ type: 'commandRejected', command: 'hire', reason: 'notEnoughCash' });
    refuse();
    act(() => vi.advanceTimersByTime(4000));
    refuse();
    expect(notices()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(4900));
    expect(notices()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(100));
    expect(notices()).toEqual([]);
    expect(said()).toBe('');
  });

  it('says why the last one was refused, when there are several at once', () => {
    const game = calm();
    game.emit(
      { type: 'commandRejected', command: 'hire', reason: 'notEnoughCash' },
      { type: 'commandRejected', command: 'startTask', reason: 'taskTaken' },
    );
    expect(notices()).toEqual([t('ui.reject.taskTaken')]);
  });

  it('is told from the engine itself, before the first shop as well', () => {
    const game = renderUi({ start: 'new' });
    game.store.send({ type: 'chooseFirstShop', lotId: 'nowhere' });
    game.tick();
    expect(notices()).toEqual([t('ui.reject.notFound')]);
  });
});

it('an older save of the same town starts without the notices of the newer one', () => {
  const game = calm();
  breakdown(game, 0);
  wait(game, -1);
  expect(notices()).toEqual([]);
});

describe('after a sale', () => {
  it('nothing of the old company is left, though the new one uses its ids again', () => {
    const game = calm((state) => { state.weeklyProfitCents = [100_000]; });
    breakdown(game, 0);
    game.store.send({ type: 'sellCompany' });
    game.tick();
    const { buildings, town } = game.store.getState();
    game.change((state) => { state.phase = 'running'; });
    expect(notices()).toEqual([]);

    // The state of a new game counts as well as the event.
    game.change((state) => { state.tasks = [makeIssue({ id: 'task-9', buildingId: buildings[0]!.id, issue: 'fire' })]; });
    const fireAgain = () => game.emit({ type: 'taskCreated', taskId: 'task-9', kind: 'issue', buildingId: buildings[0]!.id });
    fireAgain();
    expect(notices()).toHaveLength(1);
    game.change((state) => { state.seed += 1; });
    expect(notices()).toEqual([]);
    fireAgain();
    game.emit({ type: 'companySold', valueCents: 1 });
    expect(notices()).toEqual([]);

    // One batch: the first two events are about the company that was sold.
    const { id, nameIndex } = buildings[0]!;
    expect(town.districts).toHaveLength(1);
    game.emit(
      { type: 'taskCreated', taskId: 'task-9', kind: 'issue', buildingId: id }, { type: 'promiseBroken', buildingId: id },
      { type: 'companySold', valueCents: 1 },
    );
    expect(notices()).toEqual([]);
    game.emit({ type: 'companySold', valueCents: 1 }, { type: 'promiseBroken', buildingId: id });
    expect(nameIndex).toBe(0);
    expect(notices()).toEqual([t('ui.alert.promise', { building: AT[0], anger: 40 })]);
  });
});
