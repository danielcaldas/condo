import { describe, expect, it } from 'vitest';
import type { Building, IssueType, Task } from '../../../contracts/types.ts';
import { makeIssue, makeTask } from '../../../testing/make.ts';
import { makeSample } from '../../../testing/samples.ts';
import { lookOf, signOf, troubleIn } from './facts.ts';

const NOW = 30_000;
const LATE = { dueTick: NOW };
const SOON = { dueTick: NOW + 1 };
const home = (anger = 0, id = 'building-1'): Building =>
  ({ id, nameIndex: 0, lotId: 'lot', size: 'M', features: [], weeklyFeeCents: 0, anger, angerLog: [] });
const read = (tasks: Task[], buildings = [home()]) => troubleIn({ tasks, buildings, tick: NOW });
const at = (tasks: Task[], anger = 0) => read(tasks, [home(anger)]).get('building-1');
let ids = 0;
const issue = (type: IssueType, more: Partial<Task> = {}) => makeIssue({ id: `t${ids += 1}`, issue: type, ...SOON, ...more });
const chore = (kind: Task['kind'], more: Partial<Task> = {}) => makeTask({ id: `t${ids += 1}`, kind, ...SOON, ...more });

describe('what a building shows', () => {
  it('leaves out buildings where all is well', () => {
    expect(read([chore('bill'), chore('email'), chore('cleaning'), chore('majorRepair'), chore('inspection')]).size).toBe(0);
    expect(at([], 29)).toBeUndefined();
  });

  // Spec section 7: three minor, three moderate and five severe issues.
  it.each([
    ['brokenGlass', 'minor'], ['stuckDoor', 'minor'], ['deadLight', 'minor'],
    ['leakingPipe', 'moderate'], ['alarmFault', 'moderate'], ['stuckElevator', 'moderate'],
    ['powerFailure', 'severe'], ['waterFailure', 'severe'], ['pumpFailure', 'severe'], ['elevatorCrash', 'severe'], ['fire', 'severe'],
  ] as const)('shows %s as %s from the moment it breaks', (type, shape) => {
    expect(at([issue(type)])).toEqual({ issues: [type], dirty: false, anger: 0, sign: { shape, icon: type, late: false, count: 1 } });
  });

  it('is late exactly from the tick it is due', () => {
    expect(at([issue('fire', SOON)])!.sign!.late).toBe(false);
    expect(at([issue('fire', LATE)])!.sign!.late).toBe(true);
  });

  it.each(['bill', 'email', 'cleaning', 'majorRepair', 'inspection'] as const)('shows a late %s', (kind) => {
    expect(at([chore(kind, SOON)])).toBeUndefined();
    expect(at([chore(kind, LATE)])).toEqual({ issues: [], dirty: kind === 'cleaning', anger: 0, sign: { shape: 'late', icon: kind, late: true, count: 1 } });
  });

  it('shows the worst problem and how many there are, in any order', () => {
    const ladder = [
      issue('deadLight'), issue('deadLight', LATE), chore('email', LATE), issue('leakingPipe'), issue('leakingPipe', LATE),
      issue('fire'), issue('fire', LATE), chore('meeting'),
    ];
    const expected = [
      ['minor', false], ['minor', true], ['late', true], ['moderate', false], ['moderate', true], ['severe', false], ['severe', true], ['meeting', false],
    ];
    ladder.forEach((_, i) => {
      const tasks = ladder.slice(0, i + 1);
      const [shape, late] = expected[i]!;
      expect(at(tasks)!.sign).toMatchObject({ shape, late, count: i + 1 });
      expect(at(tasks.toReversed())!.sign).toMatchObject({ shape, late, count: i + 1 });
    });
  });

  it('puts what was due first in front between equals', () => {
    const [first, second] = [issue('fire', { dueTick: NOW + 50 }), issue('pumpFailure', { dueTick: NOW + 60 })];
    expect(at([first, second])!.sign!.icon).toBe('fire');
    expect(at([second, first])!.sign!.icon).toBe('fire');
  });

  it('shows an outage on the building, and on its sign only what ends it', () => {
    const bill = chore('bill', { id: 'bill', utility: 'power', ...LATE });
    const cut = issue('powerFailure', { blockedBy: 'bill', ...LATE });
    expect(at([bill, cut])).toMatchObject({ issues: ['powerFailure'], sign: { shape: 'severe', icon: 'cut', late: true, count: 1 } });
    const power = issue('powerFailure', { id: 'power' });
    const water = issue('waterFailure', { blockedBy: 'power' });
    expect(at([power, water])).toMatchObject({ issues: ['powerFailure', 'waterFailure'], sign: { icon: 'powerFailure', count: 1 } });
  });

  it('counts the anger from 30, below which nobody complains', () => {
    expect(at([issue('fire')], 29)!.anger).toBe(0);
    expect(at([], 30)).toEqual({ issues: [], dirty: false, anger: 30, sign: null });
    expect(at([], 100)!.anger).toBe(100);
  });

  it('keeps buildings apart, and ignores what belongs to none or to one that is gone', () => {
    const found = read(
      [issue('fire', { buildingId: 'b' }), issue('deadLight', { buildingId: 'a' }), issue('fire', { buildingId: 'gone' }), chore('proposal', { ...LATE, buildingId: null })],
      [home(0, 'a'), home(0, 'b'), home(0, 'c')],
    );
    expect([...found.keys()].sort()).toEqual(['a', 'b']);
    expect(found.get('a')!.issues).toEqual(['deadLight']);
    expect(found.get('b')!.issues).toEqual(['fire']);
  });

  it('does not depend on the order of the tasks', () => {
    const state = makeSample('huge');
    const found = troubleIn(state);
    const turned = troubleIn({ ...state, tasks: state.tasks.toReversed() });
    expect(found.size).toBeGreaterThan(100);
    for (const [id, trouble] of found) expect([id, lookOf(turned.get(id)!)]).toEqual([id, lookOf(trouble)]);
  });
});

describe('telling a change', () => {
  it('sees every difference in the look and in the sign, and no other', () => {
    const base = at([issue('fire')], 50)!;
    expect(lookOf(at([issue('fire')], 50)!)).toBe(lookOf(base));
    expect(signOf(at([issue('fire')], 50)!)).toBe(signOf(base));
    for (const other of [at([issue('pumpFailure')], 50)!, at([issue('fire'), chore('cleaning', LATE)], 50)!, at([issue('fire')], 51)!]) {
      expect(lookOf(other)).not.toBe(lookOf(base));
    }
    for (const other of [at([issue('pumpFailure')], 50)!, at([issue('fire'), chore('email', LATE)], 50)!, at([issue('fire', LATE)], 50)!, at([], 50)!]) {
      expect(signOf(other)).not.toBe(signOf(base));
    }
  });
});
