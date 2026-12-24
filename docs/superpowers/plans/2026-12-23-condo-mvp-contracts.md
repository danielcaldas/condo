# Condo MVP: shared contracts

What the engine, the map and the windows know about each other: the engine changes the state, the others read it and send commands.

Each block below is a copy of the file it names. The files in `src/contracts/` are what counts, so change both together.

## `src/contracts/types.ts`

```ts
export type Id = string;
export type Size = 'S' | 'M' | 'L';
export type Feature = 'elevator' | 'pump' | 'alarm';
export type Department = 'office' | 'cleaning' | 'maintenance';
export type Specialty = 'electricity' | 'water';
export type Severity = 'minor' | 'moderate' | 'severe';
export type DistrictType = 'oldQuarter' | 'riverside' | 'highRises';
export type Trait = 'relentless' | 'quick' | 'careful';
export type IssueType =
  | 'brokenGlass' | 'stuckDoor' | 'deadLight' | 'leakingPipe' | 'alarmFault' | 'stuckElevator'
  | 'powerFailure' | 'waterFailure' | 'pumpFailure' | 'elevatorCrash' | 'fire';
export type TaskKind =
  | 'bill' | 'email' | 'cleaning' | 'issue' | 'proposal' | 'majorRepair' | 'inspection' | 'meeting';
export type OwnerId = 'amelia' | 'fonseca' | 'vasconcelos' | 'cardoso';
export type MeetingResponse = 'apologise' | 'evidence' | 'promise' | 'blame';

export interface Tile { x: number; y: number }

export interface Lot {
  id: Id;
  kind: 'building' | 'shop';
  tile: Tile;
  /** Road tile people stand on to use this lot. */
  access: Tile;
}
export interface District { index: number; type: DistrictType; origin: Tile; roads: Tile[]; lots: Lot[] }
export interface TownMap { seed: number; districts: District[] }

export interface AngerEntry { day: number; taskId: Id; kind: TaskKind; issue: IssueType | null; amount: number }
export interface Building {
  id: Id;
  nameIndex: number;
  lotId: Id;
  size: Size;
  features: Feature[];
  weeklyFeeCents: number;
  anger: number;
  angerLog: AngerEntry[];
}
export interface Shop { id: Id; lotId: Id }

export interface Task {
  id: Id;
  kind: TaskKind;
  department: Department | null;
  place: 'shop' | 'site';
  buildingId: Id | null;
  proposalId: Id | null;
  issue: IssueType | null;
  utility: 'power' | 'water' | null;
  baseSeconds: number;
  createdTick: number;
  dueTick: number;
  /** Cannot be worked on; disappears when the blocking task completes. */
  blockedBy: Id | null;
  /** 'player' or a worker id. */
  assignee: Id | null;
}

export interface Route {
  path: Tile[];
  /** Index in path after which the worker teleports to the next tile, or null. */
  teleportAfter: number | null;
  /** Road tiles walked; the teleport itself is free. */
  distance: number;
}
export interface Movement { route: Route; elapsedTicks: number; totalTicks: number }
export interface Job {
  taskId: Id;
  phase: 'travel' | 'work';
  elapsedTicks: number;
  totalTicks: number;
  attempt: 1 | 2;
}
export interface Actor { id: Id; pos: Tile; movement: Movement | null; job: Job | null }

export interface Candidate {
  id: Id;
  nameIndex: number;
  stars: Record<Department, number>;
  trait: Trait | null;
}
export interface Worker extends Actor, Candidate {
  speedLevel: number;
  accuracyLevel: number;
  specialty: Specialty | null;
  departments: Department[];
  absentToday: boolean;
  weekend: { sat: boolean; sun: boolean };
}

export interface ProposalLines { management: number; cleaning: number; maintenance: number; others: number }
export interface Proposal {
  id: Id;
  clientNameIndex: number;
  lotId: Id;
  size: Size;
  features: Feature[];
  status: 'open' | 'sent';
  expiresTick: number;
  suggested: ProposalLines;
  lines: ProposalLines;
  answerTick: number | null;
}

export interface Complaint { taskId: Id; kind: TaskKind; issue: IssueType | null; owner: OwnerId; resolved: boolean }
export interface Meeting { buildingId: Id; complaints: Complaint[]; current: number; score: number }
export interface PromiseRecord { buildingId: Id; taskId: Id; dueTick: number }
export interface Relapse { buildingId: Id; issue: IssueType; dueTick: number }

export interface GameState {
  version: 1;
  seed: number;
  rng: number;
  tick: number;
  nextId: number;
  phase: 'choosingShop' | 'running' | 'gameOver';
  paused: boolean;
  town: TownMap;
  shops: Shop[];
  buildings: Building[];
  tasks: Task[];
  player: Actor;
  workers: Worker[];
  candidates: Candidate[];
  proposals: Proposal[];
  cashCents: number;
  reputation: number;
  vehicleLevel: number;
  autoPricePercent: number;
  /** Weekend pay owed at the end of this week. */
  overtimeCents: number;
  /** Commissions since the last payday. Already in cash; kept to work out profit. */
  weekCommissionCents: number;
  /** Most recent last, at most 4. */
  weeklyProfitCents: number[];
  relapses: Relapse[];
  promises: PromiseRecord[];
  meeting: Meeting | null;
}
```

