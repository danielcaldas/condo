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

/** Points earned in each department. */
export interface Player extends Actor { skills: Record<Department, number> }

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
  version: 2;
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
  player: Player;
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
