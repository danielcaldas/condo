/** The business module: shops and proposals so far. Each file handles its own commands and hooks. */
import type { EngineModule } from '../../contracts/api.ts';
import { proposalCommand, sendProposal, tickProposals } from './proposals.ts';
import { shopCommand } from './shops.ts';

export const businessModule: EngineModule = {
  id: 'business',
  command: (ctx, command) => shopCommand(ctx, command) ?? proposalCommand(ctx, command),
  tick: (ctx) => tickProposals(ctx),
  taskCompleted: (ctx, task) => sendProposal(ctx, task),
};