## `src/contracts/api.ts`

```ts
import type { Department, GameState, Id, MeetingResponse, ProposalLines, Specialty, Task, TaskKind } from './types';

export type Command =
  | { type: 'chooseFirstShop'; lotId: Id }
  | { type: 'startTask'; taskId: Id }
  | { type: 'abandonTask' }
  | { type: 'assignWorker'; workerId: Id; taskId: Id }
  | { type: 'setDepartments'; workerId: Id; departments: Department[] }
  | { type: 'callInWeekend'; workerId: Id; day: 'sat' | 'sun'; on: boolean }
  | { type: 'hire'; candidateId: Id }
  | { type: 'dismiss'; workerId: Id }
  | { type: 'upgrade'; workerId: Id; stat: 'speed' | 'accuracy' }
  | { type: 'specialize'; workerId: Id; specialty: Specialty }
  | { type: 'setProposalPrice'; proposalId: Id; lines: ProposalLines }
  | { type: 'setAutoPrice'; percent: number }
  | { type: 'buyShop'; lotId: Id }
  | { type: 'upgradeVehicles' }
  | { type: 'answerComplaint'; response: MeetingResponse }
  | { type: 'meetingTimeout' }
  | { type: 'sellCompany' }
  | { type: 'setPaused'; paused: boolean };

export type RejectReason =
  | 'notNow' | 'notFound' | 'notEnoughCash' | 'taskTaken' | 'taskBlocked' | 'playerOnly'
  | 'workerOffDuty' | 'maxLevel' | 'notQualified' | 'alreadySpecialized' | 'lotTaken' | 'tooFewBuildings' | 'invalidValue';
export type CommandResult = { ok: true } | { ok: false; reason: RejectReason };

export type GameEvent =
  | { type: 'commandRejected'; command: Command['type']; reason: RejectReason }
  | { type: 'dayStarted'; day: number }
  | { type: 'taskCreated'; taskId: Id; kind: TaskKind; buildingId: Id | null }
  | { type: 'taskFailed'; taskId: Id; actorId: Id }
  | { type: 'taskCompleted'; taskId: Id; kind: TaskKind; buildingId: Id | null; actorId: Id }
  | { type: 'utilityCut'; buildingId: Id; utility: 'power' | 'water' }
  | { type: 'meetingCalled'; buildingId: Id }
  | { type: 'meetingEnded'; buildingId: Id; won: boolean; score: number }
  | { type: 'promiseBroken'; buildingId: Id }
  | { type: 'proposalRequested'; proposalId: Id }
  | { type: 'proposalExpired'; proposalId: Id }
  | { type: 'proposalAnswered'; proposalId: Id; won: boolean }
  | { type: 'buildingGained'; buildingId: Id }
  | { type: 'buildingLost'; buildingId: Id }
  | { type: 'districtOpened'; index: number }
  | { type: 'payday'; profitCents: number }
  | { type: 'workersQuit'; count: number }
  | { type: 'companySold'; valueCents: number }
  | { type: 'gameOver' };

export interface Ctx {
  state: GameState;
  emit(event: GameEvent): void;
  /** Uniform in [0, 1). The only allowed source of randomness. */
  random(): number;
  /** Removes the task and any it blocks, frees its actor, emits, then calls taskCompleted hooks. */
  completeTask(task: Task, actorId: Id): void;
  /** Replaces the whole state with a new company in a new town. Used by sellCompany. */
  restart(carriedCents: number): void;
}

export interface EngineModule {
  id: 'core' | 'trouble' | 'business';
  create?(ctx: Ctx): void;
  /** Return undefined when the command belongs to another module. */
  command?(ctx: Ctx, command: Command): CommandResult | undefined;
  tick?(ctx: Ctx): void;
  taskCompleted?(ctx: Ctx, task: Task, actorId: Id): void;
  dayStart?(ctx: Ctx, day: number): void;
  /** Runs right after dayStart on Mondays, for the week that just ended. */
  weekEnd?(ctx: Ctx): void;
  /** Runs last in each tick: automatic assignment. */
  lateTick?(ctx: Ctx): void;
}

export interface Engine {
  create(seed: number, carriedCents?: number): GameState;
  /** Fast path: changes state in place. Used by the app loop and the bots. */
  advance(state: GameState, commands: Command[]): GameEvent[];
  /** Pure version: leaves the input untouched. */
  step(state: GameState, commands: Command[]): { state: GameState; events: GameEvent[] };
}
```

