import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState, Worker } from '../../contracts/types.ts';
import { type CopyKey, type CopyParams, t } from '../../copy/index.ts';
import { buildingNames, peopleNames } from '../../copy/names.ts';
import { makeIssue, makeTask, makeWorker } from '../../testing/make.ts';
import { renderUi } from '../testing/render.tsx';

/** A copy text as toHaveTextContent sees it: money has a space that does not break. */
const text = (key: CopyKey, params?: CopyParams) => t(key, params).replace(/\s+/g, ' ');
const WEDNESDAY = 2 * 300 + 50;
const SATURDAY = 5 * 300 + 50;
const SUNDAY = 6 * 300 + 50;
const job = (taskId: string, phase: 'travel' | 'work') => ({ taskId, phase, elapsedTicks: 1, totalTicks: 900, attempt: 1 as const });
const walk = { route: { path: [{ x: 0, y: 0 }, { x: 1, y: 0 }], teleportAfter: null, distance: 1 }, elapsedTicks: 0, totalTicks: 900 };

// Only the clock that tells a double click from two decisions; `later` moves it.
beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => { vi.useRealTimers(); });
const later = (ms: number) => vi.advanceTimersByTime(ms);

/** The early game with this team, enough money, and nothing that needs anybody. */
async function withTeam(team: Partial<Worker>[], edit: (state: GameState) => void = () => {}) {
  const game = renderUi();
  game.change((state) => {
    state.tick = WEDNESDAY;
    state.tasks = [];
    state.proposals = [];
    state.cashCents = 1_000_000;
    state.workers = team.map((one, i) => makeWorker({ id: `w${i}`, nameIndex: i, pos: { ...state.player.pos }, ...one }));
    edit(state);
  });
  const window = await game.open('ui.workers.title');
  return { ...game, window, rows: () => within(window).queryAllByRole('listitem') };
}

/** One person's details, opened from the list. */
async function withPerson(one: Partial<Worker>, edit?: (state: GameState) => void) {
  const game = await withTeam([one], edit);
  await game.user.click(within(game.rows()[0]!).getByRole('button'));
  const section = (key: CopyKey) => within(game.window).getByRole('region', { name: t(key) });
  const button = (name: string | RegExp) => within(game.window).getByRole('button', { name });
  const toggle = (name: string) => within(game.window).getByRole('switch', { name: (spoken) => spoken.replace(/\s+/g, ' ') === name });
  return { ...game, section, button, toggle };
}

const upgradeButton = (stat: 'speed' | 'accuracy') => new RegExp(`, ${t(`ui.workers.${stat}`)}: `);

