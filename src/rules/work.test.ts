import { afterEach, describe, expect, it } from 'vitest';
import { SKILLS } from '../config/balance.ts';
import type { IssueType, Player, Task, Worker } from '../contracts/types.ts';
import { accuracyOf, isOnDuty, relapseChance, workTicks } from './work.ts';

const MONDAY = 0;
const FRIDAY_LAST_TICK = 1499;
const SATURDAY = 1500;
const SUNDAY = 1800;
const NEXT_MONDAY = 2100;

function worker(changes: Partial<Worker> = {}): Worker {
  return {
    id: 'w1',
    pos: { x: 0, y: 0 },
    movement: null,
    job: null,
    nameIndex: 0,
    stars: { office: 2, cleaning: 2, maintenance: 2 },
    trait: null,
    speedLevel: 1,
    accuracyLevel: 1,
    specialty: null,
    departments: ['office', 'cleaning', 'maintenance'],
    absentToday: false,
    weekend: { sat: false, sun: false },
    ...changes,
  };
}

/** Level 3 in everything: 80 points. */
const player: Player = {
  id: 'player', pos: { x: 0, y: 0 }, movement: null, job: null, skills: { office: 80, cleaning: 80, maintenance: 80 },
};

function task(changes: Partial<Task> = {}): Task {
  return {
    id: 't1',
    kind: 'cleaning',
    department: 'cleaning',
    place: 'site',
    buildingId: 'b1',
    proposalId: null,
    issue: null,
    utility: null,
    baseSeconds: 10,
    createdTick: 0,
    dueTick: 100_000,
    blockedBy: null,
    assignee: null,
    ...changes,
  };
}

const bill = task({ kind: 'bill', department: 'office', place: 'shop', baseSeconds: 5, dueTick: 2400 });
const email = task({ kind: 'email', department: 'office', place: 'shop', baseSeconds: 4 });
const issueTask = (issue: IssueType, baseSeconds: number) =>
  task({ kind: 'issue', department: 'maintenance', issue, baseSeconds });
const maintenance = (stars: number, changes: Partial<Worker> = {}) =>
  worker({ stars: { office: 0, cleaning: 0, maintenance: stars }, ...changes });

describe('isOnDuty', () => {
  it('is on duty on a working day', () => {
    expect(isOnDuty(worker(), MONDAY)).toBe(true);
    expect(isOnDuty(worker(), FRIDAY_LAST_TICK)).toBe(true);
    expect(isOnDuty(worker(), NEXT_MONDAY)).toBe(true);
  });

  it('is off duty when absent today', () => {
    expect(isOnDuty(worker({ absentToday: true }), MONDAY)).toBe(false);
    const calledIn = worker({ absentToday: true, weekend: { sat: true, sun: true } });
    expect(isOnDuty(calledIn, SATURDAY)).toBe(false);
  });

  it('is off duty at the weekend unless called in for that day', () => {
    expect(isOnDuty(worker(), SATURDAY)).toBe(false);
    expect(isOnDuty(worker(), SUNDAY)).toBe(false);
    const saturdayOnly = worker({ weekend: { sat: true, sun: false } });
    expect(isOnDuty(saturdayOnly, SATURDAY)).toBe(true);
    expect(isOnDuty(saturdayOnly, SUNDAY)).toBe(false);
    const sundayOnly = worker({ weekend: { sat: false, sun: true } });
    expect(isOnDuty(sundayOnly, SATURDAY)).toBe(false);
    expect(isOnDuty(sundayOnly, SUNDAY)).toBe(true);
  });

  it('keeps a relentless worker at home on a day they are not called in', () => {
    expect(isOnDuty(worker({ trait: 'relentless' }), SATURDAY)).toBe(false);
  });
});

