import { describe, expect, it } from 'vitest';
import type { GameState } from '../contracts/types.ts';
import { makeMeeting, makeSample } from '../testing/samples.ts';
import { generateDistrict } from '../town/generator.ts';
import { readState } from './readState.ts';
import { createGameStore, newCompany } from './store.ts';
import { nextCommands } from './testing.ts';

const saved = (state: GameState): GameState => JSON.parse(JSON.stringify(state));

const busy = () => saved(makeSample('busy'));

describe('a game that can be played', () => {
  it.each([
    ['a new company', () => newCompany(5)],
    ['the early sample', () => makeSample('early')],
    ['the busy sample', () => makeSample('busy')],
    ['the huge sample', () => makeSample('huge')],
    ['an open meeting', makeMeeting],
    ['a company that is over', () => ({ ...newCompany(5), phase: 'gameOver', buildings: [], cashCents: -4_000 }) satisfies GameState],
  ])('is accepted, and is the same object: %s', (_, make) => {
    const state = saved(make());
    const text = JSON.stringify(state);
    expect(readState(state)).toBe(state);
    expect(JSON.stringify(state)).toBe(text);
  });

  it('is accepted at any moment of three weeks', () => {
    const store = createGameStore(newCompany(11));
    const phases = new Set<string>();
    for (let i = 0; i < 3 * 7 * 300; i += 1) {
      const state = store.getState();
      nextCommands(state).forEach(store.send);
      store.tick();
      for (const actor of [state.player, ...state.workers]) phases.add(actor.job?.phase ?? (actor.movement ? 'back' : 'idle'));
      if (i % 11 === 0) readState(saved(state));
    }
    expect([...phases].sort()).toEqual(['back', 'idle', 'travel', 'work']);
  });

  it('may break a rule of the balance, which can change after it was saved', () => {
    const state = busy();
    state.candidates.push(...state.candidates.map((one, i) => ({ ...one, id: `candidate-${state.nextId + i}` })));
    state.nextId += 100;
    state.buildings[0]!.anger = 100;
    state.weeklyProfitCents = [1, 2, 3, 4, 5, 6];
    state.tasks[0]!.baseSeconds = 999;
    expect(() => readState(state)).not.toThrow();
  });
});

/** Every value in a tree, as the path to it. Only the first two of a list. */
function* paths(value: unknown, path: (string | number)[] = []): Generator<(string | number)[]> {
  if (path.length > 0) yield path;
  if (typeof value !== 'object' || value === null) return;
  const names = Array.isArray(value) ? [...value.keys()].slice(0, 2) : Object.keys(value);
  for (const name of names) yield* paths((value as Record<string | number, unknown>)[name], [...path, name]);
}

function put(state: unknown, path: (string | number)[], value: unknown): void {
  let at = state as Record<string | number, unknown>;
  for (const name of path.slice(0, -1)) at = at[name] as typeof at;
  if (value === undefined) delete at[path.at(-1)!];
  else at[path.at(-1)!] = value;
}

