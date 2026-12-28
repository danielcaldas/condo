import type { Department } from '../src/contracts/types.ts';

/** What is kept of a game. Plain data: it goes between threads and into the JSON file. */
export interface WeekRecord {
  /** All as they are just after payday. */
  buildings: number;
  workers: number;
  shops: number;
  cashCents: number;
  profitCents: number;
  reputation: number;
  /** Buildings with an anger of 30 or more. */
  upset: number;
  /** Tasks past their deadline. */
  late: number;
  /** Meetings called during the week. */
  meetings: number;
  /** How the player spent the week. */
  playerTicks: { travel: number; work: number; other: number };
}

export interface GameResult {
  strategy: string;
  seed: number;
  netWorthCents: number;
  cashCents: number;
  /** One per finished week: fewer than asked for after a game over. */
  weeks: WeekRecord[];
  /** Weeks count from 1. Null: never. */
  firstHireWeek: number | null;
  gameOverWeek: number | null;
  /** Lost ones include those the player did not reach in time. */
  meetings: { called: number; won: number; lost: number };
  buildingsLost: number;
  /** The player's new levels, in the order they came. One may jump over another. */
  levelUps: { department: Department; level: number; week: number }[];
  brokenPromises: number;
  proposals: { requested: number; won: number; refused: number; expired: number };
  hires: number;
  dismissals: number;
  workersQuit: number;
  upgrades: number;
  shopsBought: number;
  vehicleLevel: number;
  /** Commands the engine refused: a bot that knows the rules has none. */
  rejected: number;
}
