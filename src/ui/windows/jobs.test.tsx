import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Candidate, Task } from '../../contracts/types.ts';
import { ui } from '../../copy/pt-PT/ui.ts';
import { type CopyKey, type CopyParams, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { makeTask, makeWorker } from '../../testing/make.ts';
import { readHelp } from '../testing/help.ts';
import { renderUi } from '../testing/render.tsx';

// Only the clock that tells a double click from two decisions; `later` moves it.
beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => { vi.useRealTimers(); });
const later = (ms: number) => vi.advanceTimersByTime(ms);

const text = (key: CopyKey, params?: CopyParams) => t(key, params).replace(/\s+/g, ' ');

it('hires only whom the company can pay for a week', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.candidates = state.candidates.slice(0, 1);
    Object.assign(state.candidates[0]!, { id: 'ana', stars: { office: 1, cleaning: 1, maintenance: 0 } });
    // The wage is 60 + 2 x 30 euros.
    state.cashCents = 11_999;
  });
  const hire = within(await game.open('ui.jobs.title')).getByRole('button', { name: /^Contratar/ });
  await game.user.click(hire);
  expect(game.store.sent).toEqual([]);
  game.change((state) => { state.cashCents = 12_000; });
  await game.user.click(hire);
  expect(game.store.sent).toEqual([{ type: 'hire', candidateId: 'ana' }]);
});

it('shows a face that stays the same once hired', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.candidates = state.candidates.slice(0, 1);
    state.candidates[0]!.nameIndex = 17;
    state.workers = [makeWorker({ nameIndex: 17 })];
  });
  // Pictures are decoration with no role, so look for the drawing itself, whatever its size.
  const face = (row: HTMLElement) => row.querySelector('svg')!.innerHTML;
  const candidate = within(await game.open('ui.jobs.title')).getByRole('listitem');
  const worker = within(await game.open('ui.workers.title')).getByRole('listitem');
  expect(face(worker)).toBe(face(candidate));
  game.change((state) => { state.workers[0]!.nameIndex = 18; });
  expect(face(worker)).not.toBe(face(candidate));
});

it('compares stars, trait, wage and what hiring costs now', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.candidates = state.candidates.slice(0, 2);
    Object.assign(state.candidates[0]!, { nameIndex: 4, trait: 'careful', stars: { office: 0, cleaning: 3, maintenance: 1 } });
    Object.assign(state.candidates[1]!, { nameIndex: 5, trait: null, stars: { office: 1, cleaning: 0, maintenance: 0 } });
    state.cashCents = 10_000;
  });
  const window = await game.open('ui.jobs.title');
  expect(window).toHaveTextContent(t('ui.jobs.cost'));
  const [dear, cheap] = within(window).getAllByRole('listitem');
  expect(dear).toHaveTextContent(peopleNames[4]!);
  expect(dear).toHaveTextContent(`Cuidadosa: ${t('ui.workers.traitShort.careful', { percent: '5%' })}`);
  expect(within(dear!).getAllByRole('img').map((stars) => stars.getAttribute('aria-label')))
    .toEqual([0, 3, 1].map((value) => t('ui.stars', { value, max: 3 })));
  // 60 + 4 x 30 euros a week, and 100 in cash.
  expect(dear).toHaveTextContent(`180,00 €${t('ui.jobs.perWeek')}`);
  expect(within(dear!).getByRole('button')).toHaveTextContent(text('ui.workers.missing', { amount: '80,00 €' }));
  expect(within(cheap!).getByRole('button')).toHaveTextContent(text('ui.jobs.now', { amount: '90,00 €' }));
});

it.each([[0, 7], [2, 5], [5, 2], [7 + 4, 3]])('on day %i says that new people come in %i days', async (day, days) => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => { state.tick = day * 300 + 299; });
  expect(await game.open('ui.jobs.title')).toHaveTextContent(t('ui.jobs.days', { days }));
});

it('says so on the last day, also when nobody is left', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => { state.tick = 6 * 300; });
  const window = await game.open('ui.jobs.title');
  expect(window).toHaveTextContent(t('ui.jobs.tomorrow'));
  game.change((state) => { state.candidates = []; state.workers = []; });
  expect(window).toHaveTextContent(t('ui.jobs.empty') + t('ui.jobs.tomorrow'));
});

