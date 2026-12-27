/**
 * Decides whether what a save holds can be played: every field is there with a value of its kind, and
 * whatever names something names something that exists. Anything else would stop the engine or a window
 * later, in the middle of a game.
 *
 * It does not check rules. A save must survive a change of balance, so nothing here may depend on an
 * amount, a time or a limit. The one exception is a number that is looked up in a table, such as a level. `src/testing/check.ts` is the strict one, for tests.
 */
import {
  DISTRICTS, ISSUES, MEETING, SIZE_FEATURES, STARS, TASKS, TRAITS, UPGRADES, VEHICLES,
} from '../config/balance.ts';
import type {
  AngerEntry, Building, Candidate, Complaint, Department, District, Feature, GameState, Job, Lot, Meeting,
  Movement, Player, PromiseRecord, Proposal, ProposalLines, Relapse, Route, Shop, Specialty, Task, Tile, TownMap, Worker,
} from '../contracts/types.ts';
import { roadDistance } from '../town/roads.ts';

/** Throws unless the value is a T. `path` says where it is, for the message. */
type Check<T> = (value: unknown, path: string) => asserts value is T;

function fail(path: string, value: unknown): never {
  throw new Error(`${path} is ${JSON.stringify(value)?.slice(0, 80)}`);
}

/** A field that is added to a type and not here fails to compile. */
function object<T extends object>(fields: { [K in keyof Required<T>]: Check<T[K]> }): Check<T> {
  const entries = Object.entries(fields) as [string, (value: unknown, path: string) => void][];
  return (value, path) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, value);
    for (const [name, check] of entries) check((value as Record<string, unknown>)[name], `${path}.${name}`);
  };
}

function list<T>(entry: Check<T>): Check<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) fail(path, value);
    value.forEach((one, i) => entry(one, `${path}[${i}]`));
  };
}

function orNull<T>(check: Check<T>): Check<T | null> {
  return (value, path) => {
    if (value !== null) check(value, path);
  };
}

/** One of the keys of a table, so that looking it up there works. */
function keyIn<K extends string>(table: Record<K, unknown>): Check<K> {
  return (value, path) => {
    if (typeof value !== 'string' || !Object.hasOwn(table, value)) fail(path, value);
  };
}

function whole(min: number, max = Number.MAX_SAFE_INTEGER): Check<number> {
  return (value, path) => {
    if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max) fail(path, value);
  };
}

const text: Check<string> = (value, path) => {
  if (typeof value !== 'string' || value === '') fail(path, value);
};
const flag: Check<boolean> = (value, path) => {
  if (typeof value !== 'boolean') fail(path, value);
};
/** JSON holds no infinities. */
const positive: Check<number> = (value, path) => {
  if (typeof value !== 'number' || !(value >= 0)) fail(path, value);
};
const count = whole(0);
const anyWhole = whole(Number.MIN_SAFE_INTEGER);
const two: Check<2> = (value, path) => {
  if (value !== 2) fail(path, value);
};
const oneOrTwo = whole(1, 2) as Check<1 | 2>;

const size = keyIn(SIZE_FEATURES);
const issue = keyIn(ISSUES);
const kind = keyIn(TASKS);
const department = keyIn<Department>({ office: 0, cleaning: 0, maintenance: 0 });
const features = list(keyIn<Feature>({ elevator: 0, pump: 0, alarm: 0 }));

const tile = object<Tile>({ x: anyWhole, y: anyWhole });
const lot = object<Lot>({ id: text, kind: keyIn({ building: 0, shop: 0 }), tile, access: tile });
const district = object<District>({
  index: count, type: keyIn(DISTRICTS), origin: tile, roads: list(tile), lots: list(lot),
});

const building = object<Building>({
  id: text, nameIndex: count, lotId: text, size, features, weeklyFeeCents: count, anger: positive,
  angerLog: list(object<AngerEntry>({ day: count, taskId: text, kind, issue: orNull(issue), amount: positive })),
});

