/**
 * A person playing: looks at the state, sends commands, and needs time between two things.
 *
 * - Every command except the first shop and a meeting answer is followed by the human pause, and so is every finished
 *   task. The clock runs on meanwhile. (The clock stands still in a meeting, so answers cost none.)
 * - Each morning, at the first free moment, the bot looks after the company, one decision at a time:
 *   whether to grow, who has to go, what to buy. The rest of the day it does tasks.
 * - Growth: a new building is wanted if the company would still cope with it: the work left to the
 *   player would fit in a week, and no more than one building in ten is upset now (anger 30 or more).
 *   Otherwise the player prepares no proposals, and, since office workers prepare them by
 *   themselves, the price goes up to what nobody accepts. The game has no way to turn a request down.
 * - Money: when the company would not cope with one building more, by the same test, it goes to whatever frees most
 *   time for the least of it and pays off in about 8 weeks: a person, an upgrade, vehicles or a shop.
 *
 * It must not read what the windows do not show: the random state, seeds and coming relapses.
 */
import { ISSUES, MEETING, SEVERITIES, TASKS, TIME } from '../src/config/balance.ts';
import type { Command } from '../src/contracts/api.ts';
import type { Building, Complaint, Department, GameState, Id, MeetingResponse, Task } from '../src/contracts/types.ts';
import { accessOf, nearestShopAccess, travelTicks } from '../src/engine/core/routes.ts';
import { randomFrom } from '../src/rules/random.ts';
import { dayOf, toTicks, weekdayOf } from '../src/rules/time.ts';
import { isOnDuty, workTicks } from '../src/rules/work.ts';
import { roadDistance } from '../src/town/roads.ts';
import { HUMAN } from './human.ts';
import { bestFirstShop, bestInvestment, copesWithOneMore, leastUseful, weeklyMarginCents } from './plan.ts';
import type { Strategy } from './strategies.ts';

const NOTHING: Command[] = [];
const RESPONSES = Object.keys(MEETING.scores.amelia) as MeetingResponse[];

export interface Bot {
  /** Call it before every tick and send what it returns. */
  act(state: GameState): Command[];
}

/** Whether things go well: no more than one building in ten is upset. */
export function isCoping(state: GameState): boolean {
  const upset = state.buildings.filter((building) => building.anger >= HUMAN.upsetFromAnger).length;
  return upset <= state.buildings.length * HUMAN.upsetShareAllowed;
}

/** What a day's delay costs, in anger points a day. */
function weightOf(task: Task): number {
  if (task.kind === 'issue') return SEVERITIES[ISSUES[task.issue!].severity].angerPerDayLate;
  // Neither makes anybody angry, but both bring money.
  if (task.kind === 'proposal') return 5;
  if (task.kind === 'majorRepair') return TASKS.majorRepair.angerPerDayLate + 3;
  if (task.kind === 'inspection') return MEETING.brokenPromiseAnger;
  if (task.kind === 'meeting') return 0;
  return TASKS[task.kind].angerPerDayLate;
}

/** The best answer for this owner and problem. */
export function bestResponse({ owner, resolved }: Pick<Complaint, 'owner' | 'resolved'>): MeetingResponse {
  const score = (response: MeetingResponse) =>
    (response === 'evidence' && !resolved ? MEETING.openProblemEvidenceScore : MEETING.scores[owner][response]);
  return RESPONSES.reduce((best, response) => (score(response) > score(best) ? response : best));
}

