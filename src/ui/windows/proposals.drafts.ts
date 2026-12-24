/**
 * Prices typed and not yet saved. They live as long as the game they belong to, not as long as the
 * window: closing it must lose nothing, and only the player sends a price.
 */
import type { ProposalLines } from '../../contracts/types.ts';
import type { GameStore } from '../../contracts/view.ts';
import { parseNumber } from '../clay/number.ts';

export const LINES = ['management', 'cleaning', 'maintenance', 'others'] as const;
export type Line = typeof LINES[number];

export interface Draft {
  clientNameIndex: number;
  /** The price the game had when this was last typed. */
  saved: ProposalLines;
  /** Only the fields the player touched. */
  texts: Partial<Record<Line, string>>;
}

/** By `seed:proposalId`: a new company counts its proposals from the start again. */
const kept = new WeakMap<GameStore, Map<string, Draft>>();

export function draftsOf(store: GameStore): Map<string, Draft> {
  let drafts = kept.get(store);
  if (!drafts) kept.set(store, drafts = new Map());
  return drafts;
}

/** Whole cents, or null when a typed line is not an amount of zero or more, or the total is zero. */
export function typedLines(saved: ProposalLines, texts: Draft['texts']): ProposalLines | null {
  const lines = { ...saved };
  for (const line of LINES) {
    const text = texts[line];
    if (text === undefined) continue;
    const euros = parseNumber(text, 2);
    if (euros === null || euros < 0 || euros > 1_000_000) return null;
    lines[line] = Math.round(euros * 100);
  }
  return LINES.some((line) => lines[line] > 0) ? lines : null;
}

export const differs = (saved: ProposalLines, texts: Draft['texts']): boolean => {
  const typed = typedLines(saved, texts);
  return !typed || LINES.some((line) => typed[line] !== saved[line]);
};
