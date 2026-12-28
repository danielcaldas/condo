import { cleanup, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GameState } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { districtNames, peopleNames } from '../../copy/names.ts';
import { lotById } from '../../engine/helpers.ts';
import { makeTask, makeWorker } from '../../testing/make.ts';
import { readHelp } from '../testing/help.ts';
import { renderUi } from '../testing/render.tsx';

const LINES = { management: 5_000, cleaning: 3_000, maintenance: 2_000, others: 1_500 };
const chance = (percent: number, words: 'sure' | 'likely' | 'toss' | 'unlikely' | 'hopeless') =>
  t('ui.proposals.chance', { percent, words: t(`ui.proposals.chance.${words}`) });

/** One open request of 115 euros a week, from a company of reputation 50, with its office task. */
async function withRequest() {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.reputation = 50;
    state.cashCents = 100_000;
    state.proposals = state.proposals.slice(0, 1);
    Object.assign(state.proposals[0]!, {
      id: 'p', clientNameIndex: 2, size: 'M', features: ['elevator', 'pump'], status: 'open',
      suggested: { ...LINES }, lines: { ...LINES }, expiresTick: state.tick + 900, answerTick: null,
    });
    state.tasks = [makeTask({ kind: 'proposal', id: 'office', proposalId: 'p', createdTick: state.tick })];
    state.workers = [];
    state.player.job = null;
    state.player.movement = null;
  });
  const open = () => game.open('ui.proposals.title');
  const window = await open();
  const card = () => within(screen.getByRole('dialog', { name: t('ui.proposals.title') })).getByRole('listitem');
  const field = (line: keyof typeof LINES) =>
    within(card()).getByRole('textbox', { name: t(`ui.proposals.line.${line}`) });
  const button = (key: Parameters<typeof t>[0]) =>
    within(card()).getByRole('button', { name: `${t(key)}: ${peopleNames[2]}` });
  const type = async (line: keyof typeof LINES, text: string) => {
    await game.user.clear(field(line));
    await game.user.type(field(line), text);
  };
  const close = () => game.user.click(screen.getByRole('button', {
    name: t('ui.closeWindow', { window: t('ui.proposals.title') }),
  }));
  return { game, window, card, field, button, type, open, close };
}

describe('the list', () => {
  it('shows who asked, what for, where and until when, and the lot on the map', async () => {
    const { game, card } = await withRequest();
    const state = game.store.getState();
    expect(card()).toHaveTextContent(peopleNames[2]!);
    expect(card()).toHaveTextContent(t('ui.size.M'));
    expect(card()).toHaveTextContent(t('ui.proposals.features', {
      features: `${t('ui.proposals.feature.elevator')} e ${t('ui.proposals.feature.pump')}`,
    }));
    const lot = lotById(state, state.proposals[0]!.lotId);
    const district = state.town.districts.find(({ lots }) => lots.includes(lot))!;
    expect(card()).toHaveTextContent(districtNames[district.index]!);
    // Due as the fourth day from today starts, so the third after today is the last.
    game.change((other) => { other.proposals[0]!.expiresTick = (Math.floor(other.tick / 300) + 4) * 300; });
    expect(card()).toHaveTextContent(t('ui.due.days', { days: 3 }));
    await game.user.click(within(card()).getByRole('button', { name: t('ui.proposals.show', { name: peopleNames[2]! }) }));
    expect(game.focusOn.mock.calls).toEqual([[lot.tile]]);
  });

  it('puts what waits for a price before what waits for an answer, and says when it comes', async () => {
    const { game, window } = await withRequest();
    game.change((state) => {
      const open = state.proposals[0]!;
      state.proposals = [
        { ...open, id: 's', clientNameIndex: 4, status: 'sent', answerTick: state.tick + 300 },
        open,
      ];
    });
    const [first, second] = within(window).getAllByRole('listitem');
    expect(first).toHaveTextContent(peopleNames[2]!);
    expect(second).toHaveTextContent(peopleNames[4]!);
    expect(second).toHaveTextContent(t('ui.proposals.answerTomorrow'));
    expect(within(second!).queryByRole('textbox')).toBeNull();
    game.change((state) => { state.proposals[0]!.answerTick = state.tick + 1; });
    expect(second).toHaveTextContent(t('ui.proposals.answerToday'));
  });
});

