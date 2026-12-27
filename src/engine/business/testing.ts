/** Small stand-ins and set-up steps shared by the business tests. */
import { expect } from 'vitest';
import type { Command, EngineModule, GameEvent } from '../../contracts/api.ts';
import type {
  Candidate, GameState, Id, Lot, Proposal, ProposalLines, Worker,
} from '../../contracts/types.ts';
import { skillsAt } from '../../rules/skills.ts';
import { makeWorker } from '../../testing/make.ts';
import { generateDistrict } from '../../town/generator.ts';
import { createEngine } from '../engine.ts';
import { addTask, isLotFree, lotById } from '../helpers.ts';
import { businessModule } from './index.ts';

/**
 * Stands in for core: `startTask` finishes a task at once, and the tick finishes whatever
 * `finishNow` picks, which is how core completes a task in the middle of a tick.
 */
export function fakeCore(finishNow: (state: GameState) => Id[] = () => []): EngineModule {
  return {
    id: 'core',
    command(ctx, command) {
      if (command.type !== 'startTask') return undefined;
      const task = ctx.state.tasks.find(({ id }) => id === command.taskId);
      if (!task) return { ok: false, reason: 'notFound' };
      ctx.completeTask(task, 'player');
      return { ok: true };
    },
    tick(ctx) {
      const ids = finishNow(ctx.state);
      for (const task of ctx.state.tasks.filter(({ id }) => ids.includes(id))) {
        ctx.completeTask(task, 'player');
      }
    },
  };
}

export function lotsOf(state: GameState, kind: Lot['kind'], district = 0): Lot[] {
  return state.town.districts[district]!.lots.filter((lot) => lot.kind === kind);
}

export function openDistrict(state: GameState, index: number): void {
  state.town.districts.push(generateDistrict(state.seed, index));
}

/** A company that has not chosen its first shop yet. */
export function newCompany(seed = 1, core: EngineModule = fakeCore()) {
  const engine = createEngine([core, businessModule]);
  const state = engine.create(seed);
  state.player.skills = skillsAt(3);
  const send = (...commands: Command[]) => engine.advance(state, commands);
  return { engine, state, send };
}

/** A running company with its first shop. */
export function company(seed = 1, core: EngineModule = fakeCore()) {
  const made = newCompany(seed, core);
  made.send({ type: 'chooseFirstShop', lotId: lotsOf(made.state, 'shop')[0]!.id });
  return made;
}

/** The command is turned down for this reason, and the tick goes as if it had not been sent. */
export function expectRejected(
  { engine, state }: ReturnType<typeof newCompany>, command: Command, reason: string,
): void {
  const after = engine.step(state, [command]);
  expect(after.events).toContainEqual({ type: 'commandRejected', command: command.type, reason });
  expect(after.state).toEqual(engine.step(state, []).state);
}

/** Adds buildings on free lots of district 0 until the company manages `count`, sparing `keep`. */
export function manage(state: GameState, count: number, keep: Id[] = []): void {
  const used = new Set([...keep, ...state.buildings.map((building) => building.lotId)]);
  for (const lot of lotsOf(state, 'building')) {
    if (state.buildings.length >= count) return;
    if (used.has(lot.id)) continue;
    state.buildings.push({
      id: `extra-${lot.id}`, nameIndex: state.buildings.length, lotId: lot.id, size: 'S', features: [],
      weeklyFeeCents: 11_500, anger: 0, angerLog: [],
    });
  }
}

/**
 * Call it before each tick of a long run that is not about time passing: the clock goes round inside
 * its day, so that nothing a new day brings (payday, a new district) changes the company.
 */
export function stayInDay(state: GameState): void {
  if ((state.tick + 1) % 300 === 0) state.tick -= 299;
}

/**
 * Runs the clock, inside its day, until a request arrives, and returns it with the events of that
 * tick.
 */
export function nextRequest({ state, send }: ReturnType<typeof newCompany>): {
  proposal: Proposal; events: GameEvent[];
} {
  for (let i = 0; i < 60_000; i += 1) {
    stayInDay(state);
    const events = send();
    const found = events.find((event) => event.type === 'proposalRequested');
    if (found) return { proposal: state.proposals.find(({ id }) => id === found.proposalId)!, events };
  }
  throw new Error('No request arrived');
}

export const lines = (management: number, cleaning = 0, maintenance = 0, others = 0): ProposalLines => (
  { management, cleaning, maintenance, others }
);

/** Adds an open proposal for a small building, with its office task, that outlasts any test. */
export function openProposal(state: GameState, id: string): Proposal {
  const proposal: Proposal = { ...sentProposal(state, 10_000, id), status: 'open', answerTick: null };
  proposal.expiresTick = 10_000_000;
  state.proposals.push(proposal);
  addTask({ state, emit: () => {} }, {
    kind: 'proposal', proposalId: id, baseSeconds: 10, dueTick: proposal.expiresTick,
  });
  return proposal;
}

/** A sent proposal for a small building, answered in the next tick. Its suggested total is 10,000. */
export function sentProposal(state: GameState, total: number, id = 'proposal-test'): Proposal {
  const lot = lotsOf(state, 'building').find((candidate) => isLotFree(state, candidate.id))!;
  return {
    id, clientNameIndex: 0, lotId: lot.id, size: 'S', features: [], status: 'sent',
    expiresTick: state.tick + 1200, suggested: lines(4000, 3000, 2000, 1000), lines: lines(total),
    answerTick: state.tick,
  };
}

/** Jumps to the last tick before `day` and runs it, so that the day starts. */
export function startDay({ state, send }: ReturnType<typeof newCompany>, day: number): GameEvent[] {
  state.tick = day * 300 - 1;
  return send();
}

/** A worker standing at the first shop, without going through the marketplace. */
export function addWorker(state: GameState, overrides: Partial<Worker> = {}): Worker {
  const pos = { ...lotById(state, state.shops[0]!.lotId).access };
  const worker = makeWorker({ id: `worker-test-${state.workers.length}`, pos, ...overrides });
  state.workers.push(worker);
  return worker;
}

export function candidate(
  office: number, cleaning: number, maintenance: number, overrides: Partial<Candidate> = {},
): Candidate {
  return { id: 'candidate-test', nameIndex: 0, stars: { office, cleaning, maintenance }, trait: null, ...overrides };
}