describe('the team', () => {
  it('says who is on it, what they can do and who is missing', async () => {
    const game = renderUi();
    const team = await game.open('ui.workers.title');
    expect(team).toHaveTextContent(t('ui.workers.empty'));
    game.change((state) => {
      state.workers.push(makeWorker({ nameIndex: 1, trait: 'quick', stars: { office: 3, cleaning: 0, maintenance: 1 }, absentToday: true }));
    });
    const row = within(team).getByRole('listitem');
    expect(row).toHaveTextContent(peopleNames[1]!);
    expect(row).toHaveTextContent(t('ui.workers.absent'));
    expect(row).toHaveTextContent('Despachado');
    expect(row).toHaveTextContent(t('ui.workers.traitShort.quick', { percent: '10%' }));
    expect(within(row).getAllByRole('img').map((stars) => stars.getAttribute('aria-label')))
      .toEqual([3, 0, 1].map((value) => t('ui.stars', { value, max: 3 })));
  });

  it('says what everyone is doing and where', async () => {
    const { rows, change } = await withTeam([
      { job: job('door', 'travel'), movement: walk }, { job: job('mail', 'work') }, {}, { movement: walk },
      { absentToday: true, job: job('stairs', 'work') }, { departments: [] },
    ], (state) => {
      const buildingId = state.buildings[0]!.id;
      state.buildings[0]!.nameIndex = 3;
      state.tasks = [
        makeIssue({ id: 'door', issue: 'stuckDoor', buildingId, assignee: 'w0' }),
        makeTask({ id: 'mail', kind: 'email', buildingId, assignee: 'w1' }),
        makeTask({ id: 'stairs', kind: 'cleaning', buildingId, assignee: 'w4' }),
      ];
    });
    const [door, mail, waiting, returning, finishing, unused] = rows();
    expect(door).toHaveTextContent(`${t('ui.workers.travelling', { task: t('ui.issue.stuckDoor') })} · ${buildingNames[3]}`);
    expect(mail).toHaveTextContent(`${t('ui.workers.working', { task: t('ui.task.email') })} · ${t('ui.workers.atShop')}`);
    expect(waiting).toHaveTextContent(t('ui.workers.free') + t('ui.workers.waiting'));
    expect(waiting).not.toHaveTextContent(t('ui.workers.noDepartment'));
    expect(returning).toHaveTextContent(t('ui.workers.free') + t('ui.workers.returning'));
    // Whoever has a task in hand finishes it, day off or not.
    expect(finishing).toHaveTextContent(t('ui.workers.working', { task: t('ui.task.cleaning') }));
    expect(finishing).not.toHaveTextContent(t('ui.workers.absent'));
    expect(unused).toHaveTextContent(t('ui.workers.free') + t('ui.workers.noDepartment') + t('ui.workers.awaitingOrders'));

    change((state) => { state.tick = SATURDAY; state.workers[3]!.weekend.sat = true; });
    expect(waiting).toHaveTextContent(t('ui.workers.off'));
    expect(waiting).not.toHaveTextContent(t('ui.workers.free'));
    expect(returning).toHaveTextContent(t('ui.workers.free'));
  });

  it('names the departments each one handles alone, and none where the badge already says it', async () => {
    const { rows, change } = await withTeam([{ departments: ['cleaning', 'office'] }, { departments: [] }]);
    const [both, none] = rows();
    expect(both).toHaveTextContent(t('team.handles', { departments: `${t('ui.department.office')}, ${t('ui.department.cleaning')}` }));
    expect(none).not.toHaveTextContent(t('team.handles', { departments: '' }).trim());
    expect(none).toHaveTextContent(t('ui.workers.noDepartment'));
    change((state) => { state.workers[0]!.departments = ['maintenance']; });
    expect(both).toHaveTextContent(t('team.handles', { departments: t('ui.department.maintenance') }));
  });

  it('has filters from five people on', async () => {
    const { window: team, change } = await withTeam([{}, {}, {}, {}]);
    expect(within(team).queryByRole('tab')).toBeNull();
    change((state) => { state.workers.push(makeWorker({ id: 'w4', nameIndex: 4 })); });
    expect(within(team).getAllByRole('tab')).toHaveLength(4);
    expect(within(team).getByRole('group', { name: t('ui.workers.showOnly') })).toBeVisible();
  });

  it('is filtered by department and by who is free, absent or off duty, once it is long', async () => {
    const cleaner = { departments: ['cleaning' as const] };
    const { window: team, rows, user, change } = await withTeam([
      { ...cleaner, absentToday: true }, cleaner, { departments: ['office', 'maintenance'] }, { departments: [] },
      { ...cleaner, job: job('stairs', 'work') }, { departments: [], absentToday: true }, { departments: [] },
    ], (state) => {
      state.tasks = [makeTask({ id: 'stairs', kind: 'cleaning', buildingId: state.buildings[0]!.id, assignee: 'w4' })];
    });
    const names = () => rows().map((row) => within(row).getByRole('button').textContent);
    const people = (...indexes: number[]) => indexes.map((i) => peopleNames[i]);
    const tab = (key: CopyKey, count: number) => within(team).getByRole('tab', { name: t(key) + count });
    const only = (duty: 'free' | 'absent' | 'off', count: number) => within(team).getByRole('button', { name: t(`ui.workers.only.${duty}`) + count });
    change((state) => { state.workers.push(makeWorker({ id: 'w7', nameIndex: 7, departments: ['office'] })); });
    expect(names()).toEqual(people(0, 1, 2, 3, 4, 5, 6, 7));

    // Each count says how many rows the click would leave.
    await user.click(only('absent', 2));
    expect(names()).toEqual(people(0, 5));
    expect(only('absent', 2)).toHaveAttribute('aria-pressed', 'true');
    await user.click(tab('ui.department.cleaning', 1));
    expect(names()).toEqual(people(0));
    await user.click(only('free', 1));
    expect(names()).toEqual(people(1));
    expect(only('absent', 1)).toHaveAttribute('aria-pressed', 'false');
    await user.click(only('free', 1));
    expect(names()).toEqual(people(0, 1, 4));
    await user.click(only('off', 0));
    expect(rows()).toEqual([]);
    expect(team).toHaveTextContent(`${t('ui.workers.nobody')} ${t('ui.workers.nobodyElsewhere')}`);
    await user.click(tab('ui.workers.everyone', 0));
    expect(team).toHaveTextContent(t('ui.workers.nobody'));
    expect(team).not.toHaveTextContent(t('ui.workers.nobodyElsewhere'));
    await user.click(tab('ui.department.cleaning', 0));

    change((state) => {
      state.tick = SATURDAY;
      for (const worker of state.workers) worker.absentToday = false;
      state.workers[1]!.weekend.sat = true;
    });
    // Person 4 still has a task in hand.
    expect(names()).toEqual(people(0));
    await user.click(tab('ui.workers.everyone', 6));
    expect(names()).toEqual(people(0, 2, 3, 5, 6, 7));
  });

  it('shows the first few at once and all 100 some frames later', async () => {
    let frame: FrameRequestCallback | undefined;
    const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { frame = callback; return 1; });
    try {
      const { window: team } = await withTeam(Array.from({ length: 100 }, () => ({})));
      const count = () => team.querySelectorAll('.clay-row').length;
      // At least what fits in the window.
      expect(count()).toBeGreaterThanOrEqual(8);
      expect(count()).toBeLessThan(20);
      for (let i = 0; i < 50 && frame; i += 1) {
        const run = frame;
        frame = undefined;
        act(() => run(0));
      }
      expect(count()).toBe(100);
    } finally {
      request.mockRestore();
    }
  });
});

