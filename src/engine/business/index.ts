/** The business module: shops so far. Each file handles its own commands and hooks. */
import type { EngineModule } from '../../contracts/api.ts';
import { shopCommand } from './shops.ts';

export const businessModule: EngineModule = {
  id: 'business',
  command: (ctx, command) => shopCommand(ctx, command),
};
