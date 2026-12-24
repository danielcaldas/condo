import { describe, expect, it } from 'vitest';
import type { Command, EngineModule } from '../../contracts/api.ts';
import type {
  AngerEntry, Building, Complaint, MeetingResponse, OwnerId,
} from '../../contracts/types.ts';
import { game as town } from '../core/fixture.ts';
import { loseBuilding } from '../helpers.ts';
import { possibleScore, troubleModule } from './index.ts';
import { addBuildings, fakeTask, game } from './testkit.ts';

/** The table of spec section 8, typed by hand: apologise, evidence (problem fixed), promise, blame. */
const SPEC: Record<OwnerId, Record<MeetingResponse, number>> = {
  amelia: { apologise: 2, evidence: 1, promise: 1, blame: -1 },
  fonseca: { apologise: 0, evidence: 2, promise: 1, blame: -1 },
  vasconcelos: { apologise: -1, evidence: 1, promise: 2, blame: 0 },
  cardoso: { apologise: 1, evidence: 0, promise: -1, blame: 2 },
};
const OWNERS = Object.keys(SPEC) as OwnerId[];
const RESPONSES: MeetingResponse[] = ['apologise', 'evidence', 'promise', 'blame'];

const best = ({ owner, resolved }: Complaint): MeetingResponse => {
  const value = (response: MeetingResponse) => (response === 'evidence' && !resolved ? -1 : SPEC[owner][response]);
  return RESPONSES.reduce((top, next) => (value(next) > value(top) ? next : top));
};

const answer = (response: MeetingResponse): Command => ({ type: 'answerComplaint', response });
const logged = (taskId: string, amount: number, day = 0): AngerEntry => (
  { day, taskId, kind: 'email', issue: null, amount }
);

type Play = ReturnType<typeof game>;

/** A building at 100 with its meeting task, and whatever its log says. */
function called(play: Play, log: AngerEntry[] = []): { building: Building; meetingId: string } {
  const [building] = addBuildings(play.state, 1, 'S');
  building!.anger = 100;
  building!.angerLog = log;
  const { id } = fakeTask(play.state, { kind: 'meeting', buildingId: building!.id, baseSeconds: 0 });
  return { building: building!, meetingId: id };
}

/** An open meeting about one complaint per entry: true means the problem is fixed. */
function meet(fixed: boolean[], seed = 1) {
  const play = game(seed);
  const [building] = addBuildings(play.state, 1, 'S');
  building!.anger = 100;
  building!.angerLog = fixed.map((done, i) => {
    const taskId = done ? `gone-${i + 1}` : fakeTask(play.state, { kind: 'email', buildingId: building!.id }).id;
    return logged(taskId, 9 - i);
  });
  const { id } = fakeTask(play.state, { kind: 'meeting', buildingId: building!.id, baseSeconds: 0 });
  const events = play.complete(id);
  return { play, building: building!, events };
}

/** An open meeting set up by hand, to choose the owners. */
function seated(owners: OwnerId[], fixed: boolean) {
  const play = game();
  const [building] = addBuildings(play.state, 1, 'S');
  building!.anger = 100;
  const complaints = owners.map((owner): Complaint => {
    const taskId = fixed ? 'gone' : fakeTask(play.state, { kind: 'email', buildingId: building!.id }).id;
    return { taskId, kind: 'email', issue: null, owner, resolved: fixed };
  });
  play.state.meeting = { buildingId: building!.id, complaints, current: 0, score: 0 };
  return { play, building: building! };
}