## `src/contracts/view.ts`

```ts
import type { Command, GameEvent } from './api';
import type { GameState, Id, Tile } from './types';

/** The app owns the state. Readers must never change what getState returns. */
export interface GameStore {
  getState(): GameState;
  /** Goes up whenever the state changed; use it with useSyncExternalStore. */
  getVersion(): number;
  subscribe(listener: () => void): () => void;
  onEvents(listener: (events: GameEvent[]) => void): () => void;
  send(command: Command): void;
  /** Whether an idle moment is going by faster. It ends by itself as soon as something needs the player. */
  isFast(): boolean;
  /** Does nothing while something needs the player: see `whyNotFast` in src/engine/forward.ts. */
  setFast(on: boolean): void;
}

/** Part of the map, in CSS pixels from its top left corner. */
export interface Box { left: number; top: number; right: number; bottom: number }

export interface TownViewOptions {
  onSelectBuilding(id: Id): void;
  onSelectLot(id: Id): void;
}
export interface TownView {
  /** Call once per animation frame. */
  render(state: GameState): void;
  /** Lots the player may pick right now, numbered from 1 in this order; empty for none. */
  highlightLots(ids: Id[]): void;
  focusOn(tile: Tile): void;
  /** Shows all these tiles at once inside `free`, the part of the map that nothing covers. */
  frame(tiles: readonly Tile[], free: Box): void;
  /** Where a building is drawn now; null when it is not on the map. */
  boxOf(buildingId: Id): Box | null;
  destroy(): void;
}
export type CreateTownView = (host: HTMLElement, options: TownViewOptions) => Promise<TownView>;

export interface GameUiProps {
  store: GameStore;
  focusOn(tile: Tile): void;
  /** Must be the same function on every render, or change only with the map: a new one gets the lots again. */
  highlightLots(ids: Id[]): void;
  selectedBuildingId: Id | null;
  onSelectBuilding(id: Id | null): void;
  /** After a game over: the app puts a new company in the same store. */
  onNewGame(): void;
}
```