const task = object<Task>({
  id: text, kind, department: orNull(department), place: keyIn({ shop: 0, site: 0 }), buildingId: orNull(text),
  proposalId: orNull(text), issue: orNull(issue), utility: orNull(keyIn({ power: 0, water: 0 })),
  baseSeconds: positive, createdTick: count, dueTick: count, blockedBy: orNull(text), assignee: orNull(text),
});

const actorFields = {
  id: text,
  pos: tile,
  movement: orNull(object<Movement>({
    route: object<Route>({ path: list(tile), teleportAfter: orNull(count), distance: count }),
    elapsedTicks: count, totalTicks: count,
  })),
  job: orNull(object<Job>({
    taskId: text, phase: keyIn({ travel: 0, work: 0 }), elapsedTicks: count, totalTicks: count, attempt: oneOrTwo,
  })),
};

const stars = whole(0, Object.keys(STARS).length - 1);
const candidateFields = {
  id: text, nameIndex: count, trait: orNull(keyIn(TRAITS)),
  stars: object<Candidate['stars']>({ office: stars, cleaning: stars, maintenance: stars }),
};
const level = whole(1, UPGRADES.maxLevel);
const worker = object<Worker>({
  ...actorFields, ...candidateFields, speedLevel: level, accuracyLevel: level,
  specialty: orNull(keyIn<Specialty>({ electricity: 0, water: 0 })), departments: list(department), absentToday: flag,
  weekend: object<Worker['weekend']>({ sat: flag, sun: flag }),
});

const lines = object<ProposalLines>({ management: count, cleaning: count, maintenance: count, others: count });
const proposal = object<Proposal>({
  id: text, clientNameIndex: count, lotId: text, size, features, status: keyIn({ open: 0, sent: 0 }),
  expiresTick: count, suggested: lines, lines, answerTick: orNull(count),
});

const complaint = object<Complaint>({
  taskId: text, kind, issue: orNull(issue), owner: keyIn(MEETING.scores), resolved: flag,
});

const gameState: Check<GameState> = object<GameState>({
  version: two,
  seed: anyWhole,
  rng: anyWhole,
  tick: count,
  nextId: count,
  phase: keyIn({ choosingShop: 0, running: 0, gameOver: 0 }),
  paused: flag,
  town: object<TownMap>({ seed: anyWhole, districts: list(district) }),
  shops: list(object<Shop>({ id: text, lotId: text })),
  buildings: list(building),
  tasks: list(task),
  player: object<Player>({
    ...actorFields, skills: object<Player['skills']>({ office: positive, cleaning: positive, maintenance: positive }),
  }),
  workers: list(worker),
  candidates: list(object<Candidate>(candidateFields)),
  proposals: list(proposal),
  cashCents: anyWhole,
  reputation: positive,
  vehicleLevel: whole(0, VEHICLES.levels.length),
  autoPricePercent: positive,
  overtimeCents: count,
  weekCommissionCents: count,
  weeklyProfitCents: list(anyWhole),
  relapses: list(object<Relapse>({ buildingId: text, issue, dueTick: count })),
  promises: list(object<PromiseRecord>({ buildingId: text, taskId: text, dueTick: count })),
  meeting: orNull(object<Meeting>({
    buildingId: text, complaints: list(complaint), current: count, score: anyWhole,
  })),
});

function must(holds: boolean, problem: string): void {
  if (!holds) throw new Error(problem);
}

function checkTown({ seed, town }: GameState): void {
  must(town.seed === seed, 'the town is of another seed');
  must(town.districts.length > 0, 'the town is empty');
  // The next district to open is found by counting these.
  town.districts.forEach(({ index }, i) => must(index === i, `district ${i} is numbered ${index}`));
}

function checkIds(state: GameState): void {
  const seen = new Set<string>();
  const all = [
    ...state.town.districts.flatMap(({ lots }) => lots), ...state.shops, ...state.buildings, ...state.tasks,
    state.player, ...state.workers, ...state.candidates, ...state.proposals,
  ];
  for (const { id } of all) {
    must(!seen.has(id), `two things are called ${id}`);
    seen.add(id);
  }
  // Lots are named by the town. Everything else takes the next number, which must be free.
  for (const { id } of all.slice(state.town.districts.flatMap(({ lots }) => lots).length)) {
    must(!(Number(/-(\d+)$/.exec(id)?.[1]) >= state.nextId), `${id} is not below ${state.nextId}`);
  }
}

