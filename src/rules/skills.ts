/** What the player's points in a department are worth. */
import { SKILLS, type SkillLevel } from '../config/balance.ts';
import type { Department } from '../contracts/types.ts';

const HIGHEST_FIRST: readonly SkillLevel[] = [5, 4, 3, 2, 1];

export function skillLevel(points: number): SkillLevel {
  return HIGHEST_FIRST.find((level) => points >= SKILLS.levels[level].fromPoints) ?? 1;
}

/** Points inside this level and how many it takes; `needed` is null at the top. */
export function skillProgress(points: number): { level: SkillLevel; gained: number; needed: number | null } {
  const level = skillLevel(points);
  const from = SKILLS.levels[level].fromPoints;
  const needed = level === SKILLS.maxLevel ? null : SKILLS.levels[(level + 1) as SkillLevel].fromPoints - from;
  return { level, gained: points - from, needed };
}

/** The points at which this level starts, in every department. */
export function skillsAt(level: SkillLevel): Record<Department, number> {
  const points = SKILLS.levels[level].fromPoints;
  return { office: points, cleaning: points, maintenance: points };
}