describe('the price', () => {
  it('follows the typing with the total and the chance in words, sending nothing', async () => {
    const { game, card, type } = await withRequest();
    expect(card()).toHaveTextContent(chance(70, 'likely'));
    expect(card().textContent).toContain(t('ui.proposals.suggested', { amount: formatMoney(11_500) }));
    // 92 is 20% under the 115 suggested, 149.50 is 30% over.
    await type('management', '27');
    expect(card().textContent).toContain(formatMoney(9_200));
    expect(card()).toHaveTextContent(chance(91, 'sure'));
    await type('management', '84,50');
    expect(card().textContent).toContain(formatMoney(14_950));
    expect(card()).toHaveTextContent(chance(22, 'unlikely'));
    await game.user.tab();
    game.tick(2);
    expect(game.store.sent).toEqual([]);
  });

  it('words the chance by the number shown', async () => {
    const { card, type } = await withRequest();
    // 122.40 against 115 suggested is a chance of 59.7%, which reads as 60.
    await type('management', '57,40');
    expect(card()).toHaveTextContent(chance(60, 'likely'));
  });

  it('counts the company reputation in the chance', async () => {
    const { game, card } = await withRequest();
    game.change((state) => { state.reputation = 90; });
    expect(card()).toHaveTextContent(chance(88, 'sure'));
  });

  it('is sent only when saved, by button or by Enter', async () => {
    const { game, card, field, button, type } = await withRequest();
    await type('cleaning', '40');
    await game.user.click(button('ui.proposals.save'));
    const first = { ...LINES, cleaning: 4_000 };
    expect(game.store.sent).toEqual([{ type: 'setProposalPrice', proposalId: 'p', lines: first }]);
    game.tick();
    // The button has gone; the keyboard stays on the request.
    expect(card()).toContainElement(document.activeElement as HTMLElement);
    expect(within(card()).queryByText(t('ui.proposals.unsaved'))).toBeNull();
    await type('others', '1.234,50{Enter}');
    expect(game.store.sent.at(-1)).toEqual({
      type: 'setProposalPrice', proposalId: 'p', lines: { ...first, others: 123_450 },
    });
    game.tick();
    expect(field('others')).toHaveValue('1234,50');
    expect(within(card()).queryByText(t('ui.proposals.unsaved'))).toBeNull();
  });

  it('keeps what was typed when the window is closed, until it is saved or discarded', async () => {
    const { game, card, field, button, type, open, close } = await withRequest();
    await type('cleaning', '45');
    await close();
    await open();
    expect(field('cleaning')).toHaveValue('45');
    expect(card()).toHaveTextContent(t('ui.proposals.unsaved'));
    await game.user.click(button('ui.proposals.discard'));
    expect(field('cleaning')).toHaveValue('30,00');
    await close();
    await open();
    expect(field('cleaning')).toHaveValue('30,00');
    expect(game.store.sent).toEqual([]);
  });

  it('drops the typing with Escape, and only the next Escape closes the window', async () => {
    const { game, field, type } = await withRequest();
    await type('cleaning', '45{Escape}');
    expect(field('cleaning')).toHaveValue('30,00');
    await game.user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(['', 'abc', '-5'])('does not send "%s"', async (text) => {
    const { game, card, button, field } = await withRequest();
    await game.user.clear(field('cleaning'));
    if (text) await game.user.type(field('cleaning'), text);
    await game.user.click(button('ui.proposals.save'));
    expect(card()).toHaveTextContent(t('ui.proposals.invalid'));
    await game.user.type(field('cleaning'), '{Enter}');
    expect(game.store.sent).toEqual([]);
  });

  it('goes back to the suggested price in one click', async () => {
    const { game, field, button, type } = await withRequest();
    game.change((state) => { state.proposals[0]!.lines = { ...LINES, others: 9_000 }; });
    await type('cleaning', '1');
    await game.user.click(button('ui.proposals.useSuggested'));
    expect(game.store.sent).toEqual([{ type: 'setProposalPrice', proposalId: 'p', lines: LINES }]);
    game.tick();
    expect(field('cleaning')).toHaveValue('30,00');
    expect(field('others')).toHaveValue('15,00');
  });

  it('waits while the clock is stopped, keeping the typing and saying why', async () => {
    const { game, window, field, button, type } = await withRequest();
    game.change((state) => { state.paused = true; });
    expect(window).toHaveTextContent(t('ui.cannotActNow'));
    await type('cleaning', '45{Enter}');
    await game.user.click(button('ui.proposals.save'));
    await game.user.click(button('ui.proposals.useSuggested'));
    expect(game.store.sent).toEqual([]);
    expect(field('cleaning')).toHaveValue('45');
  });
});

describe('a price half typed', () => {
  it('raises no error and keeps the total and the chance, until the field is left', async () => {
    const { game, card, field, button } = await withRequest();
    const complaint = () => within(card()).queryByRole('alert');
    const invalid = () => within(card()).getAllByRole('textbox').map((box) => box.getAttribute('aria-invalid'));
    await game.user.clear(field('cleaning'));
    expect(complaint()).toBeNull();
    expect(card()).toHaveTextContent(chance(70, 'likely'));
    expect(card().textContent).toContain(formatMoney(11_500));
    expect(invalid()).toEqual(['false', 'false', 'false', 'false']);
    expect(button('ui.proposals.save')).toHaveAttribute('aria-disabled', 'true');
    await game.user.tab();
    expect(complaint()).toHaveTextContent(t('ui.proposals.invalid'));
    expect(within(card()).queryByRole('progressbar')).toBeNull();
    // Only the field that is wrong.
    expect(invalid()).toEqual(['false', 'true', 'false', 'false']);
    expect(field('cleaning')).toHaveAccessibleDescription(t('ui.proposals.invalid'));
    expect(button('ui.proposals.save')).toHaveAccessibleDescription(t('ui.proposals.invalid'));
    await game.user.type(field('cleaning'), '30');
    expect(complaint()).toBeNull();
    // Once put right, a new slip is again only told on leaving.
    await game.user.clear(field('cleaning'));
    expect(complaint()).toBeNull();
    await game.user.keyboard('{Enter}');
    expect(complaint()).not.toBeNull();
    expect(game.store.sent).toEqual([]);
  });

  it('still says what is wrong when the window is closed and opened again', async () => {
    const { game, card, field, open, close } = await withRequest();
    await game.user.clear(field('cleaning'));
    await close();
    await open();
    expect(within(card()).getByRole('alert')).toHaveTextContent(t('ui.proposals.invalid'));
    expect(field('cleaning')).toHaveAttribute('aria-invalid', 'true');
  });

  it('reads a comma with nothing after it as the whole number', async () => {
    const { game, card, field, type } = await withRequest();
    await type('management', '120,');
    expect(within(card()).queryByRole('alert')).toBeNull();
    expect(card().textContent).toContain(formatMoney(18_500));
    await game.user.keyboard('{Enter}');
    expect(game.store.sent).toEqual([{ type: 'setProposalPrice', proposalId: 'p', lines: { ...LINES, management: 12_000 } }]);
    expect(field('management')).toHaveValue('120,');
  });

  it('marks every touched field when it is the total that is zero, and sends nothing', async () => {
    const { game, card, field, button, type } = await withRequest();
    for (const line of ['management', 'cleaning', 'maintenance', 'others'] as const) await type(line, '0');
    await game.user.click(button('ui.proposals.save'));
    await game.user.type(field('others'), '{Enter}');
    expect(game.store.sent).toEqual([]);
    expect(card()).toHaveTextContent(t('ui.proposals.invalid'));
    for (const box of within(card()).getAllByRole('textbox')) expect(box).toHaveAttribute('aria-invalid', 'true');
  });

  it.each([['12,34', 1_234], ['1,005', 100], ['1000000', 100_000_000]])('reads %s as %i cents', async (text, cents) => {
    const { game, type } = await withRequest();
    await type('cleaning', `${text}{Enter}`);
    expect(game.store.sent).toEqual([{ type: 'setProposalPrice', proposalId: 'p', lines: { ...LINES, cleaning: cents } }]);
  });

  it('refuses more than a million', async () => {
    const { game, card, type } = await withRequest();
    await type('cleaning', '1000000,01{Enter}');
    expect(game.store.sent).toEqual([]);
    expect(card()).toHaveTextContent(t('ui.proposals.invalid'));
  });

  it('keeps what was typed in one field while another is typed in', async () => {
    const { game, field, button, type } = await withRequest();
    await type('cleaning', '40');
    await type('others', '10');
    expect(field('cleaning')).toHaveValue('40');
    await game.user.click(button('ui.proposals.save'));
    expect(game.store.sent).toEqual([
      { type: 'setProposalPrice', proposalId: 'p', lines: { ...LINES, cleaning: 4_000, others: 1_000 } },
    ]);
  });

  it('lets the lines not touched go on following the game', async () => {
    const { game, card, field, button, type } = await withRequest();
    await type('cleaning', '40');
    game.change((state) => { state.proposals[0]!.lines = { ...LINES, management: 7_000 }; });
    expect(field('management')).toHaveValue('70,00');
    expect(card().textContent).toContain(formatMoney(14_500));
    await game.user.click(button('ui.proposals.save'));
    expect(game.store.sent).toEqual([
      { type: 'setProposalPrice', proposalId: 'p', lines: { ...LINES, management: 7_000, cleaning: 4_000 } },
    ]);
  });

  it('is neither sent nor left as typed when it is the price already there', async () => {
    const { game, field, type } = await withRequest();
    await type('cleaning', '30{Enter}');
    expect(game.store.sent).toEqual([]);
    await type('cleaning', '30');
    await game.user.tab();
    expect(field('cleaning')).toHaveValue('30,00');
    expect(game.store.sent).toEqual([]);
  });

  it('is not reported as lost when the proposal leaves right after it is saved', async () => {
    const { game, window, type } = await withRequest();
    await type('cleaning', '40{Enter}');
    game.change((state) => { state.proposals = []; });
    expect(within(window).queryByRole('alert')).toBeNull();
  });

  it('keeps the chance between 1 and 99, however cheap or dear', async () => {
    const { card, type } = await withRequest();
    for (const line of ['cleaning', 'maintenance', 'others'] as const) await type(line, '0');
    await type('management', '1');
    expect(card()).toHaveTextContent(chance(99, 'sure'));
    await type('management', '900');
    expect(card()).toHaveTextContent(chance(1, 'hopeless'));
  });
});

describe('buttons that cannot be used', () => {
  it('say on themselves that the clock is stopped', async () => {
    const { game, button, type, window } = await withRequest();
    await type('cleaning', '45');
    game.change((state) => { state.paused = true; });
    for (const key of ['ui.proposals.save', 'ui.proposals.useSuggested', 'ui.proposals.prepare'] as const) {
      expect(button(key)).toHaveAttribute('aria-disabled', 'true');
      expect(button(key)).toHaveAccessibleDescription(t('ui.cannotActNow'));
    }
    const percentage = within(window).getByRole('textbox', { name: t('ui.proposals.autoField') });
    expect(percentage).toHaveAccessibleDescription(t('ui.cannotActNow'));
    expect(within(window).getByRole('button', { name: t('ui.moreOf', { label: t('ui.proposals.autoField') }) }))
      .toHaveAccessibleDescription(t('ui.cannotActNow'));
  });

  it('say why when there is nothing to do', async () => {
    const { button, type } = await withRequest();
    expect(button('ui.proposals.useSuggested')).toHaveAttribute('aria-disabled', 'true');
    expect(button('ui.proposals.useSuggested'))
      .toHaveAccessibleDescription(expect.stringContaining(t('ui.proposals.isSuggested')) as unknown as string);
    await type('cleaning', '45');
    expect(button('ui.proposals.prepare')).toHaveAccessibleDescription(t('ui.proposals.prepareFirst'));
  });
});

describe('when the game moves a request', () => {
  const sendIt = (state: GameState) => {
    Object.assign(state.proposals[0]!, { status: 'sent', answerTick: state.tick + 300 });
    state.tasks = [];
  };

  it('keeps the keyboard on it once sent, and in the window after the notice', async () => {
    const { game, window, card, field } = await withRequest();
    await game.user.type(field('cleaning'), '5');
    game.change(sendIt);
    expect(card()).toHaveFocus();
    await game.user.click(within(card()).getByRole('button', { name: t('ui.proposals.ok') }));
    expect(window).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(document.body);
  });

  it('keeps the keyboard in the window when it goes while being typed, and after the notice', async () => {
    const { game, window, field } = await withRequest();
    await game.user.type(field('cleaning'), '5');
    game.change((state) => { state.proposals = []; state.tasks = []; });
    expect(document.activeElement).not.toBe(document.body);
    expect(window).toContainElement(document.activeElement as HTMLElement);
    await game.user.click(within(window).getByRole('button', { name: t('ui.proposals.ok') }));
    expect(document.activeElement).not.toBe(document.body);
    expect(window).toContainElement(document.activeElement as HTMLElement);
  });

  it('keeps the keyboard on it when a worker takes the task from under Preparar', async () => {
    const { game, card, button } = await withRequest();
    button('ui.proposals.prepare').focus();
    game.change((state) => {
      state.workers = [makeWorker({ id: 'w' })];
      state.tasks[0]!.assignee = 'w';
    });
    expect(card()).toHaveFocus();
  });

  it('does not take the keyboard from elsewhere', async () => {
    const { game } = await withRequest();
    const outside = screen.getByRole('button', { name: t('ui.computer') });
    outside.focus();
    game.change((state) => { state.proposals = []; });
    expect(outside).toHaveFocus();
  });

  it('never scrolls the window when it moves the keyboard', async () => {
    const { game, card, button, type } = await withRequest();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    /** What was asked of the focus calls on the request itself. */
    const asked = () => {
      const options = focus.mock.calls.filter((_, i) => focus.mock.contexts[i] === card()).map(([first]) => first);
      focus.mockClear();
      return options;
    };
    await type('cleaning', '45');
    focus.mockClear();
    await game.user.click(button('ui.proposals.discard'));
    expect(asked()).toEqual([{ preventScroll: true }]);
    button('ui.proposals.prepare').focus();
    game.change(sendIt);
    expect(asked()).toEqual([{ preventScroll: true }]);
    focus.mockRestore();
  });

  it('keeps the keyboard on the request after Descartar', async () => {
    const { game, card, button, type } = await withRequest();
    await type('cleaning', '45');
    await game.user.click(button('ui.proposals.discard'));
    expect(card()).toContainElement(document.activeElement as HTMLElement);
  });
});

describe('the order and the marks', () => {
  it('puts the nearest deadline and the nearest answer first', async () => {
    const { game, window } = await withRequest();
    game.change((state) => {
      const [first] = state.proposals;
      const make = (id: string, name: number, status: 'open' | 'sent', when: number) => ({
        ...first!, id, clientNameIndex: name, status,
        expiresTick: state.tick + when, answerTick: status === 'sent' ? state.tick + when : null,
      });
      state.proposals = [
        make('a', 3, 'open', 900), make('b', 4, 'sent', 600), make('c', 5, 'open', 600), make('d', 6, 'sent', 300),
      ];
      state.tasks = [];
    });
    const names = (list: 'ui.proposals.open' | 'ui.proposals.sent') =>
      within(within(window).getByRole('list', { name: t(list) })).getAllByRole('listitem')
        .map((item) => item.querySelector('strong')!.textContent);
    expect(names('ui.proposals.open')).toEqual([peopleNames[5], peopleNames[3]]);
    expect(names('ui.proposals.sent')).toEqual([peopleNames[6], peopleNames[4]]);
  });

  it('counts only the requests still to send, on the computer', async () => {
    const { game, window } = await withRequest();
    game.change((state) => {
      state.proposals.push({ ...state.proposals[0]!, id: 's', status: 'sent', answerTick: state.tick + 300 });
    });
    expect(window).toBeInTheDocument();
    const entry = screen.getByRole('button', { name: t('ui.proposals.title') });
    expect(entry).toHaveAccessibleDescription(expect.stringMatching(/^\D*1\D*$/) as unknown as string);
  });

  it('marks an overdue request in red', async () => {
    const { game, card } = await withRequest();
    game.change((state) => { state.proposals[0]!.expiresTick = state.tick; });
    expect(within(card()).getByText(t('ui.due.late'))).toHaveClass('bad');
  });
});

describe('a district opened while playing', () => {
  it('shows a request on one of its lots', async () => {
    const { game, card } = await withRequest();
    game.change((state) => {
      // Pushed in place, as the engine does.
      const district = structuredClone(state.town.districts[0]!);
      district.index = 1;
      district.lots = [{ id: 'new', kind: 'building', tile: { x: 3, y: 3 }, access: { x: 3, y: 4 } }];
      state.town.districts.push(district);
      state.proposals[0]!.lotId = 'new';
    });
    expect(card()).toHaveTextContent(districtNames[1]!);
  });
});

describe('preparing', () => {
  it('is offered as a task of its own, and then shows who is on it', async () => {
    const { game, card, button } = await withRequest();
    expect(card()).toHaveTextContent(t('ui.proposals.canChange'));
    await game.user.click(button('ui.proposals.prepare'));
    expect(game.store.sent).toEqual([{ type: 'startTask', taskId: 'office' }]);
    game.tick();
    expect(card()).toContainElement(document.activeElement as HTMLElement);
    expect(card()).toHaveTextContent(t('ui.proposals.you'));
    expect(within(card()).queryByRole('button', { name: new RegExp(`^${t('ui.proposals.prepare')}:`) })).toBeNull();
    expect(card()).toHaveTextContent(t('ui.proposals.canChange'));
  });

  it('says how long it takes, and warns when that is too long', async () => {
    const { game, card } = await withRequest();
    game.change((state) => {
      // At the door of the shop, with 20 seconds of work.
      state.player.pos = { ...lotById(state, state.shops[0]!.lotId).access };
      Object.assign(state.tasks[0]!, { place: 'shop', department: 'office', baseSeconds: 20, dueTick: state.tick + 200 });
      state.proposals[0]!.expiresTick = state.tick + 200;
    });
    const times = `${t('ui.task.atShop')}, trabalho 20 s`;
    expect(card()).toHaveTextContent(`${times}. ${t('ui.proposals.canChange')}`);
    expect(within(card()).getByText('Prazo: 20 s')).toHaveClass('warning');
    game.change((state) => { state.tasks[0]!.dueTick -= 1; });
    expect(within(card()).getByText(t('ui.proposals.tooLate', { times }))).toHaveClass('proposals-error');
    // Somebody is on it: how long it would take the player no longer matters.
    game.change((state) => { state.tasks[0]!.assignee = 'player'; });
    expect(card()).not.toHaveTextContent(times);
  });

  it('counts the way to the shop too', async () => {
    const { game, card } = await withRequest();
    game.change((state) => {
      const door = lotById(state, state.shops[0]!.lotId).access;
      // Four road tiles away, however the roads go: a second and more.
      state.player.pos = state.town.districts[0]!.roads.find(({ x, y }) => Math.abs(x - door.x) + Math.abs(y - door.y) === 4)!;
      Object.assign(state.tasks[0]!, { place: 'shop', department: 'office', baseSeconds: 20, dueTick: state.tick + 205 });
    });
    expect(card()).toHaveTextContent(/Loja a \d+ s, trabalho 20 s: j. n.o chegas a tempo/);
  });

  it('names the worker on it, on the way and then at work', async () => {
    const { game, card } = await withRequest();
    game.change((state) => {
      state.workers = [makeWorker({ id: 'w', nameIndex: 7, job: { taskId: 'office', phase: 'travel', elapsedTicks: 0, totalTicks: 9, attempt: 1 } })];
      state.tasks[0]!.assignee = 'w';
    });
    expect(card()).toHaveTextContent(t('ui.proposals.going', { name: peopleNames[7]! }));
    game.change((state) => { state.workers[0]!.job!.phase = 'work'; });
    expect(card()).toHaveTextContent(t('ui.proposals.preparing', { name: peopleNames[7]! }));
  });

  it('cannot be started while a typed price is not saved', async () => {
    const { game, card, button, type } = await withRequest();
    await type('cleaning', '45');
    expect(card()).toHaveTextContent(t('ui.proposals.prepareFirst'));
    await game.user.click(button('ui.proposals.prepare'));
    expect(game.store.sent).toEqual([]);
    game.change((state) => {
      state.workers = [makeWorker({ id: 'w' })];
      state.tasks[0]!.assignee = 'w';
    });
    // Someone is on it anyway: say which price would go out.
    expect(card().textContent).toContain(t('ui.proposals.sendsSaved', { amount: formatMoney(11_500) }));
  });

  it('says so when the proposal leaves without the typed price', async () => {
    const { game, window, card, type, close, open } = await withRequest();
    await type('cleaning', '45');
    await close();
    game.change((state) => {
      Object.assign(state.proposals[0]!, { status: 'sent', answerTick: state.tick + 300 });
      state.tasks = [];
    });
    await open();
    const notice = within(card()).getByRole('alert');
    expect(notice.textContent).toContain(t('ui.proposals.sentWithout', { sent: formatMoney(11_500) }));
    // Once answered, the proposal is gone; the notice is not.
    game.change((state) => { state.proposals = []; });
    const reopened = screen.getByRole('dialog', { name: t('ui.proposals.title') });
    expect(reopened).toHaveTextContent(t('ui.proposals.gone', { name: peopleNames[2]! }));
    await game.user.click(within(reopened).getByRole('button', { name: t('ui.proposals.ok') }));
    expect(within(reopened).queryByRole('alert')).toBeNull();
    expect(game.store.sent).toEqual([]);
    expect(window).not.toBe(reopened);
  });

  it('says nothing of a saved price, and nothing to a new company', async () => {
    const { game, button, type, window } = await withRequest();
    await type('cleaning', '45');
    await game.user.click(button('ui.proposals.save'));
    game.tick();
    game.change((state) => { state.proposals = []; });
    expect(within(window).queryByRole('alert')).toBeNull();

    cleanup();
    const other = await withRequest();
    await other.type('cleaning', '45');
    other.game.change((state) => { state.seed += 1; });
    // Same proposal id in another company.
    expect(other.field('cleaning')).toHaveValue('30,00');
    other.game.change((state) => { state.proposals = []; });
    expect(within(other.window).queryByRole('alert')).toBeNull();
  });
});

describe('the starting percentage', () => {
  async function field() {
    const made = await withRequest();
    return {
      ...made,
      input: within(made.window).getByRole('textbox', { name: t('ui.proposals.autoField') }),
    };
  }

  it('sends what is typed, and shows who it is for and its limits', async () => {
    const { game, window, input } = await field();
    expect(window).toHaveTextContent(t('ui.proposals.autoDetail'));
    expect(window).toHaveTextContent(t('ui.proposals.autoLimits', { min: 1, max: 500 }));
    await game.user.clear(input);
    await game.user.type(input, '120{Enter}');
    expect(game.store.sent).toEqual([{ type: 'setAutoPrice', percent: 120 }]);
  });

  it.each(['0', '501'])('refuses %s', async (text) => {
    const { game, window, input } = await field();
    await game.user.clear(input);
    await game.user.type(input, `${text}{Enter}`);
    expect(window).toHaveTextContent(t('ui.outOfRange', { min: '1', max: '500' }));
    expect(game.store.sent).toEqual([]);
  });
});

it('explains the suggested price next to it, outside what describes the button', async () => {
  const game = renderUi({ start: 'busy' });
  const shown = await game.open('ui.proposals.title');
  const [card] = within(shown).getAllByRole('listitem');
  await readHelp(game.user, card!, t('help.price.about'), t('help.price'));
  const button = within(card!).getByRole('button', { name: t('help.about', { about: t('help.price.about') }) });
  expect(button.closest('[id]')?.tagName).not.toBe('SPAN');
});
