/** The trouble module. Each concern has its own file; this one only wires the hooks. */
import type { EngineModule } from '../../contracts/api.ts';
import { applyDailyAnger, loseMissedMeetings } from './anger.ts';
import { arriveIssues } from './issues.ts';
import { followMeeting, meetingCommand, openMeeting } from './meeting.ts';
import { cutUnpaidSupplies, cutWaterWherePowerIsOff } from './outages.ts';
import { settlePromises } from './promises.ts';
import { arriveRelapses, scheduleRelapse } from './relapses.ts';

export { possibleScore } from './meeting.ts';

export const troubleModule: EngineModule = {
  id: 'trouble',
  command: meetingCommand,
  tick(ctx) {
    loseMissedMeetings(ctx);
    settlePromises(ctx);
    arriveRelapses(ctx);
    arriveIssues(ctx);
  },
  taskCompleted(ctx, task, actorId) {
    scheduleRelapse(ctx, task, actorId);
    if (task.kind === 'meeting') openMeeting(ctx, task.buildingId!);
  },
  dayStart(ctx, day) {
    applyDailyAnger(ctx, day);
    cutUnpaidSupplies(ctx);
    cutWaterWherePowerIsOff(ctx);
  },
  lateTick(ctx) {
    followMeeting(ctx);
  },
};
