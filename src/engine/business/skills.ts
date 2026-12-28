/** The player learns from the work they finish themselves. */
import { SKILLS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { Id, Task } from '../../contracts/types.ts';
import { skillLevel } from '../../rules/skills.ts';

/**
 * A finished task of the player gives points in its department, for the task's own seconds, however
 * long it took. The task is already gone, and its building may be too.
 */
export function learn({ state, emit }: Ctx, { department, baseSeconds }: Task, actorId: Id): void {
  const { player } = state;
  if (actorId !== player.id || !department) return;
  const before = skillLevel(player.skills[department]);
  player.skills[department] += baseSeconds * SKILLS.pointsPerSecond;
  const level = skillLevel(player.skills[department]);
  if (level > before) emit({ type: 'skillUp', department, level });
}