describe('workTicks', () => {
  it('takes the player the base time, weekends included', () => {
    expect(workTicks(task(), player, MONDAY)).toBe(100);
    expect(workTicks(task(), player, SATURDAY)).toBe(100);
    expect(workTicks(issueTask('stuckElevator', 25), player, SUNDAY)).toBe(250);
  });

  it('doubles a bill exactly at its due tick', () => {
    // Ticks 2399 and 2400 are on a Monday and a Tuesday, so no weekend penalty gets in the way.
    expect(workTicks(bill, player, 2399)).toBe(50);
    expect(workTicks(bill, player, 2400)).toBe(100);
    expect(workTicks(bill, worker(), 2399)).toBe(50);
    expect(workTicks(bill, worker(), 2400)).toBe(100);
  });

  it('does not slow other overdue tasks', () => {
    expect(workTicks({ ...email, dueTick: 300 }, player, 600)).toBe(40);
  });

  it.each([[0, 200], [1, 150], [2, 100], [3, 80]])('with %i stars takes %i ticks for 10s', (stars, ticks) => {
    const cleaner = worker({ stars: { office: 0, cleaning: stars, maintenance: 0 } });
    expect(workTicks(task(), cleaner, MONDAY)).toBe(ticks);
  });

  it('uses the stars of the department of the task', () => {
    const mixed = worker({ stars: { office: 0, cleaning: 3, maintenance: 1 } });
    expect(workTicks(email, mixed, MONDAY)).toBe(80);
    expect(workTicks(task(), mixed, MONDAY)).toBe(80);
    expect(workTicks(issueTask('leakingPipe', 18), mixed, MONDAY)).toBe(270);
  });

  it('ignores stars on a task with no department', () => {
    const inspection = task({ kind: 'inspection', department: null });
    expect(workTicks(inspection, maintenance(0), MONDAY)).toBe(100);
    expect(workTicks(inspection, player, MONDAY)).toBe(100);
  });

  it('takes no time for a task with no work', () => {
    const meeting = task({ kind: 'meeting', department: null, baseSeconds: 0 });
    expect(workTicks(meeting, player, MONDAY)).toBe(0);
    expect(workTicks(meeting, worker(), SATURDAY)).toBe(0);
  });

  it('takes at least 1 tick for any work', () => {
    expect(workTicks(task({ baseSeconds: 0.01 }), worker({ speedLevel: 5 }), MONDAY)).toBe(1);
  });

  it.each([[1, 100], [2, 80], [3, 67], [4, 57], [5, 50]])('at speed level %i takes %i ticks for 10s', (speedLevel, ticks) => {
    expect(workTicks(task(), worker({ speedLevel }), MONDAY)).toBe(ticks);
  });

  it.each([['quick', 91], ['careful', 100], ['relentless', 100]] as const)('for a %s worker takes %i ticks for 10s', (trait, ticks) => {
    expect(workTicks(task(), worker({ trait }), MONDAY)).toBe(ticks);
  });

  it('takes twice as long at the weekend', () => {
    expect(workTicks(task(), worker(), SATURDAY)).toBe(200);
    expect(workTicks(task(), worker(), SUNDAY)).toBe(200);
  });

  it('does not slow a weekend worker further through their stars', () => {
    const cleaner = worker({ stars: { office: 0, cleaning: 3, maintenance: 0 } });
    expect(workTicks(task(), cleaner, SATURDAY)).toBe(160);
  });

  it('does not slow a relentless worker at the weekend', () => {
    expect(workTicks(task(), worker({ trait: 'relentless' }), SATURDAY)).toBe(100);
  });

  it('multiplies the speed bonuses and the weekend penalty', () => {
    // 10s / (1.25 * 1.1 * 0.5) = 14.545s
    expect(workTicks(task(), worker({ speedLevel: 2, trait: 'quick' }), SATURDAY)).toBe(145);
  });

  it('makes a specialist faster on matching issues only', () => {
    const electrician = worker({ specialty: 'electricity' });
    expect(workTicks(issueTask('stuckElevator', 25), electrician, MONDAY)).toBe(175);
    expect(workTicks(issueTask('waterFailure', 35), electrician, MONDAY)).toBe(350);
    expect(workTicks(issueTask('fire', 60), electrician, MONDAY)).toBe(600);
    expect(workTicks(issueTask('fire', 60), worker(), MONDAY)).toBe(600);
    expect(workTicks(task(), electrician, MONDAY)).toBe(100);
  });

  it('multiplies the specialist time factor with the stars factor', () => {
    // 25s * 0.8 * 0.7 = 14s
    const electrician = maintenance(3, { specialty: 'electricity' });
    expect(workTicks(issueTask('stuckElevator', 25), electrician, MONDAY)).toBe(140);
  });

  it('keeps the specialist time factor at the weekend', () => {
    // 25s * 0.7 / 0.5 = 35s
    expect(workTicks(issueTask('stuckElevator', 25), worker({ specialty: 'electricity' }), SATURDAY)).toBe(350);
  });
});

