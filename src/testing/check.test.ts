import { describe, expect, it } from 'vitest';
import type { GameState, Task } from '../contracts/types.ts';
import { checkState } from './check.ts';
import { makeMeeting, makeSample } from './samples.ts';

const busy = makeSample('busy');
const meeting = makeMeeting();

const task = (s: GameState, test: (t: Task) => unknown) => s.tasks.find(test)!;
const free = (s: GameState) => task(s, (t) => !t.assignee && !t.blockedBy && t.kind === 'email');
const busyWorker = (s: GameState) => s.workers.find((w) => w.job?.phase === 'work')!;
const jumper = (s: GameState) => s.workers.find((w) => w.movement?.route.teleportAfter != null)!;
const route = (s: GameState) => s.player.movement!.route;
const pumped = (s: GameState) => s.buildings.find((b) => b.features.includes('pump'))!;
const sent = (s: GameState) => s.proposals.find((p) => p.status === 'sent')!;
const open = (s: GameState) => s.proposals.find((p) => p.status === 'open')!;
const loose = (s: GameState) => s as unknown as Record<string, unknown>;

type Case = [rule: string, message: RegExp, breakIt: (s: GameState) => void];

const cases: Case[] = [
  ['duplicate id', /duplicate id/, (s) => { s.tasks[1]!.id = s.tasks[0]!.id; }],
  ['id across lists', /duplicate id/, (s) => { s.workers[0]!.id = s.buildings[0]!.id; }],
  ['id ahead of nextId', /nextId/, (s) => { s.nextId = 2; }],
  ['building on no lot', /building-\S+: no lot "nowhere"/, (s) => { s.buildings[0]!.lotId = 'nowhere'; }],
  ['shop on no lot', /shop-\S+: no lot "nowhere"/, (s) => { s.shops[0]!.lotId = 'nowhere'; }],
  ['building on a shop lot', /is a shop lot/, (s) => {
    s.buildings[0]!.lotId = s.town.districts[0]!.lots.find((l) => l.kind === 'shop' && l.id !== s.shops[0]!.lotId)!.id;
  }],
  ['two on a lot', /lot \S+ is used by both/, (s) => { s.buildings[1]!.lotId = s.buildings[0]!.lotId; }],
  ['proposal on a used lot', /lot \S+ is used by both/, (s) => { open(s).lotId = s.buildings[0]!.lotId; }],
  ['missing building', /no building "gone"/, (s) => { free(s).buildingId = 'gone'; }],
  ['task without a building', /needs a building/, (s) => { free(s).buildingId = null; }],
  ['wrong department', /department/, (s) => { free(s).department = 'cleaning'; }],
  ['wrong place', /place/, (s) => { free(s).place = 'site'; }],
  ['issue type on an email', /issue type/, (s) => { free(s).issue = 'fire'; }],
  ['issue the building cannot have', /needs a pump/, (s) => {
    const t = task(s, (x) => x.issue === 'deadLight');
    t.issue = 'pumpFailure';
  }],
  ['same issue twice', /already has an open/, (s) => {
    const t = task(s, (x) => x.issue === 'deadLight');
    s.tasks.push({ ...t, id: 'task-9000' });
    s.nextId = 9001;
  }],
  ['unknown assignee', /no one with id "ghost"/, (s) => { free(s).assignee = 'ghost'; }],
  ['assignee without the job', /is assigned to \S+, whose job/, (s) => { free(s).assignee = s.workers[3]!.id; }],
  ['job without the assignee', /assignee is/, (s) => { task(s, (t) => t.id === busyWorker(s).job!.taskId).assignee = null; }],
  ['job on a missing task', /no task "gone"/, (s) => { busyWorker(s).job!.taskId = 'gone'; }],
  ['worker at a meeting', /only the player/, (s) => {
    const t = task(s, (x) => x.kind === 'meeting');
    const w = busyWorker(s);
    task(s, (x) => x.id === w.job!.taskId).assignee = null;
    w.job!.taskId = t.id;
    t.assignee = w.id;
  }],
  ['missing blocker', /blockedBy "gone"/, (s) => { free(s).blockedBy = 'gone'; }],
  ['self blocker', /blocks itself/, (s) => { const t = free(s); t.blockedBy = t.id; }],
  ['blocked task being done', /is blocked but assigned/, (s) => {
    task(s, (t) => t.id === busyWorker(s).job!.taskId).blockedBy = free(s).id;
  }],
  ['promise building', /promise.*no building "gone"/, (s) => { s.promises[0]!.buildingId = 'gone'; }],
  ['promise task', /promise.*no task "gone"/, (s) => { s.promises[0]!.taskId = 'gone'; }],
  ['promise on another building', /belongs to/, (s) => { s.promises[0]!.buildingId = s.buildings[0]!.id; }],
  ['relapse building', /relapse.*no building "gone"/, (s) => { s.relapses[0]!.buildingId = 'gone'; }],
  ['proposal task link', /no proposal "gone"/, (s) => { task(s, (t) => t.kind === 'proposal').proposalId = 'gone'; }],
  ['open proposal without a task', /open but has 0 task/, (s) => { s.tasks = s.tasks.filter((t) => t.kind !== 'proposal'); }],
  ['sent proposal with a task', /sent but has 1 task/, (s) => { task(s, (t) => t.kind === 'proposal').proposalId = sent(s).id; }],
  ['sent without answer time', /answerTick/, (s) => { sent(s).answerTick = null; }],
  ['open with answer time', /answerTick/, (s) => { open(s).answerTick = 5; }],
  ['building features', /features/, (s) => { pumped(s).features = ['elevator']; }],
  ['proposal features', /features/, (s) => { open(s).features = ['alarm']; }],
  ['route off the road', /not a road/, (s) => { route(s).path[1] = { x: -5, y: -5 }; }],
  ['route that skips', /not next to/, (s) => { route(s).path.splice(1, 1); route(s).distance -= 1; }],
  ['route distance', /distance/, (s) => { route(s).distance += 1; }],
  ['player teleporting', /player cannot teleport/, (s) => { s.player.movement = structuredClone(jumper(s).movement); }],
  ['teleport outside the path', /teleportAfter/, (s) => { jumper(s).movement!.route.teleportAfter = 999; }],
  ['teleport not between shops', /between shops/, (s) => {
    const r = jumper(s).movement!.route;
    r.teleportAfter = r.teleportAfter! - 1;
  }],
  ['movement past its end', /elapsedTicks/, (s) => { s.player.movement!.elapsedTicks = s.player.movement!.totalTicks + 1; }],
  ['job past its end', /elapsedTicks/, (s) => { busyWorker(s).job!.elapsedTicks = 1e6; }],
  ['travel job standing still', /travelling without a route/, (s) => { s.player.movement = null; }],
  ['working while moving', /working while moving/, (s) => { busyWorker(s).movement = structuredClone(s.player.movement); }],
  ['player off the road', /player.*not a road/, (s) => { s.player.pos = { x: -1, y: -1 }; }],
  ['worker off the road', /worker-\S+.*not a road/, (s) => { s.workers[0]!.pos = { x: -1, y: -1 }; }],
  ['anger', /anger/, (s) => { s.buildings[0]!.anger = 101; }],
  ['anger log from the future', /angerLog/, (s) => { s.buildings.find((b) => b.angerLog.length)!.angerLog[0]!.day = 999; }],
  ['reputation', /reputation/, (s) => { s.reputation = -1; }],
  ['fractional cash', /cashCents/, (s) => { s.cashCents = 1.5; }],
  ['negative fee', /weeklyFeeCents/, (s) => { s.buildings[0]!.weeklyFeeCents = -100; }],
  ['vehicle level', /vehicleLevel/, (s) => { s.vehicleLevel = 3; }],
  ['profit history', /weeklyProfitCents/, (s) => { s.weeklyProfitCents.push(1); }],
  ['stars', /stars/, (s) => { s.workers[0]!.stars.office = 4; }],
  ['candidate star total', /stars/, (s) => { s.candidates[0]!.stars = { office: 0, cleaning: 0, maintenance: 0 }; }],
  ['upgrade level', /speedLevel/, (s) => { s.workers[0]!.speedLevel = 6; }],
  ['accuracy level', /accuracyLevel/, (s) => { s.workers[0]!.accuracyLevel = 0; }],
  ['unqualified specialist', /specialist/, (s) => {
    const w = s.workers.find((x) => x.specialty)!;
    w.stars = { office: 1, cleaning: 1, maintenance: 1 };
  }],
  ['proposal price', /lines/, (s) => { open(s).lines.others = -1; }],
  ['task from the future', /createdTick/, (s) => { free(s).createdTick = s.tick + 1; }],
  ['running without a shop', /no shop/, (s) => { s.shops = []; }],
  ['undefined value', /state\.tasks\[0\]\.issue is undefined/, (s) => { s.tasks[0]!.issue = undefined as never; }],
  ['NaN', /state\.cashCents is NaN/, (s) => { s.cashCents = NaN; }],
  ['Infinity', /is Infinity/, (s) => { s.buildings[0]!.weeklyFeeCents = Infinity; }],
  ['Map', /not a plain object/, (s) => { loose(s).relapses = new Map(); }],
  ['utility on an email', /only a bill/, (s) => { free(s).utility = 'power'; }],
  ['proposal task with a building', /has no building/, (s) => { task(s, (t) => t.kind === 'proposal').buildingId = s.buildings[0]!.id; }],
  ['proposalId on an email', /only a proposal task/, (s) => { free(s).proposalId = open(s).id; }],
  ['blocker elsewhere', /another building/, (s) => {
    const t = free(s);
    t.blockedBy = task(s, (x) => x.buildingId && x.buildingId !== t.buildingId).id;
  }],
  ['due before created', /before createdTick/, (s) => { free(s).dueTick = free(s).createdTick - 1; }],
  ['negative work', /baseSeconds/, (s) => { free(s).baseSeconds = -1; }],
  ['third attempt', /attempt 3/, (s) => { busyWorker(s).job!.attempt = 3 as never; }],
  ['empty route', /empty route/, (s) => { route(s).path = []; }],
  ['lot away from the road', /access \S+ is not a road/, (s) => { s.town.districts[0]!.lots[10]!.access = { x: -9, y: -9 }; }],
  ['tick', /tick is -1/, (s) => { s.tick = -1; }],
  ['auto price', /autoPricePercent/, (s) => { s.autoPricePercent = -5; }],
  ['overtime', /overtimeCents/, (s) => { s.overtimeCents = -1; }],
  ['commission', /weekCommissionCents/, (s) => { s.weekCommissionCents = 0.5; }],
  ['name index', /nameIndex/, (s) => { s.buildings[0]!.nameIndex = -1; }],
  ['repeated department', /repeated department/, (s) => { s.workers[0]!.departments = ['office', 'office']; }],
];