describe('opening the meeting', () => {
  it('takes the three tasks that added most, the older one on a tie', () => {
    const play = game();
    const open = fakeTask(play.state, { kind: 'issue', issue: 'fire' });
    const { building, meetingId } = called(play, [
      logged('task-10', 8), logged('task-30', 4, 1),
      { day: 1, taskId: open.id, kind: 'issue', issue: 'fire', amount: 15 },
      logged('task-9', 8), logged('task-30', 4, 2), logged('task-30', 4, 3), logged('task-2', 3),
    ]);
    open.buildingId = building.id;
    play.complete(meetingId);
    expect(play.state.meeting).toMatchObject({ buildingId: building.id, current: 0, score: 0 });
    const complaints = play.state.meeting!.complaints.map(({ owner, ...rest }) => rest);
    // Sums: 15, then task-30 with 12, then task-9 and task-10 with 8 each.
    expect(complaints).toEqual([
      { taskId: open.id, kind: 'issue', issue: 'fire', resolved: false },
      { taskId: 'task-30', kind: 'email', issue: null, resolved: true },
      { taskId: 'task-9', kind: 'email', issue: null, resolved: true },
    ]);
    expect(new Set(play.state.meeting!.complaints.map(({ owner }) => owner)).size).toBe(3);
  });

  it.each([1, 2])('seats %i owner(s) for a log about that many tasks', (count) => {
    const { play } = meet(Array<boolean>(count).fill(true));
    expect(play.state.meeting!.complaints).toHaveLength(count);
  });

  it('is won at once with an empty log', () => {
    const play = game();
    const { building, meetingId } = called(play);
    const events = play.complete(meetingId);
    expect(events).toContainEqual({ type: 'meetingEnded', buildingId: building.id, won: true, score: 0 });
    expect(play.state.meeting).toBeNull();
    expect(building.anger).toBe(40);
  });

  it('seats different owners at random', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed += 1) {
      const owners = meet([true, true, true], seed).play.state.meeting!.complaints.map(({ owner }) => owner);
      expect(new Set(owners).size).toBe(3);
      seen.add(owners.join());
    }
    // All 4 x 3 x 2 ways to seat them.
    expect(seen.size).toBe(24);
  });

  it('never seats Fonseca alone with an open problem, the one set that cannot pass', () => {
    const seatedFor = (fixed: boolean) => new Set(Array.from(
      { length: 100 }, (_, i) => meet([fixed], i + 1).play.state.meeting!.complaints[0]!.owner,
    ));
    expect([...seatedFor(false)].sort()).toEqual(['amelia', 'cardoso', 'vasconcelos']);
    expect([...seatedFor(true)].sort()).toEqual(['amelia', 'cardoso', 'fonseca', 'vasconcelos']);
  });

  const mixes = [1, 2, 3].flatMap((count) => Array.from(
    { length: 2 ** count }, (_, bits) => Array.from({ length: count }, (__, i) => (bits >> i & 1) === 1),
  ));

  it.each(mixes.map((mix) => [mix.map((done) => (done ? 'fixed' : 'open')).join(', '), mix]))(
    'can be passed with complaints %s', (_name, mix) => {
      for (let seed = 1; seed <= 40; seed += 1) {
        const { play, building } = meet(mix, seed);
        const { complaints } = play.state.meeting!;
        expect(possibleScore(complaints)).toBeGreaterThanOrEqual(mix.length + 1);
        const events = play.send(...complaints.map((complaint) => answer(best(complaint))));
        expect(events).toContainEqual(expect.objectContaining({ type: 'meetingEnded', won: true }));
        expect(play.state.buildings).toContain(building);
      }
    },
  );
});

describe('possibleScore', () => {
  const complaint = (owner: OwnerId, resolved: boolean): Complaint => (
    { taskId: 'x', kind: 'email', issue: null, owner, resolved }
  );

  it('adds the best answer of each complaint', () => {
    expect(possibleScore([complaint('fonseca', false)])).toBe(1);
    expect(possibleScore([complaint('fonseca', true)])).toBe(2);
    expect(possibleScore([complaint('amelia', false), complaint('fonseca', false), complaint('cardoso', true)]))
      .toBe(5);
    expect(possibleScore([])).toBe(0);
  });
});

