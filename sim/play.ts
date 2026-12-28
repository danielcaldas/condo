/** One game: a bot and the real engine, and what is written down about it. */
import { TIME } from '../src/config/balance.ts';
import type { Command, Engine, GameEvent } from '../src/contracts/api.ts';
import type { GameState } from '../src/contracts/types.ts';
import { businessModule } from '../src/engine/business/index.ts';
import { coreModule } from '../src/engine/core/index.ts';
import { createEngine } from '../src/engine/engine.ts';
import { troubleModule } from '../src/engine/trouble/index.ts';
import { days, isOverdue } from '../src/rules/time.ts';
import { netWorthCents } from './conditions.ts';
import { createBot } from './bot.ts';
import { HUMAN } from './human.ts';
import type { GameResult, WeekRecord } from './results.ts';
import type { Strategy } from './strategies.ts';

const TICKS_PER_WEEK = days(TIME.daysPerWeek);

/** Sees every tick, for tests and for looking at one game closely. */
export type Watcher = (state: GameState, commands: readonly Command[], events: readonly GameEvent[]) => void;

export function realEngine(): Engine {
  return createEngine([coreModule, troubleModule, businessModule]);
}

export function playGame(engine: Engine, strategy: Strategy, seed: number, weeks: number, watch?: Watcher): GameResult {
  const state = engine.create(seed);
  const bot = createBot(strategy, seed);
  const result: GameResult = {
    strategy: strategy.name, seed, netWorthCents: 0, cashCents: 0, weeks: [],
    firstHireWeek: null, gameOverWeek: null,
    meetings: { called: 0, won: 0, lost: 0 }, buildingsLost: 0, levelUps: [], brokenPromises: 0,
    proposals: { requested: 0, won: 0, refused: 0, expired: 0 },
    hires: 0, dismissals: 0, workersQuit: 0, upgrades: 0, shopsBought: 0, vehicleLevel: 0, rejected: 0,
  };
  const { meetings, proposals } = result;
  let playerTicks: WeekRecord['playerTicks'] = { travel: 0, work: 0, other: 0 };
  let calledBefore = 0;

  while (state.tick < weeks * TICKS_PER_WEEK && state.phase !== 'gameOver') {
    const week = Math.floor(state.tick / TICKS_PER_WEEK) + 1;
    const commands = bot.act(state);
    for (const { type } of commands) {
      if (type === 'hire') {
        result.hires += 1;
        result.firstHireWeek ??= week;
      } else if (type === 'dismiss') result.dismissals += 1;
      else if (type === 'upgrade' || type === 'specialize') result.upgrades += 1;
      else if (type === 'buyShop') result.shopsBought += 1;
    }
    const events = engine.advance(state, commands);
    playerTicks[state.player.job?.phase ?? 'other'] += 1;
    for (const event of events) {
      switch (event.type) {
        case 'meetingCalled': meetings.called += 1; break;
        case 'meetingEnded': if (event.won) meetings.won += 1; break;
        // Missed or answered badly.
        case 'buildingLost': result.buildingsLost += 1; meetings.lost += 1; break;
        case 'skillUp': result.levelUps.push({ department: event.department, level: event.level, week }); break;
        case 'promiseBroken': result.brokenPromises += 1; break;
        case 'proposalRequested': proposals.requested += 1; break;
        case 'proposalAnswered': if (event.won) proposals.won += 1; else proposals.refused += 1; break;
        case 'proposalExpired': proposals.expired += 1; break;
        case 'workersQuit': result.workersQuit += event.count; break;
        case 'commandRejected': result.rejected += 1; break;
        case 'gameOver': result.gameOverWeek = week; break;
        case 'payday':
          result.weeks.push({
            buildings: state.buildings.length, workers: state.workers.length, shops: state.shops.length,
            cashCents: state.cashCents, profitCents: event.profitCents, reputation: state.reputation, playerTicks,
            meetings: meetings.called - calledBefore,
            upset: state.buildings.filter(({ anger }) => anger >= HUMAN.upsetFromAnger).length,
            late: state.tasks.filter((task) => task.kind !== 'proposal' && isOverdue(task, state.tick)).length,
          });
          calledBefore = meetings.called;
          playerTicks = { travel: 0, work: 0, other: 0 };
          break;
        default:
      }
    }
    watch?.(state, commands, events);
  }

  result.cashCents = state.cashCents;
  result.vehicleLevel = state.vehicleLevel;
  result.netWorthCents = netWorthCents(state);
  return result;
}
