/** The trouble module. Each concern has its own file; this one only wires the hooks. */
import type { EngineModule } from '../../contracts/api.ts';
import { arriveIssues } from './issues.ts';
import { cutUnpaidSupplies } from './outages.ts';

export const troubleModule: EngineModule = {
  id: 'trouble',
  tick(ctx) {
    arriveIssues(ctx);
  },
  dayStart(ctx) {
    cutUnpaidSupplies(ctx);
  },
};
