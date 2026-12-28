import { describe, expect, it } from 'vitest';
import type {
  Building, District, GameState, Meeting, Route, Task, Worker,
} from '../contracts/types.ts';
import { addBuilding, addTask, createBaseState } from '../engine/helpers.ts';
import { generateDistrict } from '../town/generator.ts';
import { checkState } from './check.ts';
import { makeWorker } from './make.ts';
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
const byId = (s: GameState, id: string | null) => task(s, (t) => t.id === id);
const cut = (s: GameState) => task(s, (t) => t.blockedBy && byId(s, t.blockedBy).kind === 'bill');
const water = (s: GameState) => task(s, (t) => t.issue === 'waterFailure' && t.blockedBy);
const meetingTask = (s: GameState) => task(s, (t) => t.kind === 'meeting');
const worksAt = (s: GameState, place: Task['place']) =>
  s.workers.find((w) => w.job?.phase === 'work' && byId(s, w.job.taskId).place === place)!;
const elsewhere = (s: GameState) => s.town.districts[0]!.roads.find((r) => r.x === 0 && r.y === 0)!;
const hop = (s: GameState) => jumper(s).movement!.route;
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
  // Where people are and go.
  ['working at the wrong building', /is not where/, (s) => { worksAt(s, 'site').pos = { ...elsewhere(s) }; }],
  ['office work away from a shop', /is not where/, (s) => { worksAt(s, 'shop').pos = { ...elsewhere(s) }; }],
  ['route to the wrong place', /does not end at/, (s) => {
    const r = route(s);
    r.path.pop();
    r.distance -= 1;
  }],
  ['walk back that misses the shops', /does not end at a shop/, (s) => {
    const r = s.workers.find((w) => w.movement && !w.job)!.movement!.route;
    r.path.pop();
    r.distance -= 1;
  }],
  ['traveller who moved off the start', /not at the start/, (s) => { s.player.pos = { ...route(s).path[1]! }; }],
  ['travel job ahead of its movement', /job counts/, (s) => { s.player.job!.elapsedTicks -= 1; }],
  ['travel job of another length', /job counts/, (s) => { s.player.job!.totalTicks += 1; }],
  // Blocked tasks.
  ['cycle of blockers', /cycle/, (s) => { byId(s, water(s).blockedBy).blockedBy = water(s).id; }],
  ['blocked email', /only an outage can be blocked/, (s) => { free(s).blockedBy = cut(s).blockedBy; }],
  ['outage blocked by an email', /cannot block/, (s) => {
    byId(s, cut(s).blockedBy).kind = 'email';
  }],
  ['outage blocked by a service bill', /cannot block/, (s) => { byId(s, cut(s).blockedBy).utility = null; }],
  ['power cut blocked by the water bill', /cannot block/, (s) => { byId(s, cut(s).blockedBy).utility = 'water'; }],
  ['power failure blocking a power failure', /cannot block/, (s) => { water(s).issue = 'powerFailure'; }],
  ['water cut by a power bill without a pump', /cannot block a waterFailure/, (s) => {
    s.tasks.push({ ...cut(s), id: 'task-9000', issue: 'waterFailure' });
    s.nextId = 9001;
  }],
  // Meetings.
  ['two meetings for a building', /two meeting tasks/, (s) => {
    s.tasks.push({ ...meetingTask(s), id: 'task-9000' });
    s.nextId = 9001;
  }],
  ['missed meeting', /past its deadline/, (s) => { meetingTask(s).dueTick = s.tick - 1; }],
  ['anger 100 without a meeting', /anger 100 but no meeting/, (s) => { s.tasks = s.tasks.filter((t) => t.kind !== 'meeting'); }],
  ['meeting below anger 100', /meeting but anger 99/, (s) => {
    s.buildings.find((b) => b.id === meetingTask(s).buildingId)!.anger = 99;
  }],
  // Things that should already be gone.
  ['four open requests', /4 open proposals/, (s) => {
    for (let i = 0; i < 3; i += 1) s.proposals.push({ ...open(s), id: `proposal-900${i}` });
  }],
  ['expired request', /expired/, (s) => { open(s).expiresTick = s.tick - 1; }],
  ['unanswered proposal', /answer was due/, (s) => { sent(s).answerTick = s.tick - 1; }],
  ['promise past due', /promise.*past due/, (s) => { s.promises[0]!.dueTick = s.tick - 1; }],
  ['relapse past due', /relapse.*past due/, (s) => { s.relapses[0]!.dueTick = s.tick - 1; }],
  ['duplicate promise', /promised twice/, (s) => { s.promises.push({ ...s.promises[0]! }); }],
  ['impossible relapse', /relapse.*cannot have/, (s) => {
    s.relapses[0] = { ...s.relapses[0]!, buildingId: s.buildings[0]!.id, issue: 'pumpFailure' };
  }],
  // People, money and history.
  ['absent relentless worker', /relentless/, (s) => { s.workers.find((w) => w.trait === 'relentless')!.absentToday = true; }],
  ['workers despite negative cash', /negative cash/, (s) => { s.cashCents = -1; }],
  ['seven candidates', /7 candidates/, (s) => { s.candidates.push({ ...s.candidates[0]!, id: 'candidate-9000' }); s.nextId = 9001; }],
  ['old log entry', /older than 28 days/, (s) => {
    const entry = s.buildings.find((b) => b.angerLog.length)!.angerLog[0]!;
    entry.day = Math.floor(s.tick / 300) - 29;
  }],
  ['hole in a list', /state\.tasks\[0\] is a hole/, (s) => { delete s.tasks[0]; }],
  ['no skills', /state\.player\.skills is missing/, (s) => { delete (s.player as Partial<GameState['player']>).skills; }],
  ['a department without points', /player: office points/, (s) => { delete (s.player.skills as Partial<GameState['player']['skills']>).office; }],
  ['points below zero', /player: cleaning points/, (s) => { s.player.skills.cleaning = -1; }],
  ['unknown task kind', /unknown kind "chore"/, (s) => { free(s).kind = 'chore' as never; }],
  ['unknown issue', /unknown issue "flood"/, (s) => { task(s, (t) => t.issue).issue = 'flood' as never; }],
  ['unknown size', /unknown size "XL"/, (s) => { s.buildings[0]!.size = 'XL' as never; }],
  ['unknown relapse issue', /relapse: unknown issue "flood"/, (s) => { s.relapses[0]!.issue = 'flood' as never; }],
  ...['shops', 'buildings', 'tasks', 'workers', 'candidates', 'proposals', 'weeklyProfitCents', 'relapses',
    'promises', 'player', 'town'].map((name): Case =>
    [`no ${name}`, new RegExp(`state\\.${name}\\S* is missing`), (s) => { delete loose(s)[name]; }]),
  ['no roads', /roads is missing/, (s) => { delete (s.town.districts[0] as Partial<District>).roads; }],
  ['no anger log', /angerLog is missing/, (s) => { delete (s.buildings[0] as Partial<Building>).angerLog; }],
  ['no features', /features is missing/, (s) => { delete (s.buildings[0] as Partial<Building>).features; }],
  ['no departments', /departments is missing/, (s) => { delete (s.workers[0] as Partial<Worker>).departments; }],
  ['no path', /path is missing/, (s) => { delete (route(s) as Partial<Route>).path; }],
  // Each id list, and the limit of nextId.
  ...([
    ['shop', (s: GameState) => s.shops[0]!], ['building', (s: GameState) => s.buildings[0]!],
    ['task', (s: GameState) => s.tasks[0]!], ['worker', (s: GameState) => s.workers[0]!],
    ['candidate', (s: GameState) => s.candidates[0]!], ['proposal', (s: GameState) => s.proposals[0]!],
  ] as const).flatMap(([name, pick]): Case[] => [
    [`${name} with the player's id`, /duplicate id "player"/, (s) => { pick(s).id = 'player'; }],
    [`${name} with a lot id`, /duplicate id "lot-0-0"/, (s) => { pick(s).id = 'lot-0-0'; }],
    [`${name} id equal to nextId`, /is not below nextId/, (s) => { pick(s).id = `${name}-${s.nextId}`; }],
  ]),
  // Fractions, and both sides of each range.
  ['fractional tick', /tick is /, (s) => { s.tick += 0.5; }],
  ['fractional created tick', /createdTick/, (s) => { free(s).createdTick += 0.5; }],
  ['negative created tick', /createdTick -1/, (s) => { free(s).createdTick = -1; }],
  ['fractional due tick', /dueTick/, (s) => { free(s).dueTick += 0.5; }],
  ['fractional expiry', /expiresTick/, (s) => { open(s).expiresTick += 0.5; }],
  ['fractional promise tick', /promise.*dueTick/, (s) => { s.promises[0]!.dueTick += 0.5; }],
  ['fractional relapse tick', /relapse.*dueTick/, (s) => { s.relapses[0]!.dueTick += 0.5; }],
  ['fractional fee', /weeklyFeeCents/, (s) => { s.buildings[0]!.weeklyFeeCents += 0.5; }],
  ['fractional profit', /weeklyProfitCents/, (s) => { s.weeklyProfitCents[0] = 0.5; }],
  ['fractional overtime', /overtimeCents/, (s) => { s.overtimeCents = 0.5; }],
  ['negative commission', /weekCommissionCents/, (s) => { s.weekCommissionCents = -1; }],
  ['fractional line', /lines/, (s) => { open(s).lines.others += 0.5; }],
  ['fractional suggestion', /lines/, (s) => { open(s).suggested.others += 0.5; }],
  ['reputation too high', /reputation is 101/, (s) => { s.reputation = 101; }],
  ['negative anger', /anger is -1/, (s) => { s.buildings[0]!.anger = -1; }],
  ['negative vehicle level', /vehicleLevel/, (s) => { s.vehicleLevel = -1; }],
  ['negative stars', /stars/, (s) => { s.workers[0]!.stars = { office: -1, cleaning: 2, maintenance: 2 }; }],
  ['four stars in one', /stars 4\/0\/0/, (s) => { s.workers[0]!.stars = { office: 4, cleaning: 0, maintenance: 0 }; }],
  ['six stars in all', /stars/, (s) => { s.workers[0]!.stars = { office: 2, cleaning: 2, maintenance: 2 }; }],
  ['speed too low', /speedLevel/, (s) => { s.workers[0]!.speedLevel = 0; }],
  ['accuracy too high', /accuracyLevel/, (s) => { s.workers[0]!.accuracyLevel = 6; }],
  ['negative teleport', /teleportAfter/, (s) => { hop(s).teleportAfter = -1; }],
  ['negative elapsed', /elapsedTicks/, (s) => { s.player.movement!.elapsedTicks = -1; }],
  ['attempt zero', /attempt 0/, (s) => { busyWorker(s).job!.attempt = 0 as never; }],
  ['log amount zero', /angerLog/, (s) => { s.buildings.find((b) => b.angerLog.length)!.angerLog[0]!.amount = 0; }],
  ['fractional name', /nameIndex/, (s) => { s.buildings[0]!.nameIndex = 0.5; }],
  ['duplicated feature', /features/, (s) => { pumped(s).features.push('pump'); }],
  // Each end of a teleport, and two tasks for one request.
  ['teleport from the road', /does not leave from a shop/, (s) => { hop(s).teleportAfter! -= 1; }],
  ['teleport to the road', /does not arrive at a shop/, (s) => { hop(s).teleportAfter! += 1; }],
  ['two tasks for a request', /open but has 2 task/, (s) => {
    s.tasks.push({ ...task(s, (t) => t.kind === 'proposal'), id: 'task-9000' });
    s.nextId = 9001;
  }],
  ['issue without its type', /a issue has issue type null/, (s) => { task(s, (t) => t.issue === 'deadLight').issue = null; }],
  // The town and how a company ends.
  ['town of another seed', /town has seed/, (s) => { s.town.seed += 1; }],
  ['districts out of order', /district 0 is numbered 1/, (s) => { s.town.districts[0]!.index = 1; }],
  ['running with nothing left', /should be over/, (s) => { s.buildings = []; s.cashCents = 0; }],
  ['over with a building', /is over with/, (s) => { s.phase = 'gameOver'; s.cashCents = 0; }],
  ['over with money', /is over with/, (s) => { s.phase = 'gameOver'; s.buildings = []; s.cashCents = 1; }],
  ['choosing a shop with an old company', /choosing a shop/, (s) => { s.phase = 'choosingShop'; }],
  ['a district that is not the seed’s own', /district 0 is not the one of the seed/, (s) => {
    s.town.districts[0]!.roads.pop();
  }],
];

