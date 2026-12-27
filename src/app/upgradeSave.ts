/** Old saves, brought to the shape the game has today. */
import { skillsAt } from '../rules/skills.ts';

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

/** Brings an older save to today's shape, or returns it as it is. Runs before readState. */
export function upgradeSave(saved: unknown): unknown {
  if (!isObject(saved) || saved.version !== 1) return saved;
  // Version 2 gave the player skills. Level 3 is the pace they had, so nobody gets slower overnight.
  const { player } = saved;
  return { ...saved, version: 2, player: isObject(player) ? { ...player, skills: skillsAt(3) } : player };
}
