/** The owners' meeting: what is complained about, who complains and how the answers score. */
import { MEETING } from '../../config/balance.ts';
import type { Command, CommandResult, Ctx } from '../../contracts/api.ts';
import type { AngerEntry, Building, Complaint, Id, MeetingResponse, OwnerId } from '../../contracts/types.ts';
import { randomInt } from '../../rules/random.ts';
import { loseBuilding } from '../helpers.ts';
import { makePromise } from './promises.ts';

const OWNERS = Object.keys(MEETING.scores) as OwnerId[];
const RESPONSES = Object.keys(MEETING.scores[OWNERS[0]!]) as MeetingResponse[];

type Seat = Pick<Complaint, 'owner' | 'resolved'>;

function scoreOf({ owner, resolved }: Seat, response: MeetingResponse): number {
  if (response === 'evidence' && !resolved) return MEETING.openProblemEvidenceScore;
  return MEETING.scores[owner][response];
}

/** The best total these complaints can reach. */
export function possibleScore(complaints: readonly Seat[]): number {
  return complaints.reduce(
    (total, complaint) => total + Math.max(...RESPONSES.map((response) => scoreOf(complaint, response))), 0,
  );
}

const passingScore = (complaints: number) => complaints + MEETING.passMargin;

/** Every way of giving `count` complaints an owner each, all different. */
function seatings(count: number, seated: OwnerId[] = []): OwnerId[][] {
  if (seated.length === count) return [seated];
  return OWNERS.filter((owner) => !seated.includes(owner))
    .flatMap((owner) => seatings(count, [...seated, owner]));
}

/** Task ids are numbered in the order the tasks were created. */
const taskNumber = (id: Id) => Number(id.slice(id.lastIndexOf('-') + 1));

/** The log entries of the tasks that added the most, one per task: ties go to the older task. */
function worstTasks(log: readonly AngerEntry[]): AngerEntry[] {
  const totals = new Map<Id, AngerEntry>();
  for (const entry of log) {
    const sum = totals.get(entry.taskId)?.amount ?? 0;
    totals.set(entry.taskId, { ...entry, amount: sum + entry.amount });
  }
  return [...totals.values()]
    .sort((a, b) => b.amount - a.amount || taskNumber(a.taskId) - taskNumber(b.taskId))
    .slice(0, MEETING.maxComplaints);
}

function endMeeting(ctx: Ctx, building: Building, won: boolean, score: number): void {
  if (won) building.anger = MEETING.angerAfterWin;
  else loseBuilding(ctx, building.id);
  ctx.state.meeting = null;
  ctx.emit({ type: 'meetingEnded', buildingId: building.id, won, score });
}

/** For a finished meeting task: the player has arrived. */
export function openMeeting(ctx: Ctx, buildingId: Id): void {
  const { state } = ctx;
  const building = state.buildings.find(({ id }) => id === buildingId);
  if (!building) return;
  const worst = worstTasks(building.angerLog);
  if (worst.length === 0) return endMeeting(ctx, building, true, 0);

  const open = new Set(state.tasks.map((task) => task.id));
  const resolved = worst.map(({ taskId }) => !open.has(taskId));
  const passable = seatings(worst.length).filter((owners) => {
    const seats = owners.map((owner, i) => ({ owner, resolved: resolved[i]! }));
    return possibleScore(seats) >= passingScore(seats.length);
  });
  const owners = passable[randomInt(ctx.random, 0, passable.length - 1)]!;
  const complaints = worst.map(({ taskId, kind, issue }, i): Complaint => (
    { taskId, kind, issue, owner: owners[i]!, resolved: resolved[i]! }
  ));
  state.meeting = { buildingId, complaints, current: 0, score: 0 };
}

export function meetingCommand(ctx: Ctx, command: Command): CommandResult | undefined {
  if (command.type !== 'answerComplaint' && command.type !== 'meetingTimeout') return undefined;
  const { meeting, buildings } = ctx.state;
  if (!meeting) return { ok: false, reason: 'notNow' };
  const complaint = meeting.complaints[meeting.current]!;

  if (command.type === 'meetingTimeout') {
    meeting.score += MEETING.timeoutScore;
  } else {
    if (!RESPONSES.includes(command.response)) return { ok: false, reason: 'invalidValue' };
    meeting.score += scoreOf(complaint, command.response);
    if (command.response === 'promise') makePromise(ctx, meeting.buildingId, complaint.taskId);
  }
  meeting.current += 1;
  const count = meeting.complaints.length;
  if (meeting.current === count) {
    const building = buildings.find(({ id }) => id === meeting.buildingId)!;
    endMeeting(ctx, building, meeting.score >= passingScore(count), meeting.score);
  }
  return { ok: true };
}

/**
 * For the end of a tick. A meeting opened during it must not lag behind what the rest of the tick
 * did: a complaint's task may be gone by now, and so may the building.
 */
export function followMeeting({ state }: Ctx): void {
  const { meeting } = state;
  if (!meeting) return;
  if (!state.buildings.some(({ id }) => id === meeting.buildingId)) {
    state.meeting = null;
    return;
  }
  for (const complaint of meeting.complaints) {
    complaint.resolved ||= !state.tasks.some(({ id }) => id === complaint.taskId);
  }
}