describe('answering', () => {
  const pairs = OWNERS.flatMap((owner) => RESPONSES.map((response) => [owner, response] as const));

  it.each(pairs)('scores %s answered with %s about a fixed problem', (owner, response) => {
    const { play } = seated([owner, owner === 'amelia' ? 'fonseca' : 'amelia'], true);
    play.send(answer(response));
    expect(play.state.meeting).toMatchObject({ current: 1, score: SPEC[owner][response] });
  });

  it.each(pairs)('scores %s answered with %s about an open problem', (owner, response) => {
    const { play } = seated([owner, owner === 'amelia' ? 'fonseca' : 'amelia'], false);
    play.send(answer(response));
    expect(play.state.meeting!.score).toBe(response === 'evidence' ? -1 : SPEC[owner][response]);
  });

  it('scores a timeout as -1', () => {
    const { play } = seated(['amelia', 'fonseca'], true);
    play.send({ type: 'meetingTimeout' });
    expect(play.state.meeting).toMatchObject({ current: 1, score: -1 });
  });

  it('keeps the clock stopped until the last answer', () => {
    const { play } = seated(['amelia', 'fonseca'], true);
    play.send(answer('apologise'));
    play.send();
    expect(play.state.tick).toBe(0);
    play.send(answer('evidence'));
    expect(play.state.tick).toBe(1);
  });

  it('rejects a response that does not exist, and changes nothing', () => {
    const { play } = seated(['amelia'], true);
    const before = structuredClone(play.state);
    const events = play.send(answer('cry' as MeetingResponse));
    expect(events).toEqual([{ type: 'commandRejected', command: 'answerComplaint', reason: 'invalidValue' }]);
    expect(play.state).toEqual(before);
  });

  it('rejects answers when there is no meeting', () => {
    const play = game();
    expect(play.send({ type: 'meetingTimeout' }))
      .toContainEqual({ type: 'commandRejected', command: 'meetingTimeout', reason: 'notNow' });
  });

  // Amelia: apologise 2, promise 1, blame -1. Fonseca: evidence 2. Vasconcelos: promise 2, blame 0.
  const endings: [string, OwnerId[], MeetingResponse[], boolean, number][] = [
    ['one complaint, 2 points', ['amelia'], ['apologise'], true, 2],
    ['one complaint, 1 point', ['amelia'], ['promise'], false, 1],
    ['three complaints, 4 points', ['amelia', 'fonseca', 'vasconcelos'], ['apologise', 'evidence', 'blame'], true, 4],
    ['three complaints, 3 points', ['amelia', 'fonseca', 'vasconcelos'], ['promise', 'evidence', 'blame'], false, 3],
  ];

  it.each(endings)('ends with %s', (_name, owners, responses, won, score) => {
    const { play, building } = seated(owners, true);
    const open = fakeTask(play.state, { kind: 'bill', buildingId: building.id });
    const events = play.send(...responses.map(answer));
    expect(play.state.meeting).toBeNull();
    const ending = events.filter(({ type }) => type === 'meetingEnded' || type === 'buildingLost');
    const ended = { type: 'meetingEnded', buildingId: building.id, won, score };
    if (won) {
      expect(ending).toEqual([ended]);
      expect(building.anger).toBe(40);
      expect(play.state.tasks).toContain(open);
      expect(play.state.reputation).toBe(50);
    } else {
      expect(ending).toEqual([{ type: 'buildingLost', buildingId: building.id }, ended]);
      expect(play.state.buildings).toEqual([]);
      expect(play.state.tasks).toEqual([]);
      expect(play.state.reputation).toBe(35);
    }
  });
});

it('keeps the anger log after a won meeting', () => {
  const { play, building } = meet([false, true]);
  const log = structuredClone(building.angerLog);
  play.send(...play.state.meeting!.complaints.map((complaint) => answer(best(complaint))));
  expect(play.state.meeting).toBeNull();
  expect(log).toHaveLength(2);
  expect(building.angerLog).toEqual(log);
});

describe('a meeting opened in the middle of a tick', () => {
  /** Finishes the queued tasks during the tick, as core does when people arrive or finish work. */
  function busy() {
    const queue: string[] = [];
    const module: EngineModule = {
      id: 'core',
      tick(ctx) {
        for (const id of queue.splice(0)) {
          const task = ctx.state.tasks.find((entry) => entry.id === id);
          if (task) ctx.completeTask(task, 'player');
        }
      },
    };
    return { queue, play: game(1, [module]) };
  }

  it('sees a complaint fixed later in that tick', () => {
    const { queue, play } = busy();
    const { building, meetingId } = called(play);
    const email = fakeTask(play.state, { kind: 'email', buildingId: building.id });
    building.angerLog = [logged(email.id, 3)];
    queue.push(meetingId, email.id);
    play.send();
    expect(play.state.meeting!.complaints).toEqual([expect.objectContaining({ taskId: email.id, resolved: true })]);
  });

  it('stays the only one when the day turns in that tick', () => {
    const { queue, play } = busy();
    const { building, meetingId } = called(play, [logged('gone', 3)]);
    fakeTask(play.state, { kind: 'email', buildingId: building.id, dueTick: 0 });
    queue.push(meetingId);
    const events = play.startDay(1);
    expect(play.state.meeting?.buildingId).toBe(building.id);
    expect(events).not.toContainEqual({ type: 'meetingCalled', buildingId: building.id });
    expect(play.state.tasks.filter(({ kind }) => kind === 'meeting')).toEqual([]);
  });

  it('does not cool the building when the day turns in that tick', () => {
    const { queue, play } = busy();
    const { building, meetingId } = called(play, [logged('gone', 3)]);
    queue.push(meetingId);
    play.startDay(1);
    expect(building.anger).toBe(100);
  });

  it('is closed if its building is lost later in that tick', () => {
    const queue: string[] = [];
    const play = game(1, [{
      id: 'core',
      tick(ctx) {
        for (const id of queue.splice(0)) {
          const task = ctx.state.tasks.find((entry) => entry.id === id)!;
          ctx.completeTask(task, 'player');
          loseBuilding(ctx, task.buildingId!);
        }
      },
    }]);
    const { meetingId } = called(play, [logged('gone', 3)]);
    queue.push(meetingId);
    play.send();
    expect(play.state.meeting).toBeNull();
    expect(play.state.buildings).toEqual([]);
  });

  it('is not opened for a building lost before trouble heard of the task', () => {
    const play = game(1, [{
      id: 'business',
      taskCompleted: (ctx, task) => loseBuilding(ctx, task.buildingId!),
    }]);
    const { meetingId } = called(play, [logged('gone', 3)]);
    const events = play.complete(meetingId);
    expect(play.state.meeting).toBeNull();
    expect(events.map(({ type }) => type)).not.toContain('meetingEnded');
  });
});

