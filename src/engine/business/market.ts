/** The marketplace: a new set of candidates every Monday. */
import { HIRING, TRAITS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { Candidate, Trait } from '../../contracts/types.ts';
import { peopleNames } from '../../copy/names.ts';
import { randomInt } from '../../rules/random.ts';
import { weekdayOf } from '../../rules/time.ts';
import { newId } from '../helpers.ts';
import { DEPARTMENTS } from './departments.ts';

const TRAIT_LIST = Object.keys(TRAITS) as Trait[];

function pick<T>(ctx: Ctx, list: readonly T[]): T {
  return list[randomInt(ctx.random, 0, list.length - 1)]!;
}

/** A total of stars first, then each star to a department that still has room. */
function rollStars(ctx: Ctx): Candidate['stars'] {
  const stars = { office: 0, cleaning: 0, maintenance: 0 };
  const total = randomInt(ctx.random, HIRING.totalStars.min, HIRING.totalStars.max);
  for (let given = 0; given < total; given += 1) {
    stars[pick(ctx, DEPARTMENTS.filter((department) => stars[department] < HIRING.starsPerDepartment.max))] += 1;
  }
  return stars;
}

/** No name twice among the candidates; workers' names only once the others have run out. */
function pickNameIndex(ctx: Ctx, candidates: readonly Candidate[]): number {
  const offered = new Set(candidates.map((candidate) => candidate.nameIndex));
  const employed = new Set(ctx.state.workers.map((worker) => worker.nameIndex));
  const notOffered = [...peopleNames.keys()].filter((index) => !offered.has(index));
  const unused = notOffered.filter((index) => !employed.has(index));
  return pick(ctx, unused.length > 0 ? unused : notOffered);
}

function makeCandidate(ctx: Ctx, others: readonly Candidate[]): Candidate {
  return {
    id: newId(ctx.state, 'candidate'),
    nameIndex: pickNameIndex(ctx, others),
    stars: rollStars(ctx),
    trait: ctx.random() < HIRING.traitChance ? pick(ctx, TRAIT_LIST) : null,
  };
}

/** Whoever is left goes when the new candidates come. */
export function refreshMarketplace(ctx: Ctx, day: number): void {
  if (weekdayOf(day) !== HIRING.refreshWeekday) return;
  const candidates: Candidate[] = [];
  while (candidates.length < HIRING.candidates) candidates.push(makeCandidate(ctx, candidates));
  ctx.state.candidates = candidates;
}
