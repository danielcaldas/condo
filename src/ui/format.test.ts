import { describe, expect, it } from 'vitest';
import { t } from '../copy/index.ts';
import { angerTone, dueText, taskName } from './format.ts';

describe('dueText', () => {
  // Day 2 runs from tick 600 to 899. A task is late from its due tick on.
  it.each([
    [650, 650, t('ui.due.late')],
    [649, 650, t('ui.due.today')],
    [600, 900, t('ui.due.today')],
    [899, 901, t('ui.due.tomorrow')],
    [600, 1200, t('ui.due.tomorrow')],
    [600, 1201, 'Faltam 2 dias'],
  ])('at tick %i says of a task due at %i: %s', (tick, dueTick, text) => {
    expect(dueText({ dueTick }, tick)).toBe(text);
  });
});

it('angerTone changes at 30 and at 70', () => {
  expect([29, 30, 69, 70].map(angerTone)).toEqual(['good', 'warning', 'warning', 'bad']);
});

it('taskName tells the power and water bills from the others', () => {
  const bill = { kind: 'bill', issue: null } as const;
  expect(taskName({ ...bill, utility: 'power' })).toBe(t('ui.task.bill.power'));
  expect(taskName({ ...bill, utility: 'water' })).toBe(t('ui.task.bill.water'));
  expect(taskName({ ...bill, utility: null })).toBe('Pagar conta');
});
