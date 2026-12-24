/**
 * Proposals: a request arrives, an office task prepares it, and the client answers a day after it is
 * sent. An open proposal not finished by its deadline is lost.
 */
import { PROPOSALS, TASKS, TIME } from '../../config/balance.ts';
import type { Command, CommandResult, Ctx } from '../../contracts/api.ts';
import type { GameState, Lot, Proposal, ProposalLines, Size, Task } from '../../contracts/types.ts';
import { peopleNames } from '../../copy/names.ts';
import { suggestedLines, totalOf, winChance } from '../../rules/money.ts';
import { randomInt } from '../../rules/random.ts';
import { days } from '../../rules/time.ts';
import {
  addBuilding, addTask, distanceToNearestShop, districtTypeOfLot, featuresFor, isLotFree, newId,
  removeTasks,
} from '../helpers.ts';
import { OK, rejected } from '../result.ts';

const LINE_KEYS = ['management', 'cleaning', 'maintenance', 'others'] as const;

function priceAt(suggested: ProposalLines, percent: number): ProposalLines {
  const line = (cents: number) => Math.round(cents * percent / 100);
  return {
    management: line(suggested.management),
    cleaning: line(suggested.cleaning),
    maintenance: line(suggested.maintenance),
    others: line(suggested.others),
  };
}

const sameLines = (a: ProposalLines, b: ProposalLines) => LINE_KEYS.every((key) => a[key] === b[key]);

function setAutoPrice(state: GameState, percent: number): CommandResult {
  const { min, max } = PROPOSALS.autoPricePercent;
  if (!Number.isInteger(percent) || percent < min || percent > max) return rejected('invalidValue');
  for (const proposal of state.proposals) {
    // Lines still at the old percentage count as not edited by hand.
    const atOldPercent = sameLines(proposal.lines, priceAt(proposal.suggested, state.autoPricePercent));
    if (proposal.status === 'open' && atOldPercent) proposal.lines = priceAt(proposal.suggested, percent);
  }
  state.autoPricePercent = percent;
  return OK;
}

function setProposalPrice(state: GameState, proposalId: string, lines: ProposalLines): CommandResult {
  const proposal = state.proposals.find(({ id }) => id === proposalId);
  if (!proposal) return rejected('notFound');
  if (proposal.status !== 'open') return rejected('notNow');
  const valid = LINE_KEYS.every((key) => Number.isSafeInteger(lines[key]) && lines[key] >= 0);
  const total = totalOf(lines);
  if (!valid || total <= 0 || !Number.isSafeInteger(total)) return rejected('invalidValue');
  // Adding 0 turns -0 into 0, which is what survives JSON.
  const { management, cleaning, maintenance, others } = lines;
  proposal.lines = {
    management: management + 0, cleaning: cleaning + 0, maintenance: maintenance + 0, others: others + 0,
  };
  return OK;
}

export function proposalCommand({ state }: Ctx, command: Command): CommandResult | undefined {
  switch (command.type) {
    case 'setAutoPrice': return setAutoPrice(state, command.percent);
    case 'setProposalPrice': return setProposalPrice(state, command.proposalId, command.lines);
    default: return undefined;
  }
}

function freeBuildingLots(state: GameState): Lot[] {
  return state.town.districts.flatMap(
    (district) => district.lots.filter((lot) => lot.kind === 'building' && isLotFree(state, lot.id)),
  );
}

/** A request and its office task, with one deadline. Nothing arrives without a free lot. */
function requestProposal(ctx: Ctx): void {
  const { state } = ctx;
  const sizes = (Object.keys(PROPOSALS.unlockAtBuildings) as Size[])
    .filter((size) => state.buildings.length >= PROPOSALS.unlockAtBuildings[size]);
  const size = sizes[randomInt(ctx.random, 0, sizes.length - 1)]!;
  const lots = freeBuildingLots(state);
  if (lots.length === 0) return;
  const lot = lots[randomInt(ctx.random, 0, lots.length - 1)]!;

  const district = districtTypeOfLot(state, lot.id);
  const features = featuresFor(size, district);
  const suggested = suggestedLines(size, features, district, distanceToNearestShop(state, lot.id));
  const proposal: Proposal = {
    id: newId(state, 'proposal'),
    clientNameIndex: randomInt(ctx.random, 0, peopleNames.length - 1),
    lotId: lot.id,
    size,
    features,
    status: 'open',
    expiresTick: state.tick + days(TASKS.proposal.dueDays),
    suggested,
    lines: priceAt(suggested, state.autoPricePercent),
    answerTick: null,
  };
  state.proposals.push(proposal);
  ctx.emit({ type: 'proposalRequested', proposalId: proposal.id });
  addTask(ctx, {
    kind: 'proposal',
    proposalId: proposal.id,
    baseSeconds: TASKS.proposal.seconds[size],
    dueTick: proposal.expiresTick,
  });
}

function maybeRequest(ctx: Ctx): void {
  const { state } = ctx;
  if (state.proposals.filter((proposal) => proposal.status === 'open').length >= PROPOSALS.maxOpen) return;
  const perDay = (PROPOSALS.rateReputationOffset + state.reputation / PROPOSALS.rateReputationDivisor)
    / PROPOSALS.baseIntervalDays;
  if (ctx.random() < perDay / TIME.ticksPerDay) requestProposal(ctx);
}

function removeProposal(state: GameState, proposal: Proposal): void {
  state.proposals = state.proposals.filter(({ id }) => id !== proposal.id);
}

/** Removing the task frees whoever was preparing it. */
function expire(ctx: Ctx, proposal: Proposal): void {
  const { state } = ctx;
  removeTasks(state, state.tasks.filter((task) => task.proposalId === proposal.id).map((task) => task.id));
  removeProposal(state, proposal);
  ctx.emit({ type: 'proposalExpired', proposalId: proposal.id });
}

function answer(ctx: Ctx, proposal: Proposal): void {
  const { state } = ctx;
  const total = totalOf(proposal.lines);
  const won = ctx.random() < winChance(total / totalOf(proposal.suggested), state.reputation);
  ctx.emit({ type: 'proposalAnswered', proposalId: proposal.id, won });
  // Before the building is added: the proposal keeps its lot taken.
  removeProposal(state, proposal);
  if (!won) return;
  const { lotId, size, features } = proposal;
  addBuilding(ctx, { lotId, size, features, weeklyFeeCents: total });
}

/** Deadlines and answers that fall due, then perhaps a new request. */
export function tickProposals(ctx: Ctx): void {
  const { tick } = ctx.state;
  for (const proposal of ctx.state.proposals) {
    if (proposal.status === 'open') {
      if (tick >= proposal.expiresTick) expire(ctx, proposal);
    } else if (tick >= proposal.answerTick!) {
      answer(ctx, proposal);
    }
  }
  maybeRequest(ctx);
}

/** Finishing the office task sends the proposal. */
export function sendProposal({ state }: Ctx, task: Task): void {
  if (task.kind !== 'proposal') return;
  const proposal = state.proposals.find(({ id }) => id === task.proposalId);
  if (!proposal) return;
  proposal.status = 'sent';
  proposal.answerTick = state.tick + days(PROPOSALS.answerDelayDays);
}