describe('relapseChance', () => {
  it('counts the player as 2 stars, weekends included', () => {
    expect(relapseChance('leakingPipe', player, MONDAY)).toBe(0.1);
    expect(relapseChance('fire', player, SATURDAY)).toBe(0.1);
  });

  it.each([[0, 0.4], [1, 0.25], [2, 0.1], [3, 0.05]])('with %i maintenance stars is %f', (stars, chance) => {
    expect(relapseChance('brokenGlass', maintenance(stars), MONDAY)).toBe(chance);
  });

  it.each([[0, 0.4], [1, 0.4], [2, 0.25], [3, 0.25]])('halves %i stars, rounded down, at the weekend: %f', (stars, chance) => {
    expect(relapseChance('brokenGlass', maintenance(stars), SATURDAY)).toBe(chance);
    expect(relapseChance('brokenGlass', maintenance(stars), SUNDAY)).toBe(chance);
  });

  it('does not penalise a relentless worker at the weekend', () => {
    expect(relapseChance('brokenGlass', maintenance(3, { trait: 'relentless' }), SATURDAY)).toBe(0.05);
  });

  it('gives a specialist 2% on matching issues only', () => {
    const plumber = maintenance(2, { specialty: 'water' });
    expect(relapseChance('leakingPipe', plumber, MONDAY)).toBe(0.02);
    expect(relapseChance('powerFailure', plumber, MONDAY)).toBe(0.1);
    expect(relapseChance('brokenGlass', plumber, MONDAY)).toBe(0.1);
  });

  it('drops the specialist bonus on an impaired weekend', () => {
    expect(relapseChance('leakingPipe', maintenance(2, { specialty: 'water' }), SATURDAY)).toBe(0.25);
  });

  it('keeps the specialist bonus of a relentless worker at the weekend', () => {
    const plumber = maintenance(2, { specialty: 'water', trait: 'relentless' });
    expect(relapseChance('leakingPipe', plumber, SATURDAY)).toBe(0.02);
  });
});

describe('accuracyOf', () => {
  it('never fails the player', () => {
    expect(accuracyOf(player)).toBe(1);
  });

  it.each([[1, 0.8], [2, 0.85], [3, 0.9], [4, 0.95], [5, 1]])('at level %i is %f', (accuracyLevel, chance) => {
    expect(accuracyOf(worker({ accuracyLevel }))).toBe(chance);
  });

  it.each([[1, 0.85], [2, 0.9], [3, 0.95], [4, 1], [5, 1]])('adds 5 points to a careful worker at level %i: %f', (accuracyLevel, chance) => {
    expect(accuracyOf(worker({ accuracyLevel, trait: 'careful' }))).toBeCloseTo(chance, 10);
  });

  it('never passes 100%', () => {
    expect(accuracyOf(worker({ accuracyLevel: 5, trait: 'careful' }))).toBe(1);
  });

  it('is not changed by other traits', () => {
    expect(accuracyOf(worker({ trait: 'quick' }))).toBe(0.8);
    expect(accuracyOf(worker({ trait: 'relentless' }))).toBe(0.8);
  });
});

describe('the skills of the player', () => {
  const levels = { ...SKILLS.levels };
  afterEach(() => void Object.assign(SKILLS.levels, levels));
  /** The values the levels will have, so that it shows which one is read. */
  const differ = () => Object.assign(SKILLS.levels, {
    1: { fromPoints: 0, timeFactor: 1.25, returnChance: 0.15 },
    4: { fromPoints: 250, timeFactor: 0.9, returnChance: 0.07 },
  });
  const uneven: Player = { ...player, skills: { office: 0, cleaning: 250, maintenance: 80 } };

  it('set the time of a task by the level in its department', () => {
    differ();
    expect(workTicks(email, uneven, MONDAY)).toBe(50);
    expect(workTicks(task(), uneven, MONDAY)).toBe(90);
    expect(workTicks(issueTask('leakingPipe', 18), uneven, MONDAY)).toBe(180);
  });

  it('leave a task without a department as it is', () => {
    differ();
    const inspection = task({ kind: 'inspection', department: null });
    expect(workTicks(inspection, { ...player, skills: { office: 0, cleaning: 0, maintenance: 0 } }, MONDAY)).toBe(100);
  });

  it('set the chance that a repair comes back by the level in maintenance', () => {
    differ();
    expect(relapseChance('leakingPipe', { ...player, skills: { office: 0, cleaning: 0, maintenance: 250 } }, MONDAY)).toBe(0.07);
    expect(relapseChance('leakingPipe', { ...player, skills: { office: 250, cleaning: 250, maintenance: 0 } }, MONDAY)).toBe(0.15);
  });
});

// The table of the spec. A 20 s task, in ticks of a tenth of a second.
describe('the levels of the player', () => {
  it.each([
    [0, 250, 0.15], [11, 250, 0.15], [12, 220, 0.12], [80, 200, 0.1], [250, 180, 0.07], [700, 160, 0.05],
  ])('with %i points a 20 s task takes %i ticks, and a repair returns with a chance of %f', (points, ticks, chance) => {
    const who: Player = { ...player, skills: { office: points, cleaning: points, maintenance: points } };
    expect(workTicks(task({ baseSeconds: 20 }), who, MONDAY)).toBe(ticks);
    expect(relapseChance('leakingPipe', who, MONDAY)).toBe(chance);
  });
});
