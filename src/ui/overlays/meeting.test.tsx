import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState, OwnerId } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { buildingNames } from '../../copy/names.ts';
import { makeMeeting } from '../../testing/samples.ts';
import { OwnerPortrait } from '../pictures/index.ts';
import { renderUi } from '../testing/render.tsx';

/** setTimeout stays real: user-event waits with it. */
beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] }); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const seconds = (count: number) => act(() => vi.advanceTimersByTime(count * 1000));
const answer = (name: RegExp) => screen.getByRole('button', { name });
const speech = () => screen.getByRole('group');
const timer = () => screen.queryByRole('timer');
const press = (key: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key, ...more });
/** The building of the sample meeting. */
const TEJO = buildingNames[7]!;
const TIMEOUT = { type: 'meetingTimeout' };
const reply = (response: string) => ({ type: 'answerComplaint', response });

/**
 * Three complaints: Amelia about a power failure and Fonseca about a bill, both solved since, and
 * Vasconcelos about a pipe that still leaks. Four points are needed.
 */
function meeting(edit?: (state: GameState) => void) {
  const state = makeMeeting();
  edit?.(state);
  return renderUi({ start: state });
}
type Game = ReturnType<typeof meeting>;

/** Answers with a number key and waits for the next complaint. */
function answerAll(game: Game, keys: string) {
  for (const key of keys) {
    press(key);
    game.tick();
    seconds(3);
  }
}

describe('a complaint', () => {
  it('is told by its owner, about the task it is really about, with a hint and without the scores', () => {
    const game = meeting((state) => { state.buildings.find(({ id }) => id === state.meeting!.buildingId)!.nameIndex = 1; });
    const room = screen.getByRole('dialog', { name: t('ui.meeting.title') });
    expect(room).toHaveTextContent(buildingNames[1]!);
    expect(room).toHaveTextContent('Queixa 1 de 3');
    expect(room).toHaveTextContent('Pontos: 0. Precisas de 4.');
    expect(speech()).toHaveAccessibleName(/^Dona Am.lia .*ouvida.*escuras.*Entretanto resolvido$/);
    expect(room).not.toHaveTextContent(/[+\u2212]\d/);
    answerAll(game, '12');
    expect(speech()).toHaveAccessibleName(/Vasconcelos .*com data.*cano a pingar.*Ainda por resolver$/);
  });

  it('about a broken promise of an inspection does not claim that it was solved', () => {
    meeting((state) => { Object.assign(state.meeting!.complaints[0]!, { kind: 'inspection', issue: null }); });
    expect(speech()).toHaveTextContent('A vistoria nunca chegou a acontecer');
    expect(speech()).not.toHaveTextContent('resolvido');
  });

  it.each([
    [/Pedir desculpa/, 'apologise'], [/Mostrar provas/, 'evidence'], [/Prometer/, 'promise'], [/Culpar o fornecedor/, 'blame'],
  ])('is answered by the button %s', async (name, response) => {
    const game = meeting();
    await game.user.click(answer(name));
    expect(game.store.sent).toEqual([reply(response)]);
  });

  it.each([['1', 'apologise'], ['2', 'evidence'], ['3', 'promise'], ['4', 'blame']])('is answered by the key %s', (key, response) => {
    const game = meeting();
    press('5');
    press(key, { ctrlKey: true });
    press(key, { repeat: true });
    expect(game.store.sent).toEqual([]);
    press(key);
    expect(game.store.sent).toEqual([reply(response)]);
  });

  it('is not answered by the rest of a price that was being typed', async () => {
    const game = renderUi({ start: 'busy' });
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    game.change((state) => { state.meeting = makeMeeting().meeting; });
    expect(speech()).toHaveFocus();
    press('1');
    seconds(1.4);
    press('2');
    expect(game.store.sent).toEqual([]);
    seconds(0.1);
    press('2');
    expect(game.store.sent).toEqual([reply('evidence')]);
    field.remove();
  });

  it('waits for its answer, however often the store says that something changed', () => {
    const game = meeting();
    seconds(3);
    for (let i = 0; i < 3; i += 1) game.change(() => {});
    const room = screen.getByRole('dialog');
    expect(room).toHaveTextContent('Queixa 1 de 3');
    expect(room).toHaveTextContent('Tem a palavra');
    expect(within(room).getByRole('status')).toBeEmptyDOMElement();
    expect(timer()).toHaveTextContent('9 segundos');
    expect(answer(/Pedir desculpa/)).toHaveAttribute('aria-disabled', 'false');
    press('1');
    game.tick();
    for (let i = 0; i < 3; i += 1) game.change(() => {});
    expect(room).toHaveTextContent('Queixa 1 de 3');
    expect(room).toHaveTextContent('Pontos: 2.');
    seconds(3);
    game.change(() => {});
    expect(room).toHaveTextContent('Queixa 2 de 3');
    expect(answer(/Pedir desculpa/)).toHaveAttribute('aria-disabled', 'false');
  });

  it('goes on from the one that was saved', () => {
    const game = meeting((state) => { Object.assign(state.meeting!, { current: 1, score: 2 }); });
    expect(screen.getByRole('dialog')).toHaveTextContent('Queixa 2 de 3');
    press('2');
    game.tick();
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('+2 pontos');
    expect(screen.getByRole('dialog')).toHaveTextContent('Pontos: 4.');
  });
});

