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

/** Whole cents, or null when the text is not an amount from zero to a million euros. */
export function lineCents(text: string): number | null {
  // A comma with nothing after it yet is a price half typed: "120," is 120.
  const euros = parseNumber(text.trim().replace(/,$/, ''), 2);
  return euros === null || euros < 0 || euros > 1_000_000 ? null : Math.round(euros * 100);
}

/** The price with what was typed, or null when a typed line is not an amount or the total is zero. */
export function typedLines(saved: ProposalLines, texts: Draft['texts']): ProposalLines | null {
  const lines = { ...saved };
  for (const line of LINES) {
    const text = texts[line];
    if (text === undefined) continue;
    const cents = lineCents(text);
    if (cents === null) return null;
    lines[line] = cents;
  }
  return LINES.some((line) => lines[line] > 0) ? lines : null;
}

export const differs = (saved: ProposalLines, texts: Draft['texts']): boolean => {
  const typed = typedLines(saved, texts);
  return !typed || LINES.some((line) => typed[line] !== saved[line]);
};