describe('one person', () => {
  it('opens and closes in the same window, with the focus and the filter kept', async () => {
    const { window: team, rows, user } = await withTeam(Array.from({ length: 8 }, (_, i) => ({ departments: i % 2 ? ['office' as const] : [] })));
    await user.click(within(team).getByRole('tab', { name: `${t('ui.department.office')}4` }));
    within(rows()[2]!).getByRole('button').focus();
    await user.keyboard('{Enter}');
    expect(within(team).getByRole('heading', { name: peopleNames[5]! })).toBeVisible();
    expect(rows()).toEqual([]);
    const back = within(team).getByRole('button', { name: t('ui.workers.back') });
    expect(back).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(within(team).queryByRole('heading', { name: peopleNames[5]! })).toBeNull();
    expect(rows()).toHaveLength(4);
    expect(within(rows()[2]!).getByRole('button')).toHaveFocus();
  });

  /** How far the window of the team is scrolled; jsdom lays nothing out, so this is set by hand. */
  function scrolled(window: HTMLElement) {
    const body = window.querySelector('.window-body')!;
    Object.defineProperty(body, 'scrollTop', { writable: true, value: 300 });
    return body;
  }

  it('starts at the top, however far down the team was', async () => {
    const { window: team, rows, user } = await withTeam([{}, {}]);
    const body = scrolled(team);
    await user.click(within(rows()[1]!).getByRole('button'));
    expect(body.scrollTop).toBe(0);
  });

  it('starts afresh when the job market leads straight from one person to another', async () => {
    const { window: team, rows, user, open, tick } = await withTeam([{ nameIndex: 30 }]);
    await user.click(within(rows()[0]!).getByRole('button'));
    const market = await open('ui.jobs.title');
    const card = within(within(market).getAllByRole('listitem')[0]!);
    await user.click(card.getByRole('button'));
    tick();
    const body = scrolled(team);
    later(501);
    await user.click(card.getByRole('button'));
    expect(within(team).getByRole('heading', { level: 3 })).not.toHaveTextContent(peopleNames[30]!);
    expect(body.scrollTop).toBe(0);
    expect(within(team).getByRole('button', { name: t('ui.workers.back') })).toHaveFocus();
  });

  it('is forgotten when the window closes', async () => {
    const { user, open, button } = await withPerson({});
    await user.click(button(t('ui.closeWindow', { window: t('ui.workers.title') })));
    expect(within(await open('ui.workers.title')).getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the face large, the wage, what they do, and where they are on the map', async () => {
    const { window: team, user, focusOn, button } = await withPerson({ pos: { x: 4, y: 9 }, absentToday: true });
    expect(team.querySelector('.person .portrait')).toHaveAttribute('width', '132');
    // 60 + 4 x 30 euros.
    expect(team).toHaveTextContent(text('ui.workers.wage', { amount: '180,00 €' }));
    expect(team).toHaveTextContent(t('ui.workers.absent'));
    await user.click(button(t('ui.workers.show')));
    expect(focusOn).toHaveBeenCalledWith({ x: 4, y: 9 });
  });

  it.each([
    [{ office: 0, cleaning: 1, maintenance: 2 }, {}, ['20', '15', '10'], '10%'],
    [{ office: 3, cleaning: 2, maintenance: 0 }, {}, ['8', '10', '20'], '40%'],
    [{ office: 0, cleaning: 0, maintenance: 1 }, {}, ['20', '20', '15'], '25%'],
    // Level 2 divides the time by 1.25: 6.4 and 16 seconds.
    [{ office: 0, cleaning: 0, maintenance: 3 }, { speedLevel: 2 }, ['16', '16', '6,4'], '5%'],
  ])('says what %o stars mean, whatever the day', async (stars, more, seconds, chance) => {
    const { section, change } = await withPerson({ stars, ...more });
    const check = () => {
      const rows = [...section('ui.workers.departments').querySelectorAll('.department')];
      expect(rows.map((row) => row.textContent)).toEqual((['office', 'cleaning', 'maintenance'] as const).map((department, i) =>
        t(`ui.department.${department}`) + t('ui.workers.pace', { yours: '10', theirs: seconds[i]! })
        + (i === 2 ? `. ${t('ui.workers.relapse', { chance })}` : '')));
    };
    check();
    change((state) => { state.tick = SATURDAY; });
    check();
  });

  it.each([
    ['relentless', '0%'], ['quick', '10%'], ['careful', '5%'],
  ] as const)('explains %s', async (trait, percent) => {
    const { window: team } = await withPerson({ trait });
    expect(team).toHaveTextContent(`${t(`ui.workers.trait.${trait}.f`)} ${t(`ui.workers.traitEffect.${trait}`, { percent })}`);
  });

  it.each([['quick', 'Despachado', 'Despachada'], ['careful', 'Cuidadoso', 'Cuidadosa']] as const)(
    'calls a man and a woman who are %s by the right word, in the list and in the details', async (trait, his, hers) => {
      // Rui, Marta, and Ana again after the 40 names are used up.
      const { window: team, rows, user } = await withTeam([1, 2, 40].map((nameIndex) => ({ trait, nameIndex })));
      const words = [his, hers, hers];
      expect(rows().map((row) => row.querySelector('.trait-line strong')!.textContent)).toEqual(words);
      for (const [i, word] of words.entries()) {
        await user.click(within(rows()[i]!).getByRole('button'));
        expect(team.querySelector('.person-head .note .clay-badge')).toHaveTextContent(new RegExp(`^${word}$`));
        await user.click(within(team).getByRole('button', { name: t('ui.workers.back') }));
      }
    },
  );

  it('is shown on the map where they have got to, not where they set out', async () => {
    const path = [4, 5, 6, 7, 8].map((x) => ({ x, y: 9 }));
    const { user, focusOn, button } = await withPerson({
      pos: path[0]!, movement: { route: { path, teleportAfter: null, distance: 4 }, elapsedTicks: 30, totalTicks: 40 },
    });
    await user.click(button(t('ui.workers.show')));
    expect(focusOn).toHaveBeenCalledWith({ x: 7, y: 9 });
  });

  it('can only be looked at while the clock is stopped, and says so', async () => {
    const { window: team, user, store, change } = await withPerson({ stars: { office: 1, cleaning: 0, maintenance: 2 } });
    expect(team).not.toHaveTextContent(t('ui.cannotActNow'));
    change((state) => { state.paused = true; });
    expect(team).toHaveTextContent(t('ui.cannotActNow'));
    const looking = [t('ui.workers.back'), t('ui.workers.show')];
    const controls = [...within(team).getAllByRole('switch'), ...[...team.querySelectorAll<HTMLElement>('.person .clay-button')]
      .filter((one) => !looking.includes(one.textContent))];
    // 3 departments, 2 days, 2 upgrades, 2 specialties, 1 dismissal.
    expect(controls).toHaveLength(10);
    for (const control of controls) await user.click(control);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(store.sent).toEqual([]);
  });
});

describe('departments', () => {
  it('sends the whole new list, also for two switches before the game answers', async () => {
    const { user, store, toggle, tick } = await withPerson({ departments: ['maintenance'] });
    await user.click(toggle(t('ui.department.office')));
    await user.click(toggle(t('ui.department.maintenance')));
    expect(store.sent).toEqual([
      { type: 'setDepartments', workerId: 'w0', departments: ['office', 'maintenance'] },
      { type: 'setDepartments', workerId: 'w0', departments: ['office'] },
    ]);
    tick();
    expect(toggle(t('ui.department.office'))).toBeChecked();
    expect(toggle(t('ui.department.maintenance'))).not.toBeChecked();
    await user.click(toggle(t('ui.department.cleaning')));
    expect(store.sent[2]).toEqual({ type: 'setDepartments', workerId: 'w0', departments: ['office', 'cleaning'] });
  });

  it('warns when none is on', async () => {
    const { user, section, toggle, tick } = await withPerson({ departments: ['office'] });
    expect(section('ui.workers.departments')).not.toHaveTextContent(t('ui.workers.noDepartmentDetail'));
    await user.click(toggle(t('ui.department.office')));
    tick();
    expect(section('ui.workers.departments')).toHaveTextContent(t('ui.workers.noDepartmentDetail'));
  });
});

describe('the weekend', () => {
  it.each([[3, '25%'], [2, '25%'], [1, '40%'], [0, '40%']])('warns that %i stars in maintenance are worth half', async (maintenance, chance) => {
    const { section, change } = await withPerson({ stars: { office: 1, cleaning: 0, maintenance } });
    const warning = t('ui.workers.weekendHalf', { speed: '50%', chance });
    expect(section('ui.workers.weekend')).toHaveTextContent(t('ui.workers.halfPower'));
    expect(section('ui.workers.weekend')).toHaveTextContent(warning);
    change((state) => { state.workers[0]!.specialty = 'water'; });
    expect(section('ui.workers.weekend')).toHaveTextContent(`${warning} ${t('ui.workers.weekendSpecialist')}`);
  });

  it('costs one and a half days a day, at half the speed, until switched off', async () => {
    const { user, store, section, toggle, tick } = await withPerson({});
    const weekend = section('ui.workers.weekend');
    expect(weekend).toHaveTextContent(t('ui.workers.weekendNote'));
    expect(weekend).not.toHaveTextContent(t('ui.workers.weekendSpecialist'));
    // 1.5 x 180 / 5 euros.
    const saturday = toggle(text('ui.workers.sat', { amount: '54,00 €' }));
    const sunday = toggle(text('ui.workers.sun', { amount: '54,00 €' }));
    await user.click(sunday);
    tick();
    await user.click(saturday);
    tick();
    await user.click(sunday);
    tick();
    expect(store.sent).toEqual([
      { type: 'callInWeekend', workerId: 'w0', day: 'sun', on: true },
      { type: 'callInWeekend', workerId: 'w0', day: 'sat', on: true },
      { type: 'callInWeekend', workerId: 'w0', day: 'sun', on: false },
    ]);
    expect(saturday).toBeChecked();
    expect(sunday).not.toBeChecked();
    expect(store.getState().overtimeCents).toBe(0);
  });

  it('is an ordinary day for the relentless', async () => {
    const { section, toggle } = await withPerson({ trait: 'relentless', specialty: 'water', weekend: { sat: true, sun: true } });
    // Nothing is lost, so the specialty is not either.
    expect(section('ui.workers.weekend')).not.toHaveTextContent(t('ui.workers.weekendSpecialist'));
    // 180 / 5 euros.
    expect(toggle(text('ui.workers.sat', { amount: '36,00 €' }))).toBeChecked();
    expect(section('ui.workers.weekend')).toHaveTextContent(t('ui.workers.weekendFull'));
    expect(section('ui.workers.weekend')).not.toHaveTextContent(t('ui.workers.halfPower'));
    expect(section('ui.workers.weekend')).not.toHaveTextContent('50%');
  });

  it.each([['sat', 'sun', SATURDAY], ['sun', 'sat', SUNDAY]] as const)('charges %s at once when it is today, and keeps it on', async (today, other, now) => {
    const { user, store, section, toggle, tick } = await withPerson({}, (state) => { state.tick = now; state.overtimeCents = 0; });
    const weekend = section('ui.workers.weekend');
    const day = (which: 'sat' | 'sun') => toggle(text(`ui.workers.${which}`, { amount: '54,00 €' }));
    expect(weekend).toHaveTextContent(text('ui.workers.weekendToday', { amount: '54,00 €' }));
    await user.click(day(today));
    tick();
    expect(store.getState().overtimeCents).toBe(5_400);
    expect(weekend).toHaveTextContent(t('ui.workers.weekendLocked'));
    expect(weekend).not.toHaveTextContent(text('ui.workers.weekendToday', { amount: '54,00 €' }));
    expect(day(today)).toHaveAttribute('aria-disabled', 'true');
    await user.click(day(today));
    expect(store.sent).toHaveLength(1);
    await user.click(day(other));
    tick();
    await user.click(day(other));
    expect(store.sent.slice(1)).toEqual([true, false].map((on) => ({ type: 'callInWeekend', workerId: 'w0', day: other, on })));
    expect(store.getState().overtimeCents).toBe(5_400);
  });

  it('warns of nothing on a working day', async () => {
    const { section } = await withPerson({ weekend: { sat: true, sun: false } });
    expect(section('ui.workers.weekend').querySelector('.alert')).toBeNull();
  });
});

describe('upgrades', () => {
  it('say the level, what the next one gives and its price', async () => {
    const { section, button, user, store, tick } = await withPerson({ speedLevel: 2, accuracyLevel: 3 });
    const upgrades = section('ui.workers.upgrades');
    expect(upgrades).toHaveTextContent(t('ui.workers.level', { level: 2, max: 5 }));
    expect([...upgrades.querySelectorAll('.pips')].map((pips) => pips.querySelectorAll('.on').length)).toEqual([2, 3]);
    expect(upgrades).toHaveTextContent(t('ui.workers.speedNext', { now: '1,25', next: '1,50' }));
    expect(upgrades).toHaveTextContent(t('ui.workers.accuracyNext', { now: '90%', next: '95%' }));
    expect(button(upgradeButton('speed'))).toHaveTextContent(`${t('ui.workers.upgrade', { level: 3 })}270,00 €`);
    expect(button(upgradeButton('accuracy'))).toHaveTextContent(`${t('ui.workers.upgrade', { level: 4 })}102,00 €`);
    await user.click(button(upgradeButton('speed')));
    await user.click(button(upgradeButton('accuracy')));
    expect(store.sent).toEqual([
      { type: 'upgrade', workerId: 'w0', stat: 'speed' }, { type: 'upgrade', workerId: 'w0', stat: 'accuracy' },
    ]);
    tick();
    expect(store.getState().cashCents).toBe(1_000_000 - 27_000 - 10_200);
    expect(button(upgradeButton('speed'))).toHaveTextContent('486,00 €');
  });

  it('are bought once by a double click, however many ticks fall between the clicks', async () => {
    const { button, user, store, tick } = await withPerson({});
    const speed = button(upgradeButton('speed'));
    await user.click(speed);
    tick(4);
    expect(speed).toHaveTextContent('270,00 €');
    later(400);
    await user.click(speed);
    expect(store.sent).toHaveLength(1);
    // Someone who has read the new price is not held back, nor by the click that did not count.
    later(101);
    await user.click(speed);
    tick();
    expect(store.getState().workers[0]!.speedLevel).toBe(3);
    // The other one is another decision.
    await user.click(button(upgradeButton('accuracy')));
    expect(store.sent).toHaveLength(3);
  });

  it('count the trait of the quick', async () => {
    const { section } = await withPerson({ trait: 'quick', speedLevel: 2 });
    // 1.25 and 1.5, a tenth more.
    expect(section('ui.workers.upgrades')).toHaveTextContent(t('ui.workers.speedNext', { now: '1,38', next: '1,65' }));
  });

  it('say how much money is missing', async () => {
    const { button, user, store, change } = await withPerson({}, (state) => { state.cashCents = 14_999; });
    const speed = button(upgradeButton('speed'));
    expect(speed).toHaveTextContent(text('ui.workers.missing', { amount: '0,01 €' }));
    await user.click(speed);
    expect(store.sent).toEqual([]);
    change((state) => { state.cashCents = 15_000; });
    await user.click(speed);
    expect(store.sent).toEqual([{ type: 'upgrade', workerId: 'w0', stat: 'speed' }]);
  });

  it('say when there is nothing left, and keep the focus there', async () => {
    const { section, button, user, store, tick } = await withPerson({ speedLevel: 4, accuracyLevel: 5 });
    await user.click(button(upgradeButton('speed')));
    tick();
    const speed = button(upgradeButton('speed'));
    expect(speed).toHaveFocus();
    expect(section('ui.workers.upgrades')).toHaveTextContent(t('ui.workers.speedNow', { now: '2,00' }));
    expect(section('ui.workers.upgrades')).toHaveTextContent(t('ui.workers.accuracyNow', { now: '100%' }));
    for (const one of [speed, button(upgradeButton('accuracy'))]) {
      expect(one).toHaveTextContent(t('ui.workers.topLevel') + t('ui.workers.nothingMore'));
      await user.click(one);
    }
    expect(store.sent).toHaveLength(1);
  });

  it('count the trait of the careful, who are perfect one level early', async () => {
    const { section, button, user, store, change } = await withPerson({ trait: 'careful', accuracyLevel: 3 });
    expect(section('ui.workers.upgrades')).toHaveTextContent(t('ui.workers.accuracyNext', { now: '95%', next: '100%' }));
    change((state) => { state.workers[0]!.accuracyLevel = 4; });
    expect(button(upgradeButton('accuracy'))).toHaveTextContent(t('ui.workers.neverFails'));
    await user.click(button(upgradeButton('accuracy')));
    expect(store.sent).toEqual([]);
  });
});

describe('specialties', () => {
  const name = (specialty: 'electricity' | 'water') => new RegExp(`^${t(`ui.workers.specialty.${specialty}`)}, `);
  const skilled = { stars: { office: 0, cleaning: 0, maintenance: 2 } };

  it('need 2 stars in maintenance', async () => {
    const { section, button, user, change } = await withPerson({ stars: { office: 3, cleaning: 0, maintenance: 1 } });
    expect(section('ui.workers.specialty')).toHaveTextContent(t('ui.workers.specialtyNeedsNote', { stars: 2 }));
    expect(button(name('water'))).toHaveTextContent(t('ui.workers.specialtyNeeds', { stars: 2 }));
    await user.click(button(name('water')));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    change((state) => { state.workers[0]!.stars.maintenance = 2; });
    expect(section('ui.workers.specialty')).not.toHaveTextContent(t('ui.workers.specialtyNeedsNote', { stars: 2 }));
    expect(button(name('water'))).toHaveTextContent('600,00 €');
  });

  it('are asked about first, as something permanent, with what they give', async () => {
    const { button, user, store, tick } = await withPerson(skilled);
    await user.click(button(name('water')));
    let dialog = screen.getByRole('alertdialog', {
      name: t('ui.workers.specialtyAsk', { name: peopleNames[0]!, specialty: t('ui.workers.specialty.water').toLowerCase() }),
    });
    expect(dialog).toHaveTextContent(text('ui.workers.specialtyAskForever', { price: '600,00 €' }));
    const issues = (['leakingPipe', 'waterFailure', 'pumpFailure'] as const).map((issue) => t(`ui.issue.${issue}`).toLowerCase()).join(', ');
    expect(dialog).toHaveTextContent(t('ui.workers.specialtyAskGives', { time: '30%', chance: '2%', issues }));
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(store.sent).toEqual([]);

    await user.click(button(name('electricity')));
    dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: t('ui.workers.specialtyConfirm') }));
    expect(store.sent).toEqual([{ type: 'specialize', workerId: 'w0', specialty: 'electricity' }]);
    tick();
    expect(button(name('electricity'))).toHaveTextContent(t('ui.workers.specialtyMine'));
    expect(button(name('electricity'))).toHaveFocus();
    expect(button(name('water'))).toHaveTextContent(t('ui.workers.specialtyOther'));
    await user.click(button(name('water')));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('are not bought when the money goes while the question is open', async () => {
    const { button, user, store, change } = await withPerson(skilled, (state) => { state.cashCents = 60_000; });
    await user.click(button(name('water')));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).queryByRole('alert')).toBeNull();
    change((state) => { state.cashCents = 59_000; });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(text('ui.workers.missing', { amount: '10,00 €' }));
    await user.click(within(dialog).getByRole('button', { name: t('ui.workers.specialtyConfirm') }));
    expect(store.sent).toEqual([]);
    expect(dialog).toBeInTheDocument();
  });

  it('cost 600 euros', async () => {
    const { button, user } = await withPerson(skilled, (state) => { state.cashCents = 59_000; });
    expect(button(name('water'))).toHaveTextContent(text('ui.workers.missing', { amount: '10,00 €' }));
    await user.click(button(name('water')));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('dismissal', () => {
  it('asks first, says what is lost, and goes back to the team', async () => {
    const { window: team, button, user, store, tick, change } = await withPerson(
      { speedLevel: 3, accuracyLevel: 2, specialty: 'water', job: job('door', 'work') },
      (state) => {
        state.tasks = [makeIssue({ id: 'door', issue: 'stuckDoor', buildingId: state.buildings[0]!.id, assignee: 'w0' })];
        state.workers.push(makeWorker({ id: 'w1', nameIndex: 1 }));
      },
    );
    await user.click(button(t('ui.workers.dismiss')));
    const dialog = screen.getByRole('alertdialog', { name: t('ui.workers.dismissAsk', { name: peopleNames[0]! }) });
    const level = (stat: 'speed' | 'accuracy', n: number) => `${t(`ui.workers.${stat}`)}, ${t('ui.workers.level', { level: n, max: 5 })}`;
    expect(dialog).toHaveTextContent(t('ui.workers.dismissUpgrades', {
      upgrades: `${level('speed', 3)}; ${level('accuracy', 2)}; ${t('ui.workers.specialty')}, ${t('ui.workers.specialty.water')}`,
    }));
    expect(dialog).toHaveTextContent(t('ui.workers.dismissTask', { task: t('ui.issue.stuckDoor') }));
    await user.keyboard('{Enter}');
    expect(store.sent).toEqual([]);

    await user.click(button(t('ui.workers.dismiss')));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t('ui.workers.dismiss') }));
    expect(store.sent).toEqual([{ type: 'dismiss', workerId: 'w0' }]);
    tick();
    expect(within(team).getByRole('listitem')).toHaveTextContent(peopleNames[1]!);
    expect(team).toHaveFocus();
    // The same person's id coming back, in a new company, must not open the details.
    change((state) => { state.workers.push(makeWorker({ id: 'w0', nameIndex: 0 })); });
    expect(within(team).getAllByRole('listitem')).toHaveLength(2);
  });

  it('speaks of no upgrades and no task when there are none, and keeps the focus when nobody is left', async () => {
    const { window: team, button, user, tick } = await withPerson({});
    await user.click(button(t('ui.workers.dismiss')));
    expect(screen.getByRole('alertdialog').querySelectorAll('p')).toHaveLength(1);
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t('ui.workers.dismiss') }));
    tick();
    expect(team).toHaveTextContent(t('ui.workers.empty'));
    expect(team).toHaveFocus();
  });

  it('leaves the focus in another window alone', async () => {
    const { change, open } = await withPerson({}, (state) => { state.workers.push(makeWorker({ id: 'w1', nameIndex: 1 })); });
    const inbox = await open('ui.inbox.title');
    act(() => inbox.focus());
    change((state) => { state.workers = state.workers.slice(1); });
    expect(inbox).toHaveFocus();
  });
});
