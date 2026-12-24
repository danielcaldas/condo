import { describe, expect, it } from 'vitest';
import { makeIssue, makeTask, makeWorker } from './make.ts';

describe('makeWorker', () => {
  it('gives an idle, on-duty worker with no upgrades', () => {
    const worker = makeWorker();
    expect(worker).toMatchObject({
      job: null, movement: null, speedLevel: 1, accuracyLevel: 1, trait: null, specialty: null,
      absentToday: false, weekend: { sat: false, sun: false },
      departments: ['office', 'cleaning', 'maintenance'],
    });
  });

  it('applies overrides and never shares nested objects', () => {
    expect(makeWorker({ id: 'worker-9', speedLevel: 3 })).toMatchObject({ id: 'worker-9', speedLevel: 3 });
    expect(makeWorker().stars).not.toBe(makeWorker().stars);
  });
});

describe('makeTask and makeIssue', () => {
  it('takes place, department, time and deadline from the kind', () => {
    expect(makeTask({ kind: 'email', createdTick: 100 })).toMatchObject({
      place: 'shop', department: 'office', baseSeconds: 4, dueTick: 1000, assignee: null,
    });
    expect(makeTask({ kind: 'cleaning' })).toMatchObject({ place: 'site', department: 'cleaning', baseSeconds: 10 });
  });

  it('takes time and deadline from the issue type', () => {
    expect(makeIssue()).toMatchObject({ kind: 'issue', issue: 'brokenGlass', baseSeconds: 8, dueTick: 1500 });
    expect(makeIssue({ issue: 'fire', createdTick: 50 })).toMatchObject({ baseSeconds: 60, dueTick: 350 });
  });

  it('lets an override win over the default', () => {
    expect(makeIssue({ dueTick: 7, baseSeconds: 3 })).toMatchObject({ dueTick: 7, baseSeconds: 3 });
  });
});
