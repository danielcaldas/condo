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
  | { type: 'gameOver' }
  | { type: 'workerHired'; workerId: Id }
  /** The player reached this level in a department. */
  | { type: 'skillUp'; department: Department; level: number };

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
