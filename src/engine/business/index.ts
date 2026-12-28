/**
 * The business module: shops, proposals, workers, money, districts and the ending. Each file handles
 * its own commands and hooks.
 */
import type { EngineModule } from '../../contracts/api.ts';
import { openNextDistrict } from './districts.ts';
import { checkGameOver, sellCommand } from './ending.ts';
import { refreshMarketplace } from './market.ts';
import { payCommission, payday } from './payday.ts';
import { proposalCommand, sendProposal, tickProposals } from './proposals.ts';
import { shopCommand } from './shops.ts';
import { learn } from './skills.ts';
import { rollAbsences, staffCommand } from './staff.ts';
import { chargeWeekend, weekendCommand } from './weekend.ts';

export const businessModule: EngineModule = {
  id: 'business',
  command: (ctx, command) => shopCommand(ctx, command) ?? proposalCommand(ctx, command)
    ?? staffCommand(ctx, command) ?? weekendCommand(ctx, command) ?? sellCommand(ctx, command),
  tick: (ctx) => tickProposals(ctx),
  taskCompleted(ctx, task, actorId) {
    learn(ctx, task, actorId);
    sendProposal(ctx, task);
    payCommission(ctx, task);
  },
  dayStart(ctx, day) {
    rollAbsences(ctx, day);
    chargeWeekend(ctx);
    refreshMarketplace(ctx, day);
    openNextDistrict(ctx);
  },
  weekEnd: payday,
  // The engine runs this after everything else in a tick, payday included.
  lateTick: checkGameOver,
};