function checkLinks(state: GameState): void {
  const { town, phase, player, workers, meeting } = state;
  const lots = new Map(town.districts.flatMap((one) => one.lots).map((one) => [one.id, one]));
  const buildings = new Set(state.buildings.map(({ id }) => id));
  const tasks = new Map(state.tasks.map((one) => [one.id, one]));
  const proposals = new Set(state.proposals.map(({ id }) => id));
  const actors = new Map([player, ...workers].map((actor) => [actor.id, actor]));

  // Every walk goes along roads that hang together. From anywhere else it would never arrive.
  const anywhere = town.districts[0]!.roads[0];
  const onRoad = (where: Tile, who: string) =>
    must(anywhere !== undefined && roadDistance(town, where, anywhere) !== Infinity, `${who} is off the road`);
  for (const { id, access } of lots.values()) onRoad(access, id);

  const taken = new Set<string>();
  function occupy(entries: { id: string; lotId: string }[], lotKind: Lot['kind']): void {
    for (const { id, lotId } of entries) {
      must(lots.get(lotId)?.kind === lotKind, `${id} is not on a ${lotKind} lot`);
      must(!taken.has(lotId), `${lotId} is taken twice`);
      taken.add(lotId);
    }
  }
  occupy(state.shops, 'shop');
  occupy([...state.buildings, ...state.proposals], 'building');
  must(phase !== 'running' || state.shops.length > 0, 'the game runs without a shop');

  for (const one of state.tasks) {
    const { id } = one;
    must((one.kind === 'issue') === (one.issue !== null), `${id} has the wrong issue`);
    must((one.kind === 'proposal') === (one.proposalId !== null), `${id} has the wrong proposal`);
    must(one.proposalId === null || proposals.has(one.proposalId), `${id} has no proposal`);
    must(one.kind === 'proposal' ? one.buildingId === null && one.place === 'shop' : buildings.has(one.buildingId ?? ''),
      `${id} has no building`);
    must(one.blockedBy === null || (one.blockedBy !== id && tasks.has(one.blockedBy)), `${id} waits for nothing`);
    must(one.assignee === null || actors.get(one.assignee)?.job?.taskId === id, `nobody is on ${id}`);
  }

  must(player.id === 'player', 'the player has another name');
  for (const { id, pos, movement, job } of actors.values()) {
    onRoad(pos, id);
    must(job === null || tasks.get(job.taskId)?.assignee === id, `${id} is on a task of nobody`);
    must(job === null || (job.phase === 'travel') === (movement !== null), `${id} walks and works`);
    if (!movement) continue;
    const { path, teleportAfter, distance } = movement.route;
    must(path.length > 0, `${id} goes nowhere`);
    for (const step of path) onRoad(step, id);
    must(teleportAfter === null || teleportAfter <= path.length - 2, `${id} teleports off the route`);
    must(distance === path.length - (teleportAfter === null ? 1 : 2), `${id} walks another distance`);
  }

  for (const { id, status, answerTick } of state.proposals) {
    must((status === 'sent') === (answerTick !== null), `${id} has the wrong answer`);
  }
  for (const { buildingId } of state.relapses) must(buildings.has(buildingId), 'a relapse has no building');
  for (const { buildingId, taskId } of state.promises) {
    must(buildings.has(buildingId) && tasks.has(taskId), 'a promise is about nothing');
  }
  if (meeting) {
    must(buildings.has(meeting.buildingId), 'the meeting has no building');
    must(meeting.current < meeting.complaints.length, 'the meeting has no complaint left');
  }
}

/** Returns the same object, or throws saying what is wrong with it. */
export function readState(saved: unknown): GameState {
  gameState(saved, 'state');
  checkTown(saved);
  checkIds(saved);
  checkLinks(saved);
  return saved;
}
