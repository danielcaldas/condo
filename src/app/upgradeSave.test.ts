import { describe, expect, it } from 'vitest';
import { upgradeSave } from './upgradeSave.ts';

const level3 = { office: 80, cleaning: 80, maintenance: 80 };

describe('upgradeSave', () => {
  it('brings version 1 to version 2, with the player at level 3 in everything', () => {
    const old = { version: 1, tick: 5, player: { id: 'player', job: null } };
    expect(upgradeSave(old)).toEqual({ version: 2, tick: 5, player: { id: 'player', job: null, skills: level3 } });
  });

  it('leaves what it was given untouched', () => {
    const old = { version: 1, player: { id: 'player' } };
    upgradeSave(old);
    expect(old).toEqual({ version: 1, player: { id: 'player' } });
  });

  it.each([
    ['today', { version: 2, player: {} }], ['tomorrow', { version: 3, player: {} }], ['long ago', { version: 0 }],
    ['without a version', { tick: 3 }], ['null', null], ['text', 'save'], ['a number', 7],
  ])('returns what it cannot bring up as it is: %s', (_, saved) => {
    expect(upgradeSave(saved)).toBe(saved);
  });

  it('makes up no player where there is none', () => {
    expect(upgradeSave({ version: 1 })).toEqual({ version: 2, player: undefined });
  });
});