it('keeps every row in place after hiring, and leads to the new person by keyboard', async () => {
  const game = renderUi({ start: 'busy' });
  const window = await game.open('ui.jobs.title');
  const names = () => within(window).getAllByRole('listitem').map((row) => row.querySelector('strong')!.textContent);
  const before = names();
  expect(before).toHaveLength(6);
  within(within(window).getAllByRole('listitem')[2]!).getByRole('button').focus();
  await game.user.keyboard('{Enter}');
  game.tick();
  expect(game.store.getState().candidates).toHaveLength(5);
  expect(names()).toEqual(before);
  const row = within(within(window).getAllByRole('listitem')[2]!);
  expect(row.getByRole('button')).toHaveTextContent(t('ui.jobs.details'));
  expect(within(window).getAllByRole('listitem')[2]).toHaveTextContent(t('ui.jobs.hired'));
  expect(row.getByRole('button')).toHaveFocus();
  later(501);
  await game.user.keyboard('{Enter}');
  const workers = screen.getByRole('dialog', { name: t('ui.workers.title') });
  expect(within(workers).getByRole('heading', { name: before[2]! })).toBeVisible();

  // Monday: only new faces.
  game.change((state) => { state.tick = 42 * 300 - 1; });
  game.tick();
  expect(within(window).getAllByRole('listitem')).toHaveLength(6);
  expect(within(window).queryByRole('button', { name: new RegExp(`^${t('ui.jobs.details')}`) })).toBeNull();
});

describe('what candidates say', () => {
  const lines = (subject: string) => [0, 1, 2, 3].map((i) => t(`ui.jobs.says.${subject}.${i}` as CopyKey));
  const spoken = (row: HTMLElement) => row.querySelector('q')!.textContent;

  /** The market with these people, and what each of them says. */
  async function market(people: Partial<Candidate>[]) {
    const game = renderUi({ start: 'busy' });
    game.change((state) => {
      state.cashCents = 1_000_000;
      state.workers = [];
      state.candidates = people.map((one, i) => ({ id: `c${i}`, nameIndex: i, trait: null, stars: { office: 0, cleaning: 0, maintenance: 2 }, ...one }));
    });
    const window = await game.open('ui.jobs.title');
    return { ...game, window, rows: () => within(window).getAllByRole('listitem') };
  }

  it('is about their trait, their inexperience or what they do best', async () => {
    const { rows } = await market([
      { trait: 'quick', stars: { office: 1, cleaning: 0, maintenance: 0 } }, { stars: { office: 0, cleaning: 1, maintenance: 0 } },
      { stars: { office: 1, cleaning: 0, maintenance: 2 } }, { stars: { office: 1, cleaning: 3, maintenance: 1 } },
      { stars: { office: 2, cleaning: 1, maintenance: 0 } }, { trait: 'relentless' },
    ]);
    const said = rows().map(spoken);
    (['quick', 'beginner', 'maintenance', 'cleaning', 'office', 'relentless'] as const)
      .forEach((subject, i) => expect(lines(subject)).toContain(said[i]));
  });

  it('is not repeated by the next one', async () => {
    const { rows } = await market([0, 4, 8, 12].map((nameIndex) => ({ nameIndex })));
    expect(new Set(rows().map(spoken)).size).toBe(4);
  });

  it('stays the same for the others when someone is hired, who smiles and says something else', async () => {
    const { rows, user, tick, window } = await market([{ nameIndex: 0 }, { nameIndex: 4 }, { nameIndex: 8 }]);
    const before = rows().map(spoken);
    const face = () => rows()[0]!.querySelector('svg')!.outerHTML;
    const calm = face();
    expect(window).not.toHaveTextContent(t('ui.jobs.hired'));
    await user.click(within(rows()[0]!).getByRole('button'));
    tick();
    expect(rows().slice(1).map(spoken)).toEqual(before.slice(1));
    expect(lines('hired')).toContain(spoken(rows()[0]!));
    expect(face()).not.toBe(calm);
    expect(rows()[0]).toHaveTextContent(t('ui.jobs.hired'));
    expect(rows()[1]).not.toHaveTextContent(t('ui.jobs.hired'));
  });

  it('fits in one line of the card', () => {
    const all = Object.entries(ui).filter(([key]) => key.startsWith('ui.jobs.says.'));
    expect(all).toHaveLength(8 * 4);
    for (const [, line] of all) expect(line.length).toBeLessThanOrEqual(38);
  });
});

it('hires once for a double click, and does not open the details that take the place of the button', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => { state.cashCents = 1_000_000; });
  const window = await game.open('ui.jobs.title');
  const card = within(within(window).getAllByRole('listitem')[0]!);
  await game.user.click(card.getByRole('button'));
  game.tick(3);
  await game.user.click(card.getByRole('button', { name: new RegExp(`^${t('ui.jobs.details')}`) }));
  expect(game.store.sent).toHaveLength(1);
  expect(screen.queryByRole('dialog', { name: t('ui.workers.title') })).toBeNull();
  // Two different people are two decisions, however fast.
  await game.user.click(within(within(window).getAllByRole('listitem')[1]!).getByRole('button'));
  expect(game.store.sent).toHaveLength(2);
});

