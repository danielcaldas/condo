/** What the player has learnt. It belongs to the player, not to a company, so it is kept apart from the game's save. */
import type { SaveStorage } from './saves.ts';

/** In the order they are taught, unless the game brings a later one first. */
export const LESSONS = ['shop', 'bill', 'cleaning', 'issue', 'proposal'] as const;
export type Lesson = (typeof LESSONS)[number];

export interface Learnt {
  done: readonly Lesson[];
  /** Finished, skipped or no longer needed: it never comes back. */
  over: boolean;
}

export const TUTORIAL_KEY = 'condo.tutorial';

export interface TutorialMemory {
  /** Null for someone who was never here. */
  load(): Learnt | null;
  /** Null forgets, as if the player had never been here. */
  save(learnt: Learnt | null): void;
}

/** What this value says was learnt, or null when it says nothing. Only what is known is taken. */
export function readLearnt(value: unknown): Learnt | null {
  const kept = value as Partial<Learnt> | null | undefined;
  const done = kept?.done;
  if (!Array.isArray(done)) return null;
  return { done: LESSONS.filter((lesson) => done.includes(lesson)), over: kept!.over === true };
}

/** Without storage, or with something unreadable in it, the tutorial still works in this visit. */
export function createTutorialMemory(storage: SaveStorage | null): TutorialMemory {
  return {
    load() {
      try {
        return readLearnt(JSON.parse(storage?.getItem(TUTORIAL_KEY) ?? 'null'));
      } catch {
        return null;
      }
    },
    save(learnt) {
      try {
        if (learnt) storage?.setItem(TUTORIAL_KEY, JSON.stringify(learnt));
        else storage?.removeItem(TUTORIAL_KEY);
      } catch {
        // The game itself already says when nothing can be kept.
      }
    },
  };
}
