/** The trouble module. Each concern has its own file; this one only wires the hooks. */
import type { EngineModule } from '../../contracts/api.ts';
import { arriveIssues } from './issues.ts';
import { cutUnpaidSupplies, cutWaterWherePowerIsOff } from './outages.ts';
import { arriveRelapses, scheduleRelapse } from './relapses.ts';

export const troubleModule: EngineModule = {
  id: 'trouble',
  tick(ctx) {
    arriveRelapses(ctx);
    arriveIssues(ctx);
  },
  taskCompleted(ctx, task, actorId) {
    scheduleRelapse(ctx, task, actorId);
  },
  dayStart(ctx) {
    cutUnpaidSupplies(ctx);
    cutWaterWherePowerIsOff(ctx);
  },
};
