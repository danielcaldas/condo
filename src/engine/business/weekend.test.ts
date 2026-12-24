import { describe, expect, it } from 'vitest';
import type { Command } from '../../contracts/api.ts';
import type { Trait } from '../../contracts/types.ts';
import { addWorker, candidate, company, expectRejected, startDay } from './testing.ts';

const call = (workerId: string, day: 'sat' | 'sun', on: boolean): Command => (
  { type: 'callInWeekend', workerId, day, on }
);
const oneStar = { office: 0, cleaning: 1, maintenance: 0 };
const fiveStars = { office: 3, cleaning: 0, maintenance: 2 };

/** Day 4 is the first Friday, day 5 the first Saturday, day 6 the first Sunday. */
function friday(stars = oneStar, trait: Trait | null = null) {
  const made = company();
  startDay(made, 4);
  const { id } = addWorker(made.state, { stars, trait });
  return { ...made, id };
}

describe('weekend pay', () => {
  // 1.5 x a fifth of the wage (90 or 210 euros); the relentless are paid 1 x.
  it.each([
    { stars: oneStar, trait: null, pay: 2_700 },
    { stars: fiveStars, trait: null, pay: 6_300 },
    { stars: oneStar, trait: 'relentless' as const, pay: 1_800 },
    { stars: fiveStars, trait: 'relentless' as const, pay: 4_200 },
  ])('is $pay cents a day, added when the day starts', ({ stars, trait, pay }) => {
    const made = friday(stars, trait);
    const { state, send, id } = made;
    const cash = state.cashCents;
    send(call(id, 'sat', true), call(id, 'sun', true));
    expect(state.overtimeCents).toBe(0);
    startDay(made, 5);
    expect(state.overtimeCents).toBe(pay);
    startDay(made, 6);
    expect(state.overtimeCents).toBe(2 * pay);
    expect(state.cashCents).toBe(cash);
  });

  it('is owed for every worker switched on, on that day only', () => {
    const made = friday();
    const { state, send, id } = made;
    const second = addWorker(state, { stars: fiveStars });
    addWorker(state);
    send(call(id, 'sun', true), call(second.id, 'sat', true));
    startDay(made, 5);
    expect(state.overtimeCents).toBe(6_300);
    startDay(made, 6);
    expect(state.overtimeCents).toBe(9_000);
  });

  it('comes back every week until the switch is turned off', () => {
    const made = friday();
    const { state, send, id } = made;
    send(call(id, 'sat', true));
    // Three Saturdays (days 5, 12 and 19), ending on the Sunday after the last.
    for (let day = 5; day <= 20; day += 1) startDay(made, day);
    expect(state.overtimeCents).toBe(3 * 2_700);
    expect(state.workers[0]!.weekend).toEqual({ sat: true, sun: false });
    send(call(id, 'sat', false));
    startDay(made, 26);
    expect(state.overtimeCents).toBe(3 * 2_700);
  });
});

describe('callInWeekend during the day itself', () => {
  it.each([
    { when: 'Saturday morning', tick: 5 * 300, day: 'sat' as const },
    { when: 'late on Saturday', tick: 6 * 300 - 1, day: 'sat' as const },
    { when: 'Sunday', tick: 6 * 300 + 10, day: 'sun' as const },
  ])('charges at once, once, and cannot be undone: $when', ({ tick, day }) => {
    const made = friday();
    const { state, send, id } = made;
    state.tick = tick;
    send(call(id, day, true));
    expect(state.overtimeCents).toBe(2_700);
    expect(state.workers[0]!.weekend[day]).toBe(true);
    state.tick = tick;
    expectRejected(made, call(id, day, false), 'notNow');
    send(call(id, day, true));
    expect(state.overtimeCents).toBe(2_700);
    // The next day starts: the day already paid is not paid again.
    startDay(made, Math.floor(tick / 300) + 1);
    expect(state.overtimeCents).toBe(2_700);
  });

  it('charges a Saturday switched on the tick before once, when it starts', () => {
    const made = friday();
    const { state, send, id } = made;
    state.tick = 5 * 300 - 1;
    send(call(id, 'sat', true));
    expect(state.tick).toBe(5 * 300);
    expect(state.overtimeCents).toBe(2_700);
  });

  it('cannot switch off a day that was on before it began', () => {
    const made = friday();
    const { send, id } = made;
    send(call(id, 'sat', true));
    startDay(made, 5);
    expectRejected(made, call(id, 'sat', false), 'notNow');
  });

  it.each([
    { today: 5, other: 'sun' as const },
    { today: 6, other: 'sat' as const },
  ])('lets the other day be changed on day $today, free for now', ({ today, other }) => {
    const made = friday();
    const { state, send, id } = made;
    startDay(made, today);
    send(call(id, other, true));
    expect(state.workers[0]!.weekend[other]).toBe(true);
    expect(state.overtimeCents).toBe(0);
    send(call(id, other, false));
    expect(state.workers[0]!.weekend[other]).toBe(false);
  });

  it('succeeds without a change when the switch is already so', () => {
    const made = friday();
    const { engine, state, id } = made;
    startDay(made, 5);
    const same = engine.step(state, [call(id, 'sat', false)]);
    expect(same.events).toEqual([]);
    expect(same.state).toEqual(engine.step(state, []).state);
  });

  it('rejects an unknown worker and then an unknown day', () => {
    const made = friday();
    expectRejected(made, call('worker-none', 'mon' as 'sat', true), 'notFound');
    expectRejected(made, call(made.id, 'mon' as 'sat', true), 'invalidValue');
  });
});

describe('a relentless hire at the weekend', () => {
  // Both days start switched on, so a day under way is owed like one called in during it.
  it.each([
    { day: 4, owed: 0 },
    { day: 5, owed: 1_800 },
    { day: 6, owed: 1_800 },
  ])('owes $owed cents at once when hired on day $day', ({ day, owed }) => {
    const made = company();
    const { state, send } = made;
    startDay(made, day);
    state.candidates = [candidate(0, 1, 0, { trait: 'relentless' })];
    send({ type: 'hire', candidateId: 'candidate-test' });
    expect(state.overtimeCents).toBe(owed);
  });

  it('owes nothing at the weekend for anyone else', () => {
    const made = company();
    const { state, send } = made;
    startDay(made, 5);
    state.candidates = [candidate(0, 1, 0)];
    send({ type: 'hire', candidateId: 'candidate-test' });
    expect(state.overtimeCents).toBe(0);
  });
});