const meetingCases: Case[] = [
  ['meeting building', /meeting.*no building "gone"/, (s) => { s.meeting!.buildingId = 'gone'; }],
  ['unresolved complaint without task', /unresolved/, (s) => { s.meeting!.complaints.find((c) => !c.resolved)!.taskId = 'gone'; }],
  ['resolved complaint with open task', /marked resolved/, (s) => { s.meeting!.complaints.find((c) => !c.resolved)!.resolved = true; }],
  ['same owner twice', /owner/, (s) => { s.meeting!.complaints[1]!.owner = s.meeting!.complaints[0]!.owner; }],
  ['current complaint', /current/, (s) => { s.meeting!.current = 3; }],
  ['no complaints', /0 complaints/, (s) => { s.meeting!.complaints = []; }],
  ['four complaints', /4 complaints/, (s) => {
    s.meeting!.complaints.push({ ...s.meeting!.complaints[0]!, owner: 'cardoso' });
  }],
  ['complaint about another building', /unresolved/, (s) => {
    const other = task(s, (t) => t.buildingId !== s.meeting!.buildingId && t.buildingId);
    s.meeting!.complaints.find((c) => !c.resolved)!.taskId = other.id;
  }],
  ['negative current complaint', /current complaint -1/, (s) => { s.meeting!.current = -1; }],
  ['open meeting below anger 100', /meeting but anger 99/, (s) => {
    s.buildings.find((b) => b.id === s.meeting!.buildingId)!.anger = 99;
  }],
  ['no complaint list', /complaints is missing/, (s) => { delete (s.meeting as Partial<Meeting>).complaints; }],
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

  /** States a real game can be in, which must pass. */
  const allowed: [rule: string, make: (s: GameState) => void][] = [
    ['an absent worker finishing a task', (s) => {
      s.workers.find((w) => w.job && w.trait !== 'relentless')!.absentToday = true;
    }],
    ['a water failure that was there before the power cut', (s) => { water(s).blockedBy = null; }],
    ['a power bill cutting the water too, with a pump', (s) => {
      const outage = water(s);
      const power = byId(s, outage.blockedBy);
      const bill: Task = { ...byId(s, cut(s).blockedBy), id: 'task-9000', buildingId: outage.buildingId, assignee: null };
      s.tasks.push(bill);
      s.nextId = 9001;
      power.blockedBy = bill.id;
      outage.blockedBy = bill.id;
    }],
    ['things due on this very tick', (s) => {
      open(s).expiresTick = s.tick;
      sent(s).answerTick = s.tick;
      s.promises[0]!.dueTick = s.tick;
      s.relapses[0]!.dueTick = s.tick;
      meetingTask(s).dueTick = s.tick;
    }],
    ['a log entry 28 days old', (s) => {
      s.buildings.find((b) => b.angerLog.length)!.angerLog[0]!.day = Math.floor(s.tick / 300) - 28;
    }],
    ['negative cash once everyone has quit', (s) => {
      s.cashCents = -1;
      for (const t of s.tasks) if (t.assignee !== 'player') t.assignee = null;
      s.workers = [];
    }],
  ];
  it.each(allowed)('allows %s', (_, change) => {
    const state = structuredClone(busy);
    change(state);
    expect(() => checkState(state)).not.toThrow();
  });

  /** A running company that has lost every building. */
  function emptied(cashCents: number): GameState {
    const state = createBaseState(1);
    const shop = state.town.districts[0]!.lots.find((lot) => lot.kind === 'shop')!;
    state.shops.push({ id: 'shop-0', lotId: shop.id });
    state.buildings = [];
    state.phase = 'running';
    state.cashCents = cashCents;
    return state;
  }

  it.each<[string, () => GameState]>([
    ['a new company', () => createBaseState(1)],
    ['no building but a cent left', () => emptied(1)],
    ['no building and no money while paused, before the tick that ends it', () => ({ ...emptied(0), paused: true })],
    ['a game that is over', () => ({ ...emptied(-1), phase: 'gameOver' })],
  ])('allows %s', (_, make) => {
    expect(() => checkState(make())).not.toThrow();
  });

  /** Each a single thing an old company could leave behind in a new one, or a part it would lack. */
  const leftovers: [field: string, leave: (s: GameState) => void][] = [
    ['cashCents', (s) => { s.cashCents = -1; }],
    ['rng', (s) => { s.rng += 1; }],
    ['tick', (s) => { s.tick = 1; }],
    ['nextId', (s) => { s.nextId += 1; }],
    ['paused', (s) => { s.paused = true; }],
    ['town', (s) => { s.town.districts.push(generateDistrict(s.seed, 1)); }],
    ['shops', (s) => { s.shops.push({ id: 'shop-0', lotId: 'lot-0-0' }); }],
    ['buildings', (s) => { s.buildings = []; }],
    ['buildings', (s) => {
      const lots = s.town.districts[0]!.lots.filter((lot) => lot.kind === 'building' && lot.id !== s.buildings[0]!.lotId);
      for (let i = 0; i < 5; i += 1) {
        addBuilding({ state: s, emit: () => {} }, { lotId: lots[i]!.id, size: 'S', weeklyFeeCents: 11_500 });
      }
    }],
    ['tasks', (s) => {
      const spec = { kind: 'cleaning', buildingId: s.buildings[0]!.id, baseSeconds: 10, dueTick: 900 } as const;
      addTask({ state: s, emit: () => {} }, spec);
    }],
    ['player', (s) => { s.player.pos = { ...s.town.districts[0]!.roads[0]! }; }],
    ['workers', (s) => { s.workers.push(makeWorker({ id: 'worker-0', pos: { ...s.player.pos } })); }],
    ['candidates', (s) => { s.candidates = structuredClone(busy.candidates.slice(0, 1)); }],
    ['proposals', (s) => { s.proposals = structuredClone(busy.proposals.slice(0, 1)); }],
    ['reputation', (s) => { s.reputation = 65; }],
    ['vehicleLevel', (s) => { s.vehicleLevel = 1; }],
    ['autoPricePercent', (s) => { s.autoPricePercent = 90; }],
    ['overtimeCents', (s) => { s.overtimeCents = 2_700; }],
    ['weekCommissionCents', (s) => { s.weekCommissionCents = 8_000; }],
    ['weeklyProfitCents', (s) => { s.weeklyProfitCents = [1_000]; }],
    ['relapses', (s) => { s.relapses = structuredClone(busy.relapses.slice(0, 1)); }],
    ['promises', (s) => { s.promises = structuredClone(busy.promises.slice(0, 1)); }],
    ['meeting', (s) => { s.meeting = { buildingId: s.buildings[0]!.id, complaints: [], current: 0, score: 0 }; }],
  ];
  it.each(leftovers)('catches a shop-choosing company whose %s is not new', (field, leave) => {
    const state = createBaseState(1, 123_400);
    expect(() => checkState(state)).not.toThrow();
    leave(state);
    expect(() => checkState(state)).toThrow(new RegExp(`choosing a shop: ${field} is not`));
  });

  it('lets a shop-choosing company keep what the player learnt before the sale', () => {
    const state = createBaseState(1, 123_400);
    state.player.skills = { office: 12, cleaning: 700, maintenance: 0 };
    expect(() => checkState(state)).not.toThrow();
  });

  it('lists every problem at once', () => {
    const state = structuredClone(busy);
    state.reputation = 200;
    state.vehicleLevel = 9;
    expect(() => checkState(state)).toThrow(/reputation[\s\S]*vehicleLevel/);
  });
});
