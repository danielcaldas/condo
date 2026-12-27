import { describe, expect, it } from 'vitest';
import { skillLevel, skillProgress, skillsAt } from './skills.ts';

describe('skillLevel', () => {
  it.each([
    [0, 1], [11, 1], [12, 2], [79, 2], [80, 3], [249, 3], [250, 4], [699, 4], [700, 5], [5_000, 5],
  ])('%i points are level %i', (points, level) => {
    expect(skillLevel(points)).toBe(level);
  });
});

describe('skillProgress', () => {
  it.each([
    [0, 1, 0, 12], [11, 1, 11, 12], [12, 2, 0, 68], [100, 3, 20, 170], [260, 4, 10, 450],
  ])('%i points are %i plus what is gained of what the level takes', (points, level, gained, needed) => {
    expect(skillProgress(points)).toEqual({ level, gained, needed });
  });

  it('needs nothing more at the top, and still counts', () => {
    expect(skillProgress(700)).toEqual({ level: 5, gained: 0, needed: null });
    expect(skillProgress(5_000)).toEqual({ level: 5, gained: 4_300, needed: null });
  });
});

describe('skillsAt', () => {
  it('gives the points a level starts at, in every department', () => {
    expect(skillsAt(1)).toEqual({ office: 0, cleaning: 0, maintenance: 0 });
    expect(skillsAt(3)).toEqual({ office: 80, cleaning: 80, maintenance: 80 });
  });

  it('gives a new object each time', () => {
    expect(skillsAt(3)).not.toBe(skillsAt(3));
  });
});