describe('evidence', () => {
  it('is unavailable in words while the problem is open, stays in reach, and cannot be used', async () => {
    const game = meeting((state) => { state.meeting!.complaints[0]!.resolved = false; });
    const evidence = answer(/Mostrar provas/);
    expect(evidence).toHaveAccessibleDescription(/^Indispon.vel: o problema ainda/);
    expect(evidence).toHaveAttribute('aria-disabled', 'true');
    act(() => evidence.focus());
    expect(evidence).toHaveFocus();
    await game.user.click(evidence);
    press('2');
    expect(game.store.sent).toEqual([]);
    // Nothing is lost: another answer still counts.
    press('1');
    expect(game.store.sent).toEqual([reply('apologise')]);
  });

  it('can be used once it is solved', () => {
    meeting();
    expect(answer(/Mostrar provas/)).toHaveAttribute('aria-disabled', 'false');
    expect(answer(/Mostrar provas/)).not.toHaveAccessibleDescription(/Indispon/);
  });
});

describe('a promise says what it commits to', () => {
  it('an inspection when the problem is solved, fixing it when it is open', () => {
    const game = meeting();
    expect(answer(/Prometer/)).toHaveAccessibleDescription(/^Fazer uma vistoria em 2 dias. Falhar custa 40 de/);
    answerAll(game, '11');
    expect(answer(/Prometer/)).toHaveAccessibleDescription(/^Resolver isto em 2 dias. Falhar custa 40 de/);
  });

  it('nothing new when it was promised before', () => {
    meeting((state) => {
      const { complaints, buildingId } = state.meeting!;
      complaints.reverse();
      state.promises.push({ buildingId, taskId: complaints[0]!.taskId, dueTick: state.tick + 10 });
    });
    expect(answer(/Prometer/)).toHaveAccessibleDescription(/prometeste resolver isto/);
  });
});

it('the text of a promise stays the same once it has been made', () => {
  const game = meeting((state) => { state.meeting!.complaints.reverse(); });
  press('3');
  game.tick();
  expect(game.store.getState().promises).not.toEqual([]);
  expect(answer(/Prometer/)).toHaveAccessibleDescription(/^Resolver isto em 2 dias/);
});

