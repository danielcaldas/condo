/** What the notices say and which come first. No React here. */
import { MEETING, REPUTATION } from '../../config/balance.ts';
import type { GameEvent, RejectReason } from '../../contracts/api.ts';
import type { Department, GameState, Id, Task } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { districtNames, peopleNames } from '../../copy/names.ts';
import { isSevere } from '../../rules/tasks.ts';
import type { IconName } from '../clay/index.ts';
import { buildingName, dueText, taskName } from '../format.ts';
import { DEPARTMENTS } from '../../engine/business/departments.ts';
import type { WindowId } from '../windows/types.ts';

/** Most important first. A called meeting is not here: it comes from the state, before all of these. */
const KINDS = ['cut', 'severe', 'promise', 'lost', 'quit', 'won', 'proposal', 'refused', 'expired', 'district', 'loss', 'hired'] as const;
export type NoticeKind = (typeof KINDS)[number];

type Many = Exclude<NoticeKind, 'quit' | 'district' | 'loss' | 'hired'>;

export type Place = { building: Id } | { window: WindowId } | { district: number } | { worker: Id };

export interface Item {
  kind: NoticeKind;
  text: string;
  /** Null when there is nothing left to see. */
  place: Place | null;
  /** The notice goes when these do. */
  taskId?: Id;
  proposalId?: Id;
  untilTick: number;
}

/** One card: all the news of one kind. */
export interface Card { kind: NoticeKind | 'meeting'; text: string; place: Place | null }

export const ICONS: Record<Card['kind'], IconName> = {
  meeting: 'workers', cut: 'finances', severe: 'tools', promise: 'inbox', lost: 'buildings', quit: 'jobs',
  won: 'buildings', proposal: 'proposals', refused: 'proposals', expired: 'proposals', district: 'pin', loss: 'finances', hired: 'workers',
};
export const URGENT: ReadonlySet<Card['kind']> = new Set(['meeting', 'cut', 'severe']);

/** Half a day of game time, so that a pause or a meeting does not use it up. */
export const SHOWN_TICKS = 150;
export const MOST_CARDS = 3;

const hasBuilding = (state: GameState, buildingId: Id): boolean =>
  state.buildings.some(({ id }) => id === buildingId);

const hasWorker = (state: GameState, workerId: Id): boolean => state.workers.some(({ id }) => id === workerId);

/** What someone does without being told, in words; empty when nothing. */
export const handledBy = (departments: readonly Department[]): string =>
  DEPARTMENTS.filter((one) => departments.includes(one)).map((one) => t(`ui.department.${one}`)).join(', ');

/** Names by id, for the buildings and the clients that are gone by the time their event arrives. */
export type Names = Map<Id, string>;
export function learnNames(names: Names, state: GameState): void {
  for (const building of state.buildings) names.set(building.id, buildingName(building));
  for (const { id, clientNameIndex } of state.proposals) names.set(id, nameAt(peopleNames, clientNameIndex));
}

function itemsFrom(event: GameEvent, events: readonly GameEvent[], state: GameState, names: Names): Omit<Item, 'untilTick'>[] {
  switch (event.type) {
    case 'taskCreated': {
      if (event.kind !== 'issue') return [];
      const task = state.tasks.find(({ id }) => id === event.taskId);
      // What waits for something else is not news: the bill or the power behind it is.
      if (!task?.buildingId || task.blockedBy || !isSevere(task)) return [];
      const text = t('ui.alert.severe', { issue: taskName(task), building: names.get(task.buildingId)! });
      return [{ kind: 'severe', text, place: { building: task.buildingId }, taskId: task.id }];
    }
    case 'utilityCut': {
      const { buildingId, utility } = event;
      if (!hasBuilding(state, buildingId)) return [];
      return [{ kind: 'cut', text: t(`ui.alert.cut.${utility}`, { building: names.get(buildingId)! }), place: { building: buildingId } }];
    }
    case 'promiseBroken': {
      const text = t('ui.alert.promise', { building: names.get(event.buildingId) ?? '', anger: MEETING.brokenPromiseAnger });
      return [{ kind: 'promise', text, place: { building: event.buildingId } }];
    }
    case 'buildingLost': {
      // A lost meeting has just said so, full screen. Otherwise nobody went.
      if (events.some((other) => other.type === 'meetingEnded' && other.buildingId === event.buildingId)) return [];
      const text = t('ui.alert.lost', { building: names.get(event.buildingId) ?? '', reputation: REPUTATION.lossPerLostBuilding });
      return [{ kind: 'lost', text, place: null }];
    }
    case 'workersQuit':
      return [{ kind: 'quit', text: t('ui.alert.quit', { count: event.count }), place: { window: 'workers' } }];
    // Once in each company: how they work on their own is news only the first time.
    case 'workerHired': {
      const [worker, another] = state.workers;
      if (!worker || another || worker.id !== event.workerId) return [];
      const text = t('team.firstHire', { name: nameAt(peopleNames, worker.nameIndex), departments: handledBy(worker.departments) });
      return [{ kind: 'hired', text, place: { worker: worker.id } }];
    }
    case 'proposalRequested': {
      const proposal = state.proposals.find(({ id }) => id === event.proposalId);
      if (!proposal) return [];
      const text = t('ui.alert.proposal', { client: nameAt(peopleNames, proposal.clientNameIndex) });
      return [{ kind: 'proposal', text, place: { window: 'proposals' }, proposalId: proposal.id }];
    }
    // The only way to gain a building is a proposal: this is the good answer.
    case 'buildingGained': {
      const building = state.buildings.find(({ id }) => id === event.buildingId);
      if (!building) return [];
      const text = t('ui.alert.won', { building: buildingName(building), amount: formatMoney(building.weeklyFeeCents) });
      return [{ kind: 'won', text, place: { building: building.id } }];
    }
    case 'proposalAnswered':
      if (event.won) return [];
      return [{ kind: 'refused', text: t('ui.alert.refused', { client: names.get(event.proposalId) ?? '' }), place: null }];
    case 'proposalExpired':
      return [{ kind: 'expired', text: t('ui.alert.expired', { client: names.get(event.proposalId) ?? '' }), place: null }];
    case 'districtOpened':
      return [{
        kind: 'district', text: t('ui.alert.district', { district: nameAt(districtNames, event.index) }), place: { district: event.index },
      }];
    case 'payday':
      // The cash in the top bar already shows a normal week.
      if (event.profitCents >= 0) return [];
      return [{ kind: 'loss', text: t('ui.alert.loss', { amount: formatMoney(event.profitCents) }), place: { window: 'finances' } }];
    default:
      return [];
  }
}

