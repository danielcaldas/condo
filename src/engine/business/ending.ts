/** How a company ends: it is sold, or it runs out of buildings and money. */
import { CASH, SELLING } from '../../config/balance.ts';
import type { Command, CommandResult, Ctx } from '../../contracts/api.ts';
import type { GameState } from '../../contracts/types.ts';
import { OK, rejected } from '../result.ts';

/** A multiple of the average stored weekly profit, in whole cents. */
function valueCents({ weeklyProfitCents: profits }: Pick<GameState, 'weeklyProfitCents'>): number {
  const total = profits.reduce((sum, profit) => sum + profit, 0);
  const average = profits.length > 0 ? total / profits.length : 0;
  return Math.max(SELLING.minValueCents, Math.round(SELLING.profitMultiple * average));
}

/** What selling now would bring: the company's value, and the cash the next company starts with. */
export function saleOf(state: Pick<GameState, 'cashCents' | 'weeklyProfitCents'>): { valueCents: number; carriedCents: number } {
  const value = valueCents(state);
  return { valueCents: value, carriedCents: Math.max(0, state.cashCents + value) };
}

/** The player keeps cash plus value and starts another company. */
function sell(ctx: Ctx): CommandResult {
  const { state } = ctx;
  if (state.buildings.length < SELLING.minBuildings) return rejected('tooFewBuildings');
  const sale = saleOf(state);
  ctx.emit({ type: 'companySold', valueCents: sale.valueCents });
  ctx.restart(sale.carriedCents);
  return OK;
}

export function sellCommand(ctx: Ctx, command: Command): CommandResult | undefined {
  return command.type === 'sellCompany' ? sell(ctx) : undefined;
}

/** Call it after everything else in a tick, whatever took the last building or the money. */
export function checkGameOver({ state, emit }: Ctx): void {
  if (state.buildings.length > 0 || state.cashCents > CASH.gameOverAtCents) return;
  state.phase = 'gameOver';
  emit({ type: 'gameOver' });
}