describe('a damaged game', () => {
  it('is refused with any field missing or of another type', { timeout: 60_000 }, () => {
    const full = makeMeeting();
    // The last building has a history of anger; the first has none.
    full.buildings.reverse();
    const text = JSON.stringify(full);
    const all = [...paths(JSON.parse(text))];
    // Enough to know that the walk reached the depths.
    expect(all.map((path) => path.join('.'))).toEqual(expect.arrayContaining([
      'town.districts.0.lots.1.access.x', 'buildings.0.angerLog.0.amount', 'workers.0.weekend.sat', 'workers.0.job.phase',
      'workers.1.movement.route.path.0.x', 'relapses.0.issue', 'promises.0.taskId', 'weeklyProfitCents.0',
      'proposals.0.lines.others', 'meeting.complaints.0.resolved', 'candidates.0.stars.office',
    ]));
    const accepted: string[] = [];
    for (const path of all) {
      const name = path.at(-1)!;
      // An id can be any text. A list without one of its entries may be fine.
      const wrong = typeof name === 'string' && /id$/i.test(name) ? 3 : 'x!';
      const values = typeof name === 'number' ? [{}, wrong, null] : [undefined, {}, wrong];
      for (const value of values) {
        const state = JSON.parse(text);
        put(state, path, value);
        try {
          readState(state);
          accepted.push(`${path.join('.')} = ${JSON.stringify(value)}`);
        } catch { /* As it should. */ }
      }
    }
    expect(accepted).toEqual([]);
  });

  it.each([null, undefined, 3, 'text', [], {}])('is refused when it is no game at all: %j', (value) => {
    expect(() => readState(value)).toThrow('state');
  });

  const walker = (state: GameState) => state.workers.find(({ movement, job }) => movement && job)!;
  const busyWorker = (state: GameState) => state.workers.find(({ job }) => job?.phase === 'work')!;
  const issueTask = (state: GameState) => state.tasks.find(({ kind }) => kind === 'issue')!;
  const email = (state: GameState) => state.tasks.find(({ kind }) => kind === 'email')!;

  it.each<[string, (state: GameState) => void, string]>([
    ['a negative tick', (s) => { s.tick = -1; }, 'state.tick'],
    ['half a cent', (s) => { s.cashCents = 0.5; }, 'state.cashCents'],
    ['an unknown issue', (s) => { issueTask(s).issue = 'toString' as 'fire'; }, '.issue'],
    ['four stars', (s) => { s.workers[0]!.stars.office = 4; }, '.stars.office'],
    ['a level above the last', (s) => { s.workers[0]!.speedLevel = 6; }, '.speedLevel'],
    ['a level below the first', (s) => { s.workers[0]!.accuracyLevel = 0; }, '.accuracyLevel'],
    ['vehicles nobody sells', (s) => { s.vehicleLevel = 3; }, 'vehicleLevel'],
    ['no skills', (s) => { delete (s.player as Partial<GameState['player']>).skills; }, 'state.player.skills'],
    ['a department without points', (s) => { delete (s.player.skills as Partial<GameState['player']['skills']>).maintenance; }, '.skills.maintenance'],
    ['points below zero', (s) => { s.player.skills.office = -1; }, '.skills.office'],
    ['the shape of before', (s) => { s.version = 1 as 2; }, 'state.version'],
    ['a third attempt', (s) => { busyWorker(s).job!.attempt = 3 as 2; }, '.attempt'],

    ['a town of another seed', (s) => { s.town.seed += 1; }, 'another seed'],
    ['no town', (s) => { s.town.districts = []; }, 'empty'],
    ['a district left out', (s) => { s.town.districts.shift(); }, 'numbered'],
    ['a lot away from the road', (s) => { s.town.districts[0]!.lots[3]!.access = { x: 900, y: 900 }; }, 'off the road'],
    ['roads that do not hang together', (s) => {
      // An island: two tiles of road far from everything.
      s.town.districts[0]!.roads.push({ x: 900, y: 900 }, { x: 901, y: 900 });
      s.player = { ...s.player, pos: { x: 900, y: 900 }, movement: null, job: null };
      for (const task of s.tasks) if (task.assignee === 'player') task.assignee = null;
    }, 'player is off the road'],

    ['two buildings with one id', (s) => { s.buildings[1]!.id = s.buildings[0]!.id; }, 'two things'],
    ['two workers with one id', (s) => { s.workers.push(structuredClone(s.workers[0]!)); }, 'two things'],
    ['an id that will be given again', (s) => { s.nextId = 1; }, 'not below'],
    ['the next id already in use', (s) => { s.nextId = Number(/\d+$/.exec(s.buildings[0]!.id)![0]); }, 'not below'],

    ['a shop on a building lot', (s) => { s.shops[0]!.lotId = s.town.districts[0]!.lots.find(({ kind }) => kind === 'building')!.id; }, 'shop lot'],
    ['a building nowhere', (s) => { s.buildings[0]!.lotId = 'lot-nowhere'; }, 'building lot'],
    ['a proposal for a shop lot', (s) => { s.proposals[0]!.lotId = s.shops[0]!.lotId; }, 'building lot'],
    ['two buildings on one lot', (s) => { s.buildings[1]!.lotId = s.buildings[0]!.lotId; }, 'taken twice'],
    ['a request for a lot with a building', (s) => { s.proposals[0]!.lotId = s.buildings[0]!.lotId; }, 'taken twice'],
    ['a running game without a shop', (s) => { s.shops = []; }, 'without a shop'],

    ['an issue without a type', (s) => { issueTask(s).issue = null; }, 'wrong issue'],
    ['an email about a fire', (s) => { email(s).issue = 'fire'; }, 'wrong issue'],
    ['an email about a proposal', (s) => { email(s).proposalId = s.proposals[0]!.id; }, 'wrong proposal'],
    ['a task for a proposal that is gone', (s) => { s.proposals = s.proposals.filter(({ status }) => status === 'sent'); }, 'no proposal'],
    ['a task for a building that is gone', (s) => { email(s).buildingId = 'building-0'; }, 'no building'],
    ['a task without a building', (s) => { email(s).buildingId = null; }, 'no building'],
    ['a proposal prepared at a building', (s) => { s.tasks.find(({ kind }) => kind === 'proposal')!.place = 'site'; }, 'no building'],
    ['a task that waits for one that is gone', (s) => { email(s).blockedBy = 'task-0'; }, 'waits for nothing'],
    ['a task that waits for itself', (s) => { email(s).blockedBy = email(s).id; }, 'waits for nothing'],
    ['a task taken by nobody', (s) => { s.tasks.find(({ assignee }) => !assignee)!.assignee = 'worker-0'; }, 'nobody is on'],
    ['a task taken by someone idle', (s) => { walker(s).job = null; }, 'nobody is on'],

    ['a player with another id', (s) => {
      for (const task of s.tasks) if (task.assignee === 'player') task.assignee = 'player-0';
      s.player.id = 'player-0';
    }, 'another name'],
    ['someone off the road', (s) => { s.workers[0]!.pos = { x: 900, y: 900 }; }, 'off the road'],
    ['a job that no longer exists', (s) => { s.tasks = s.tasks.filter(({ id }) => id !== busyWorker(s).job!.taskId); }, 'task of nobody'],
    ['work on the way', (s) => { walker(s).job!.phase = 'work'; }, 'walks and works'],
    ['a trip without a route', (s) => { busyWorker(s).job!.phase = 'travel'; }, 'walks and works'],
    ['an empty route', (s) => { walker(s).movement!.route.path = []; }, 'nowhere'],
    ['a route through the gardens', (s) => { walker(s).movement!.route.path[1] = { x: 900, y: 900 }; }, 'off the road'],
    ['a route of another length', (s) => { walker(s).movement!.route.distance += 1; }, 'another distance'],
    ['a teleport after the end', (s) => { const { route } = walker(s).movement!; route.teleportAfter = route.path.length - 1; }, 'teleports'],

    ['a sent proposal without an answer', (s) => { s.proposals.push({ ...s.proposals[0]!, id: 'proposal-1', status: 'sent', answerTick: null, lotId: freeLot(s) }); }, 'wrong answer'],
    ['an open proposal with an answer', (s) => { s.proposals.find(({ status }) => status === 'open')!.answerTick = s.tick + 9; }, 'wrong answer'],
    ['a relapse nowhere', (s) => { s.relapses = [{ buildingId: 'building-0', issue: 'fire', dueTick: s.tick + 9 }]; }, 'relapse'],
    ['a promise nowhere', (s) => { s.promises = [{ buildingId: 'building-0', taskId: email(s).id, dueTick: s.tick + 9 }]; }, 'promise'],
    ['a promise about nothing', (s) => { s.promises = [{ buildingId: s.buildings[0]!.id, taskId: 'task-0', dueTick: s.tick + 9 }]; }, 'promise'],
  ])('is refused: %s', (_, damage, message) => {
    const state = busy();
    damage(state);
    expect(() => readState(state)).toThrow(message);
  });

  it('is refused when its meeting cannot go on', () => {
    const nowhere = saved(makeMeeting());
    nowhere.meeting!.buildingId = 'building-0';
    expect(() => readState(nowhere)).toThrow('meeting has no building');
    const finished = saved(makeMeeting());
    finished.meeting!.current = finished.meeting!.complaints.length;
    expect(() => readState(finished)).toThrow('no complaint left');
  });

  it('is refused when districts were opened out of order', () => {
    const state = busy();
    state.town.districts.push(generateDistrict(state.seed, state.town.districts.length + 1));
    expect(() => readState(state)).toThrow('numbered');
  });
});

function freeLot(state: GameState): string {
  const taken = new Set([...state.buildings, ...state.proposals].map(({ lotId }) => lotId));
  return state.town.districts.flatMap(({ lots }) => lots).find(({ id, kind }) => kind === 'building' && !taken.has(id))!.id;
}
