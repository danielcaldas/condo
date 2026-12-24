// What a building in trouble has to show, read from the game. Pure: nothing about drawing.
import { ISSUES, REPUTATION, SEVERITIES } from '../../../config/balance.ts';
import type { GameState, Id, IssueType, Severity, Task, TaskKind } from '../../../contracts/types.ts';
import { isOverdue } from '../../../rules/time.ts';

/** How bad it is, and the outline of the sign that says so. */
export type Shape = 'meeting' | Severity | 'late';
/** The picture on the sign. `cut` is an unpaid bill that left the building without power or water. */
export type SignIcon = IssueType | Exclude<TaskKind, 'issue' | 'proposal'> | 'cut';

export interface Sign {
  shape: Shape;
  icon: SignIcon;
  /** The worst problem is past its deadline. */
  late: boolean;
  /** Problems here, this one included. */
  count: number;
}

export interface Trouble {
  /** Everything broken, also what will mend itself when something else is done. */
  issues: IssueType[];
  /** Cleaning is overdue. */
  dirty: boolean;
  /** Not below the point where neighbours start to complain; otherwise 0. */
  anger: number;
  sign: Sign | null;
}

/**
 * Worst first. Late paperwork annoys more each day than a small thing broken, and less than a lift
 * that does not work.
 */
const RANK: readonly Shape[] = ['meeting', 'severe', 'moderate', 'late', 'minor'];
export const rankOf = (shape: Shape): number => RANK.length - RANK.indexOf(shape);

interface Problem { shape: Shape; icon: SignIcon; late: boolean; dueTick: number }

function problemOf(task: Task, tick: number, cuts: ReadonlySet<Id>): Problem | null {
  const { id, kind, issue, dueTick, blockedBy } = task;
  const late = isOverdue(task, tick);
  // It goes away with what it waits for, which has a sign of its own.
  if (blockedBy !== null) return null;
  if (kind === 'meeting') return { shape: 'meeting', icon: kind, late: false, dueTick };
  if (issue) return { shape: ISSUES[issue].severity, icon: issue, late, dueTick };
  if (cuts.has(id)) return { shape: 'severe', icon: 'cut', late, dueTick };
  if (!late || kind === 'proposal' || kind === 'issue') return null;
  return { shape: 'late', icon: kind, late, dueTick };
}

const isWorse = (a: Problem, b: Problem): boolean => {
  const difference = rankOf(a.shape) - rankOf(b.shape) || Number(a.late) - Number(b.late);
  return difference === 0 ? a.dueTick < b.dueTick : difference > 0;
};

/** The buildings with something to show. The rest are left out. */
export function troubleIn({ tasks, buildings, tick }: Pick<GameState, 'tasks' | 'buildings' | 'tick'>): Map<Id, Trouble> {
  /** Bills behind an outage. Any other outage waits for an issue. */
  const cuts = new Set<Id>();
  for (const { blockedBy } of tasks) if (blockedBy !== null) cuts.add(blockedBy);
  const found = new Map<Id, Trouble>();
  const known = new Map(buildings.map(({ id, anger }) => [id, anger]));
  const troubleAt = (id: Id): Trouble => {
    let trouble = found.get(id);
    if (!trouble) {
      const anger = known.get(id)!;
      trouble = { issues: [], dirty: false, anger: anger < REPUTATION.calmAngerBelow ? 0 : anger, sign: null };
      found.set(id, trouble);
    }
    return trouble;
  };
  const worst = new Map<Id, Problem>();
  for (const task of tasks) {
    const { buildingId, issue, kind } = task;
    if (buildingId === null || !known.has(buildingId)) continue;
    if (issue && !troubleAt(buildingId).issues.includes(issue)) troubleAt(buildingId).issues.push(issue);
    const problem = problemOf(task, tick, cuts);
    if (!problem) continue;
    const trouble = troubleAt(buildingId);
    if (kind === 'cleaning') trouble.dirty = true;
    const before = worst.get(buildingId);
    const count = (trouble.sign?.count ?? 0) + 1;
    const now = !before || isWorse(problem, before) ? problem : before;
    worst.set(buildingId, now);
    trouble.sign = { shape: now.shape, icon: now.icon, late: now.late, count };
  }
  for (const { id, anger } of buildings) if (anger >= REPUTATION.calmAngerBelow) troubleAt(id);
  for (const { issues } of found.values()) issues.sort((a, b) => SEVERITIES[ISSUES[b].severity].rank - SEVERITIES[ISSUES[a].severity].rank || (a < b ? -1 : 1));
  return found;
}

/** Two of these are the same exactly when a building looks the same. Ids are not part of it. */
export const lookOf = ({ issues, dirty, anger }: Trouble): string => `${issues.join()} ${dirty} ${anger}`;
export const signOf = ({ sign }: Trouble): string => (sign ? `${sign.shape} ${sign.icon} ${sign.late} ${sign.count}` : '');