describe('a game that is replaced takes its meeting with it', () => {
  it.each([['before an answer', 0], ['while an answer lands', 1]])('%s', (_, answers) => {
    const game = meeting();
    if (answers) {
      press('1');
      game.tick();
    }
    act(() => game.store.load('new'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Terreno 1' })).toBeVisible();
  });
});

describe('the time to answer', () => {
  it('is 12 seconds, in a number and in words near the end, and then runs out once', () => {
    const game = meeting();
    expect(timer()).toHaveTextContent('12 segundos');
    seconds(7);
    expect(timer()).toHaveTextContent('5 segundos');
    expect(screen.queryByText('Depressa!')).toBeNull();
    seconds(1);
    expect(screen.getByText('Depressa!')).toBeVisible();
    seconds(3.9);
    expect(game.store.sent).toEqual([]);
    seconds(0.1);
    expect(game.store.sent).toEqual([TIMEOUT]);
    // The engine has not run yet, however long it takes.
    seconds(30);
    press('1');
    expect(game.store.sent).toEqual([TIMEOUT]);
  });

  it('does not run out for the next complaint, which has all its own', () => {
    const game = meeting();
    seconds(12);
    game.tick();
    expect(screen.getByRole('dialog')).toHaveTextContent('Queixa 1 de 3');
    expect(screen.getByText(/Falo para as paredes/)).toHaveTextContent('\u22121 ponto');
    expect(timer()).toBeNull();
    seconds(3);
    expect(screen.getByRole('dialog')).toHaveTextContent('Queixa 2 de 3');
    expect(timer()).toHaveTextContent('12 segundos');
    seconds(11.9);
    expect(game.store.sent).toEqual([TIMEOUT]);
    seconds(0.1);
    expect(game.store.sent).toEqual([TIMEOUT, TIMEOUT]);
  });

  it('is felt: the last seconds are marked on the clock, and the speaker is not amused from the start', () => {
    meeting();
    const speaker = document.querySelector('.speaking .portrait')!.innerHTML;
    expect(speaker).not.toBe(render(<OwnerPortrait owner="amelia" size={250} />).container.querySelector('svg')!.innerHTML);
    seconds(7.9);
    expect(document.querySelector('.hurry')).toBeNull();
    seconds(0.1);
    expect(document.querySelector('.hurry')).not.toBeNull();
  });

  it('stops with an answer', () => {
    const game = meeting();
    seconds(11.9);
    press('1');
    seconds(10);
    expect(timer()).toHaveTextContent('1 segundo para');
    expect(game.store.sent).toEqual([reply('apologise')]);
  });

  it('stands still while the page is hidden', () => {
    const game = meeting();
    const hidden = vi.spyOn(document, 'hidden', 'get');
    const turn = (away: boolean) => act(() => {
      hidden.mockReturnValue(away);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    seconds(5);
    turn(true);
    seconds(60);
    expect(timer()).toHaveTextContent('7 segundos');
    turn(false);
    seconds(6.9);
    expect(game.store.sent).toEqual([]);
    seconds(0.1);
    expect(game.store.sent).toEqual([TIMEOUT]);
  });

  it('stands still while the page asks something, and so does what comes after an answer', () => {
    const game = meeting();
    seconds(5);
    game.hold(true);
    seconds(60);
    press('1');
    expect(timer()).toHaveTextContent('7 segundos');
    expect(game.store.sent).toEqual([]);
    game.hold(false);
    press('1');
    game.tick();
    game.hold(true);
    seconds(60);
    expect(screen.getByRole('dialog')).toHaveTextContent('Queixa 1 de 3');
    game.hold(false);
    seconds(3);
    expect(screen.getByRole('dialog')).toHaveTextContent('Queixa 2 de 3');
  });

  it('is not read out every second', () => {
    meeting();
    const live = () => [...document.querySelectorAll('[aria-live], [role=status], [role=alert]')].map((each) => each.textContent);
    const before = live();
    seconds(9);
    expect(live()).toEqual(before);
    expect(timer()).not.toHaveAttribute('aria-live');
  });
});

describe('one answer for each complaint', () => {
  it('whatever is clicked or pressed before the engine runs, and while the answer lands', () => {
    const game = meeting();
    act(() => {
      answer(/Pedir desculpa/).click();
      answer(/Culpar/).click();
    });
    press('3');
    expect(game.store.sent).toEqual([reply('apologise')]);
    game.tick();
    press('3');
    fireEvent.click(answer(/Culpar/));
    seconds(2.9);
    press('3');
    expect(game.store.sent).toEqual([reply('apologise')]);
    seconds(0.1);
    press('3');
    expect(game.store.sent).toEqual([reply('apologise'), reply('promise')]);
  });

  it('even when the engine is ahead of what is on screen', () => {
    const game = meeting();
    act(() => {
      answer(/Pedir desculpa/).click();
      game.store.tick();
      answer(/Pedir desculpa/).click();
    });
    expect(game.store.sent).toEqual([reply('apologise')]);
  });

  it('and neither the second click of a double click nor a held Enter counts', async () => {
    const game = meeting();
    const button = answer(/Pedir desculpa/);
    fireEvent.click(button, { detail: 2 });
    expect(game.store.sent).toEqual([]);
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
  });

  it('but another try when the game refused it', () => {
    const game = meeting();
    seconds(4);
    press('1');
    game.emit({ type: 'commandRejected', command: 'answerComplaint', reason: 'notNow' });
    expect(timer()).toHaveTextContent('8 segundos');
    // The room deals with it, without a notice left behind for later.
    expect(within(document.querySelector<HTMLElement>('.alerts')!).queryByText(t('ui.reject.notNow'))).toBeNull();
    press('4');
    expect(game.store.sent).toEqual([reply('apologise'), reply('blame')]);
  });
});

describe('how an answer lands', () => {
  // The mouth of a pleased face, and the brows of a cross one.
  const PLEASED = 'M19 28.5q5 1.5 10 0-1 5-5 5t-5-5z';
  const CROSS = 'M16.3 15.8l5.2 2.6M31.7 15.8l-5.2 2.6';
  const face = () => document.querySelector('.speaking .portrait')!.innerHTML;

  it.each<[OwnerId, string, string, string | null]>([
    ['amelia', '1', '+2 pontos', PLEASED],
    ['amelia', '4', '\u22121 ponto', CROSS],
    ['fonseca', '1', '0 pontos', null],
    ['vasconcelos', '3', '+2 pontos', PLEASED],
    ['cardoso', '1', '+1 ponto', PLEASED],
    ['cardoso', '3', '\u22121 ponto', CROSS],
  ])('shows on %s after key %s: %s', (owner, key, points, look) => {
    const game = meeting((state) => {
      const { complaints } = state.meeting!;
      const seated = complaints.find((complaint) => complaint.owner === owner);
      if (seated) seated.owner = complaints[0]!.owner;
      complaints[0]!.owner = owner;
    });
    expect(face()).not.toContain(PLEASED);
    expect(face()).not.toContain(CROSS);
    press(key);
    game.tick();
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent(points);
    for (const each of [PLEASED, CROSS]) expect(face().includes(each)).toBe(each === look);
  });
});

describe('the result', () => {
  it('says that the building stays, with the points against what was needed', () => {
    const game = meeting();
    const { buildingId } = game.store.getState().meeting!;
    answerAll(game, '12');
    press('3');
    game.tick();
    const result = screen.getByRole('dialog', { name: 'Assembleia ganha' });
    expect(result).toHaveTextContent('Pontos: 6. Eram precisos 4.');
    expect(result).toHaveTextContent(t('ui.meeting.won.detail', { building: TEJO, anger: 40 }));
    expect(result).toHaveTextContent(/que planeia! \+2 pontos/);
    expect(result).toHaveTextContent(/do que prometeste. Tens 2 dias/);
    expect(game.store.getState().buildings.find(({ id }) => id === buildingId)!.anger).toBe(40);
  });

  it('says that the building is lost, and what that costs', () => {
    const game = meeting();
    const { reputation } = game.store.getState();
    answerAll(game, '441');
    const result = screen.getByRole('dialog', { name: 'Assembleia perdida' });
    expect(result).toHaveTextContent('Pontos: \u22123. Eram precisos 4.');
    expect(result).toHaveTextContent(t('ui.meeting.lost.detail', { building: TEJO, reputation: 15 }));
    expect(result).not.toHaveTextContent('prometeste');
    expect(game.store.getState().reputation).toBe(reputation - 15);
  });

  it('reminds of a promise made earlier in the meeting', () => {
    const game = meeting((state) => { state.meeting!.score = 1; });
    // One for the promise, two for the evidence, and nothing for the blame.
    answerAll(game, '324');
    const result = screen.getByRole('dialog', { name: 'Assembleia ganha' });
    expect(result).toHaveTextContent('Pontos: 4.');
    expect(result).toHaveTextContent(/do que prometeste. Tens 2 dias/);
  });

  it('does not remind of a promise that the game refused', () => {
    const game = meeting();
    press('3');
    game.emit({ type: 'commandRejected', command: 'answerComplaint', reason: 'notNow' });
    // The same meeting, without the command that is still waiting.
    act(() => game.store.load(makeMeeting()));
    answerAll(game, '124');
    const result = screen.getByRole('dialog', { name: 'Assembleia ganha' });
    expect(result).toHaveTextContent('Pontos: 4.');
    expect(result).not.toHaveTextContent('prometeste');
  });

  it('does not remind of a promise about a building that is gone', () => {
    const game = meeting();
    // One, minus one and minus one: a promise was made, and lost with the contract.
    answerAll(game, '341');
    expect(screen.getByRole('dialog', { name: 'Assembleia perdida' })).toHaveTextContent('Pontos: \u22121.');
    expect(screen.getByRole('dialog')).not.toHaveTextContent('prometeste');
  });

  it('closes by itself after 8 seconds, because the clock runs behind it', () => {
    const game = meeting();
    answerAll(game, '12');
    press('1');
    game.tick();
    seconds(7.9);
    expect(screen.getByRole('dialog')).toBeVisible();
    seconds(0.1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['Escape', (game: Game) => game.user.keyboard('{Escape}')],
    ['its button', (game: Game) => game.user.click(answer(/Voltar ao trabalho/))],
  ])('closes with %s, and leaves the windows open', async (_, close) => {
    const game = renderUi({ start: 'busy' });
    const inbox = await game.open('ui.inbox.title');
    game.change((state) => { state.meeting = makeMeeting().meeting; });
    answerAll(game, '12');
    press('1');
    game.tick();
    await close(game);
    expect(screen.getAllByRole('dialog')).toEqual([inbox]);
  });

  it('is won at once when nobody has a complaint', () => {
    const game = renderUi({ start: 'busy' });
    const { tasks, buildings } = game.store.getState();
    const called = tasks.find(({ kind }) => kind === 'meeting')!;
    game.change(() => { buildings.find(({ id }) => id === called.buildingId)!.angerLog = []; });
    game.store.send({ type: 'startTask', taskId: called.id });
    for (let i = 0; i < 300 && !screen.queryByRole('dialog'); i += 1) game.tick();
    const result = screen.getByRole('dialog', { name: 'Assembleia ganha' });
    expect(result).toHaveTextContent(t('ui.meeting.noComplaints'));
    expect(result).toHaveTextContent(/desce para 40/);
    expect(result).not.toHaveTextContent('Pontos');
  });
});

describe('the keyboard', () => {
  it('starts on the complaint, stays inside, and moves on to the next complaint', async () => {
    const game = meeting();
    expect(speech()).toHaveFocus();
    await game.user.tab({ shift: true });
    expect(answer(/Culpar/)).toHaveFocus();
    await game.user.tab();
    expect(answer(/Pedir desculpa/)).toHaveFocus();
    await game.user.keyboard('{Enter}');
    game.tick();
    expect(answer(/Pedir desculpa/)).toHaveFocus();
    seconds(3);
    expect(speech()).toHaveFocus();
    expect(speech()).toHaveAccessibleName(/^Sr. Fonseca/);
  });

  it('is on no button when the result appears, and goes back to where it was before', async () => {
    const game = renderUi({ start: 'busy' });
    const inbox = await game.open('ui.inbox.title');
    const tab = within(inbox).getByRole('tab', { selected: true });
    act(() => tab.focus());
    game.change((state) => { state.meeting = makeMeeting().meeting; });
    expect(speech()).toHaveFocus();
    answerAll(game, '12');
    press('3');
    game.tick();
    expect(screen.getByRole('dialog', { name: 'Assembleia ganha' })).toHaveFocus();
    seconds(8);
    expect(tab).toHaveFocus();
  });

  it('is not taken back from where it has gone meanwhile', async () => {
    const game = renderUi({ start: 'busy' });
    const inbox = await game.open('ui.inbox.title');
    game.change((state) => { state.meeting = makeMeeting().meeting; });
    answerAll(game, '12');
    press('3');
    game.tick();
    const computer = screen.getByRole('button', { name: 'Computador' });
    act(() => computer.focus());
    seconds(8);
    expect(screen.getAllByRole('dialog')).toEqual([inbox]);
    expect(computer).toHaveFocus();
  });
});
