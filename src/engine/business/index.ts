/**
 * The business module: shops, proposals and workers so far. Each file handles its own commands and
 * hooks.
 */
import type { EngineModule } from '../../contracts/api.ts';
import { refreshMarketplace } from './market.ts';
import { proposalCommand, sendProposal, tickProposals } from './proposals.ts';
import { shopCommand } from './shops.ts';
import { rollAbsences, staffCommand } from './staff.ts';
import { chargeWeekend, weekendCommand } from './weekend.ts';

export const businessModule: EngineModule = {
  id: 'business',
  command: (ctx, command) => shopCommand(ctx, command) ?? proposalCommand(ctx, command)
    ?? staffCommand(ctx, command) ?? weekendCommand(ctx, command),
  tick: (ctx) => tickProposals(ctx),
  taskCompleted: (ctx, task) => sendProposal(ctx, task),
  dayStart(ctx, day) {
    rollAbsences(ctx, day);
    chargeWeekend(ctx);
    refreshMarketplace(ctx, day);
  },
};