/** `seed` is the game's. The bot draws from a stream of its own, so the game's luck is not disturbed. */
export function createBot(strategy: Strategy, seed: number): Bot {
  const random = randomFrom(Math.imul(seed, 0x9e3779b1) ^ 0x5bd1e995);
  let busyUntil = 0;
  let occupied = false;
  let today = -1;
  let morningWork = false;
  let growing = true;
  let coping = true;

  function pause(state: GameState): void {
    const { min, max } = HUMAN.pauseSeconds;
    busyUntil = state.tick + toTicks(min + random() * (max - min));
  }

  function answer(complaint: Complaint): MeetingResponse {
    const best = bestResponse(complaint);
    if (random() >= HUMAN.meetingSlip) return best;
    const others = RESPONSES.filter((response) => response !== best);
    return others[Math.floor(random() * others.length)]!;
  }

  function wantedPrice({ workers }: GameState): number {
    const prepared = workers.some((worker) => worker.departments.includes('office'));
    return growing || !prepared ? strategy.pricePercent : HUMAN.fullPricePercent;
  }

  /** The next thing to arrange, or null when all is arranged for today. */
  function manage(state: GameState): Command | null {
    const price = wantedPrice(state);
    if (state.autoPricePercent !== price) return { type: 'setAutoPrice', percent: price };

    for (const { id, departments, stars } of state.workers) {
      const wanted = strategy.hiresFor.filter((department) => stars[department] > 0);
      if (departments.length !== wanted.length) return { type: 'setDepartments', workerId: id, departments: wanted };
    }

    // Only right after payday: the week is paid, so nobody loses a wage they have earned.
    if (weekdayOf(dayOf(state.tick)) === 0) {
      const margin = weeklyMarginCents(state);
      const worker = margin < 0 ? leastUseful(state) : null;
      if (worker) return { type: 'dismiss', workerId: worker.id };
    }
    return bestInvestment(state, strategy, coping)?.command ?? null;
  }

  /** The open task whose delay hurts most for the time it takes; a called meeting comes first. */
  function nextTask(state: GameState): Task | null {
    const { tick, town, player } = state;
    const buildings = new Map<Id, Building>(state.buildings.map((building) => [building.id, building]));
    const promised = new Map(state.promises.map((promise) => [promise.taskId, promise.dueTick]));
    const covered = new Set<Department>(
      state.workers.filter((worker) => isOnDuty(worker, tick)).flatMap((worker) => worker.departments),
    );
    // Paying a bill also ends the outages that wait for it.
    const alsoSolves = new Map<Id, number>();
    for (const task of state.tasks) {
      if (task.blockedBy) alsoSolves.set(task.blockedBy, (alsoSolves.get(task.blockedBy) ?? 0) + weightOf(task));
    }
    const toShop = travelTicks(state, roadDistance(town, player.pos, nearestShopAccess(state, player.pos)!));

    let best: Task | null = null;
    let highest = 0;
    let meeting: Task | null = null;
    for (const task of state.tasks) {
      if (task.assignee !== null || task.blockedBy !== null) continue;
      if (task.kind === 'meeting') {
        if (!meeting || task.dueTick < meeting.dueTick) meeting = task;
        continue;
      }
      if (task.kind === 'proposal' && !growing) continue;
      const building = task.buildingId === null ? undefined : buildings.get(task.buildingId);
      const travel = task.place === 'shop' ? toShop
        : travelTicks(state, roadDistance(town, player.pos, accessOf(state, building!)));
      const time = travel + workTicks(task, null, tick + travel);
      const promiseDue = promised.get(task.id);
      const daysLeft = (Math.min(task.dueTick, promiseDue ?? Infinity) - tick - time) / TIME.ticksPerDay;
      if (task.kind === 'proposal' && daysLeft < 0) continue;

      let weight = weightOf(task) + (alsoSolves.get(task.id) ?? 0) + (promiseDue === undefined ? 0 : MEETING.brokenPromiseAnger);
      // A building close to a meeting is looked after first.
      if (building) weight *= 1 + building.anger / 100;
      // A request brings money every day it is answered sooner; the rest can wait for its deadline.
      if (task.kind !== 'proposal') weight *= Math.exp(-Math.max(0, daysLeft));
      // The staff will probably get to it in time.
      if (task.department && covered.has(task.department) && daysLeft > 0.5) weight *= 0.3;
      const value = weight / (time + toTicks(HUMAN.pauseSeconds.min));
      if (value > highest) [best, highest] = [task, value];
    }
    return meeting ?? best;
  }

  return {
    act(state) {
      if (state.phase === 'choosingShop') return [{ type: 'chooseFirstShop', lotId: bestFirstShop(state).id }];
      if (state.meeting) return [{ type: 'answerComplaint', response: answer(state.meeting.complaints[state.meeting.current]!) }];
      if (state.player.job) return NOTHING;
      if (occupied) {
        occupied = false;
        pause(state);
      }
      if (state.tick < busyUntil) return NOTHING;

      const day = dayOf(state.tick);
      if (day !== today) {
        today = day;
        morningWork = true;
        coping = isCoping(state);
        growing = coping && copesWithOneMore(state);
      }
      if (morningWork) {
        const command = manage(state);
        if (command) {
          pause(state);
          return [command];
        }
        morningWork = false;
      }

      const task = nextTask(state);
      if (!task) {
        busyUntil = state.tick + toTicks(HUMAN.lookAgainSeconds);
        return NOTHING;
      }
      occupied = true;
      return [{ type: 'startTask', taskId: task.id }];
    },
  };
}
