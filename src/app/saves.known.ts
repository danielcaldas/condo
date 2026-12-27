/**
 * The fields a game has, to copy them and nothing else from what somebody else wrote. A field that is added to a type
 * and not here fails to compile. Run it on a state that readState has accepted: the values are not checked here.
 */
import type { Actor, Candidate, Department, GameState, Lot, ProposalLines, Tile } from '../contracts/types.ts';

/** `true` is a value taken as it is, a list of one shape is a list of those. */
type Shape<T> = T extends readonly (infer U)[] ? [Shape<U>]
  : T extends object ? { [K in keyof Required<T>]: Shape<NonNullable<T[K]>> } : true;
type AnyShape = true | [AnyShape] | { [key: string]: AnyShape };

const tile: Shape<Tile> = { x: true, y: true };
const lot: Shape<Lot> = { id: true, kind: true, tile, access: tile };
const departments: Shape<Record<Department, number>> = { office: true, cleaning: true, maintenance: true };
const actor: Shape<Actor> = {
  id: true, pos: tile,
  movement: { route: { path: [tile], teleportAfter: true, distance: true }, elapsedTicks: true, totalTicks: true },
  job: { taskId: true, phase: true, elapsedTicks: true, totalTicks: true, attempt: true },
};
const candidate: Shape<Candidate> = { id: true, nameIndex: true, stars: departments, trait: true };
const lines: Shape<ProposalLines> = { management: true, cleaning: true, maintenance: true, others: true };

const state: Shape<GameState> = {
  version: true, seed: true, rng: true, tick: true, nextId: true, phase: true, paused: true,
  town: { seed: true, districts: [{ index: true, type: true, origin: tile, roads: [tile], lots: [lot] }] },
  shops: [{ id: true, lotId: true }],
  buildings: [{
    id: true, nameIndex: true, lotId: true, size: true, features: [true], weeklyFeeCents: true, anger: true,
    angerLog: [{ day: true, taskId: true, kind: true, issue: true, amount: true }],
  }],
  tasks: [{
    id: true, kind: true, department: true, place: true, buildingId: true, proposalId: true, issue: true, utility: true,
    baseSeconds: true, createdTick: true, dueTick: true, blockedBy: true, assignee: true,
  }],
  player: { ...actor, skills: departments },
  workers: [{
    ...actor, ...candidate, speedLevel: true, accuracyLevel: true, specialty: true, departments: [true],
    absentToday: true, weekend: { sat: true, sun: true },
  }],
  candidates: [candidate],
  proposals: [{
    id: true, clientNameIndex: true, lotId: true, size: true, features: [true], status: true, expiresTick: true,
    suggested: lines, lines, answerTick: true,
  }],
  cashCents: true, reputation: true, vehicleLevel: true, autoPricePercent: true, overtimeCents: true,
  weekCommissionCents: true, weeklyProfitCents: [true],
  relapses: [{ buildingId: true, issue: true, dueTick: true }],
  promises: [{ buildingId: true, taskId: true, dueTick: true }],
  meeting: {
    buildingId: true, complaints: [{ taskId: true, kind: true, issue: true, owner: true, resolved: true }],
    current: true, score: true,
  },
};

function copy(value: unknown, shape: AnyShape): unknown {
  if (shape === true || typeof value !== 'object' || value === null) return value;
  if (Array.isArray(shape)) return (value as unknown[]).map((one) => copy(one, shape[0]));
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => Object.hasOwn(shape, key))
    .map(([key, one]) => [key, copy(one, shape[key]!)]));
}

export const knownOnly = (read: GameState): GameState => copy(read, state as AnyShape) as GameState;