const meetingCases: Case[] = [
  ['meeting building', /meeting.*no building "gone"/, (s) => { s.meeting!.buildingId = 'gone'; }],
  ['unresolved complaint without task', /unresolved/, (s) => { s.meeting!.complaints.find((c) => !c.resolved)!.taskId = 'gone'; }],
  ['resolved complaint with open task', /marked resolved/, (s) => { s.meeting!.complaints.find((c) => !c.resolved)!.resolved = true; }],
  ['same owner twice', /owner/, (s) => { s.meeting!.complaints[1]!.owner = s.meeting!.complaints[0]!.owner; }],
  ['current complaint', /current/, (s) => { s.meeting!.current = 3; }],
  ['no complaints', /0 complaints/, (s) => { s.meeting!.complaints = []; }],
];

describe('checkState', () => {
  it.each(cases)('catches: %s', (_, message, breakIt) => {
    const state = structuredClone(busy);
    breakIt(state);
    expect(() => checkState(state)).toThrow(message);
  });

  it.each(meetingCases)('catches: %s', (_, message, breakIt) => {
    const state = structuredClone(meeting);
    breakIt(state);
    expect(() => checkState(state)).toThrow(message);
  });

  it('lists every problem at once', () => {
    const state = structuredClone(busy);
    state.reputation = 200;
    state.vehicleLevel = 9;
    expect(() => checkState(state)).toThrow(/reputation[\s\S]*vehicleLevel/);
  });
});