describe('getting to the meeting', () => {
  // The building `near` is 7 tiles from the player: at 5 tiles per second that is 14 ticks.
  function setOut(tick: number) {
    const play = town([troubleModule]);
    const meeting = play.task('meeting', 0, { dueTick: 900 });
    const building = play.state.buildings.find(({ id }) => id === meeting.buildingId)!;
    building.anger = 100;
    building.angerLog = [logged('gone', 3)];
    play.state.tick = tick;
    const events = [...play.start(meeting), ...play.run(20)];
    return { play, building, events };
  }

  it('counts an arrival in the due tick', () => {
    const { play, building } = setOut(900 - 13);
    expect(play.state.meeting?.buildingId).toBe(building.id);
    // The tick of the arrival ran to its end, then the clock stopped.
    expect(play.state.tick).toBe(901);
    expect(play.state.buildings).toContain(building);
  });

  it('is too late one tick after', () => {
    const { play, building, events } = setOut(900 - 12);
    expect(events).toContainEqual({ type: 'buildingLost', buildingId: building.id });
    expect(play.state.meeting).toBeNull();
    expect(play.state.player.job).toBeNull();
  });
});

describe('a missed meeting while another is open', () => {
  function twoCalled(dueOfSecond: number, before: EngineModule[] = []) {
    const play = game(1, before);
    const first = called(play, [logged('gone', 3)]);
    const second = called(play, [logged('gone', 3)]);
    play.state.tasks.find(({ id }) => id === second.meetingId)!.dueTick = dueOfSecond;
    return { play, first, second };
  }

  it('cannot happen while the clock is stopped', () => {
    const { play, first, second } = twoCalled(1);
    play.complete(first.meetingId);
    for (let i = 0; i < 5; i += 1) play.send();
    expect(play.state.tick).toBe(0);
    expect(play.state.buildings).toContain(second.building);
  });

  it('loses the other building and keeps the open meeting, if both fall in one tick', () => {
    const queue: string[] = [];
    const { play, first, second } = twoCalled(100, [{
      id: 'core',
      tick(ctx) {
        for (const id of queue.splice(0)) ctx.completeTask(ctx.state.tasks.find((task) => task.id === id)!, 'player');
      },
    }]);
    play.state.tick = 100;
    queue.push(first.meetingId);
    const events = play.send();
    expect(events).toContainEqual({ type: 'buildingLost', buildingId: second.building.id });
    expect(play.state.buildings).toEqual([first.building]);
    expect(play.state.meeting?.buildingId).toBe(first.building.id);
  });
});

it('loses both buildings in the tick two missed meetings fall due', () => {
  const play = game();
  const first = called(play, [logged('gone', 3)]);
  const second = called(play, [logged('gone', 3)]);
  for (const { meetingId } of [first, second]) play.state.tasks.find(({ id }) => id === meetingId)!.dueTick = 500;
  play.state.tick = 500;
  const events = play.send();
  expect(events.filter(({ type }) => type === 'buildingLost')).toEqual([
    { type: 'buildingLost', buildingId: first.building.id },
    { type: 'buildingLost', buildingId: second.building.id },
  ]);
  expect(play.state.buildings).toEqual([]);
});
