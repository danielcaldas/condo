import { cleanup, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatMoney, t } from '../../copy/index.ts';
import { districtNames, peopleNames } from '../../copy/names.ts';
import { lotById } from '../../engine/helpers.ts';
import { makeTask, makeWorker } from '../../testing/make.ts';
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
      features: `${t('ui.proposals.feature.elevator')}, ${t('ui.proposals.feature.pump')}`,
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
    expect(card()).toHaveTextContent(t('ui.proposals.invalid'));
    await game.user.click(button('ui.proposals.save'));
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