it('keeps the card of someone who has already left, so that no other moves', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => { state.cashCents = 1_000_000; state.workers = []; });
  const window = await game.open('ui.jobs.title');
  const names = () => within(window).getAllByRole('listitem').map((row) => row.querySelector('strong')!.textContent);
  const before = names();
  await game.user.click(within(within(window).getAllByRole('listitem')[1]!).getByRole('button'));
  game.tick();
  game.change((state) => { state.workers = []; });
  expect(names()).toEqual(before);
  const card = within(window).getAllByRole('listitem')[1]!;
  expect(card).toHaveTextContent(t('ui.jobs.left'));
  expect(card).not.toHaveTextContent(t('ui.jobs.hired'));
  expect(within(card).queryByRole('button')).toBeNull();
});

it('leaves the focus in another window alone when someone is hired', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => { state.cashCents = 1_000_000; });
  const window = await game.open('ui.jobs.title');
  await game.user.click(within(within(window).getAllByRole('listitem')[0]!).getByRole('button'));
  const inbox = await game.open('ui.inbox.title');
  act(() => inbox.focus());
  game.tick();
  expect(window).toHaveTextContent(t('ui.jobs.hired'));
  expect(inbox).toHaveFocus();
});

it('leads to the new person, not to an older one with the same name', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.cashCents = 1_000_000;
    state.candidates = [{ ...state.candidates[0]!, nameIndex: 9, trait: null, stars: { office: 0, cleaning: 0, maintenance: 1 } }];
    state.workers = [makeWorker({ id: 'old', nameIndex: 9, stars: { office: 3, cleaning: 0, maintenance: 0 } })];
  });
  const card = within(await game.open('ui.jobs.title')).getByRole('listitem');
  await game.user.click(within(card).getByRole('button'));
  game.tick();
  later(501);
  await game.user.click(within(card).getByRole('button'));
  // 60 + 30 euros a week; the older one earns 150.
  expect(screen.getByRole('dialog', { name: t('ui.workers.title') })).toHaveTextContent(text('ui.workers.wage', { amount: '90,00 €' }));
});

describe('what the player needs to know to choose', () => {
  it('is what the weekends of a tireless person cost on top of the wage', async () => {
    const game = renderUi({ start: 'busy' });
    const show = (trait: Candidate['trait']) => game.change((state) => {
      state.candidates = [{ ...state.candidates[0]!, id: `one-${trait}`, trait, stars: { office: 0, cleaning: 1, maintenance: 1 } }];
    });
    show('relentless');
    const window = await game.open('ui.jobs.title');
    // 60 + 2 x 30 a week is 24 for each of five days, and two more at the same price.
    expect(window).toHaveTextContent(text('ui.jobs.weekendPay', { amount: '48,00 \u20ac' }));
    // Nobody else works at the weekend unless told to.
    for (const trait of ['quick', 'careful', null] as const) {
      show(trait);
      expect(window).toHaveTextContent(t('ui.jobs.perWeek'));
      expect(window).not.toHaveTextContent(/e dom\./);
    }
  });

  it('is what the week brings, to hold the wages against', async () => {
    const game = renderUi({ start: 'busy' });
    game.change((state) => {
      state.workers = [];
      state.shops = state.shops.slice(0, 1);
      state.buildings = state.buildings.slice(0, 2);
      for (const building of state.buildings) building.weeklyFeeCents = 11_500;
      Object.assign(state, { weekCommissionCents: 0, overtimeCents: 0 });
    });
    // Two fees of 115 less 50 of rent.
    expect(await game.open('ui.jobs.title')).toHaveTextContent(text('ui.jobs.profit', { amount: '180,00 \u20ac' }));
  });

  it('is where the work piles up, not counting what somebody has or what waits for something else', async () => {
    const game = renderUi({ start: 'busy' });
    game.change((state) => {
      const one = (id: string, more: Partial<Task>) => makeTask({ id, kind: 'issue', department: 'maintenance', ...more });
      state.tasks = [
        one('a', {}), one('b', {}), one('c', { blockedBy: 'a' }), one('d', { assignee: 'somebody' }),
        one('e', { kind: 'email', department: 'office' }), one('f', { kind: 'meeting', department: null }),
      ];
    });
    expect(await game.open('ui.jobs.title')).toHaveTextContent(t('ui.jobs.waiting', { office: 1, cleaning: 0, maintenance: 2 }));
  });

  it.each([[4, false], [5, true], [6, true], [7, false]])('is that most people are off at the weekend: day %i', async (day, shown) => {
    const game = renderUi({ start: 'busy' });
    game.change((state) => { state.tick = day * 300; });
    const window = await game.open('ui.jobs.title');
    expect(window.textContent!.includes(t('ui.jobs.weekend'))).toBe(shown);
  });
});

it('explains the stars once, whoever is looking for work', async () => {
  const game = renderUi({ start: 'early' });
  const shown = await game.open('ui.jobs.title');
  await readHelp(game.user, shown, t('help.stars.about'), t('help.stars'));
  expect(within(shown).getAllByRole('listitem').length).toBeGreaterThan(1);
});