/** After a sale the ids start again, so what came before it names the wrong things. */
export function sinceSale(events: readonly GameEvent[]): readonly GameEvent[] {
  return events.slice(events.findLastIndex(({ type }) => type === 'companySold') + 1);
}

export function newsFrom(events: readonly GameEvent[], state: GameState, names: Names): Item[] {
  return events.flatMap((event) => itemsFrom(event, events, state, names))
    .map((item) => ({ ...item, untilTick: state.tick + SHOWN_TICKS }));
}

export function lastRejection(events: readonly GameEvent[]): RejectReason | null {
  // The meeting has its own way of dealing with a refused answer.
  const rejection = events.findLast((event) =>
    event.type === 'commandRejected' && event.command !== 'answerComplaint' && event.command !== 'meetingTimeout');
  return rejection?.type === 'commandRejected' ? rejection.reason : null;
}

export function isCurrent(item: Item, state: GameState): boolean {
  return state.tick < item.untilTick
    && (!item.taskId || state.tasks.some(({ id }) => id === item.taskId))
    && (!item.proposalId || state.proposals.some(({ id }) => id === item.proposalId))
    && (!item.place || !('building' in item.place) || hasBuilding(state, item.place.building))
    && (!item.place || !('worker' in item.place) || hasWorker(state, item.place.worker));
}

/** The items left once the player has gone to where the card of this kind leads. */
export function afterVisit(items: readonly Item[], kind: Card['kind']): Item[] {
  const visited = items.find((item) => item.kind === kind);
  return items.filter((item) => (kind !== 'meeting' && SINGLE.has(kind) ? item.kind !== kind : item !== visited));
}

/** Only the latest of these counts. */
const SINGLE: ReadonlySet<NoticeKind> = new Set(['quit', 'district', 'loss', 'hired']);

/** One card per kind, whatever the number: the first item is where it leads. */
export function cardsOf(items: readonly Item[]): Card[] {
  return KINDS.flatMap((kind): Card[] => {
    const same = items.filter((item) => item.kind === kind);
    const first = SINGLE.has(kind) ? same.at(-1) : same[0];
    if (!first) return [];
    const { text, place } = first;
    const many = same.length > 1 && !SINGLE.has(kind);
    return [{ kind, text: many ? t(`ui.alert.${kind as Many}.many`, { count: same.length, first: text, reputation: REPUTATION.lossPerLostBuilding }) : text, place }];
  });
}

/** Stays as long as a meeting is called: the most urgent that nobody is on the way to leads. */
export function meetingCard(state: GameState): Card | null {
  const urgency = (task: Task) => (task.assignee ? Infinity : task.dueTick);
  const called = state.tasks.filter(({ kind }) => kind === 'meeting');
  const first = called.reduce<Task | null>((best, task) => (best && urgency(best) <= urgency(task) ? best : task), null);
  const place = state.buildings.find(({ id }) => id === first?.buildingId);
  if (!first || !place) return null;
  const building = buildingName(place);
  const due = dueText(first, state.tick);
  let text = t('ui.alert.meeting', { building, due });
  if (called.length > 1) text = t('ui.alert.meeting.many', { count: called.length, building, due });
  else if (first.assignee) text = t('ui.alert.meeting.going', { building });
  return { kind: 'meeting', text, place: { building: place.id } };
}

/** The rest waits for room, or is forgotten: it can all be found in the windows. The card the player is on stays among them. */
export function visibleCards(state: GameState, items: readonly Item[], room: number, held?: string): Card[] {
  const meeting = meetingCard(state);
  const cards = [...(meeting ? [meeting] : []), ...cardsOf(items)];
  const kept = cards.slice(room).filter(({ kind }) => kind === held);
  return [...cards.slice(0, room - kept.length), ...kept];
}

/** Places from the left, in the order of the cards. The card the player is on keeps its own, and the others go around it. */
export function slotsFor(kinds: readonly string[], held: { kind: string; slot: number } | null): number[] {
  const pinned = held && kinds.includes(held.kind) ? held : null;
  const free = Array.from({ length: MOST_CARDS }, (_, i) => i + 1).filter((slot) => slot !== pinned?.slot);
  return kinds.map((kind) => (kind === pinned?.kind ? pinned.slot : free.shift()!));
}
