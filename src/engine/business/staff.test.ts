import { describe, expect, it } from 'vitest';
import type { Command, Ctx, GameEvent } from '../../contracts/api.ts';
import type { Department, GameState, Lot, Task, Trait } from '../../contracts/types.ts';
import { addTask, lotById } from '../helpers.ts';
import { coreModule, workModule } from '../core/index.ts';
import { staffCommand } from './staff.ts';
import { roadDistance } from '../../town/roads.ts';
import {
  addWorker, candidate, company, expectRejected, lotsOf, startDay,
} from './testing.ts';

const hire: Command = { type: 'hire', candidateId: 'candidate-test' };
const dismiss = (workerId: string): Command => ({ type: 'dismiss', workerId });
const cover = (workerId: string, departments: string[]): Command => (
  { type: 'setDepartments', workerId, departments: departments as Department[] }
);
const upgrade = (workerId: string, stat: 'speed' | 'accuracy'): Command => ({ type: 'upgrade', workerId, stat });
const specialize = (workerId: string, specialty = 'water'): Command => (
  { type: 'specialize', workerId, specialty: specialty as 'water' }
);

function cleaningTask(state: GameState): Task {
  return addTask({ state, emit: () => {} }, {
    kind: 'cleaning', buildingId: state.buildings[0]!.id, baseSeconds: 40, dueTick: 100_000,
  });
}

describe('hire', () => {
  // One week's wage: 60 euros and 30 per star.
  it.each([
    { stars: [0, 1, 0] as const, cost: 9_000 },
    { stars: [3, 0, 2] as const, cost: 21_000 },
  ])('costs $cost cents, and exactly that much cash is enough', ({ stars, cost }) => {
    const made = company();
    const { state, send } = made;
    state.candidates = [candidate(stars[0], stars[1], stars[2])];
    state.cashCents = cost - 1;
    expectRejected(made, hire, 'notEnoughCash');
    state.cashCents = cost;
    send(hire);
    expect(state.cashCents).toBe(0);
    expect(state.workers).toHaveLength(1);
    expect(state.candidates).toEqual([]);
  });

  it('costs a relentless candidate the same wage', () => {
    const { state, send } = company();
    state.candidates = [candidate(3, 0, 2, { trait: 'relentless' })];
    state.cashCents = 30_000;
    send(hire);
    expect(state.cashCents).toBe(9_000);
  });

  it('makes a new worker at level 1 who covers the departments with stars', () => {
    const { state, send } = company();
    const others = state.candidates.slice(0, 2);
    state.candidates = [others[0]!, candidate(0, 2, 1, { nameIndex: 7, trait: 'quick' }), others[1]!];
    send(hire);
    expect(state.candidates).toEqual(others);
    expect(state.workers).toEqual([{
      id: expect.stringMatching(/^worker-\d+$/),
      nameIndex: 7,
      stars: { office: 0, cleaning: 2, maintenance: 1 },
      trait: 'quick',
      pos: lotById(state, state.shops[0]!.lotId).access,
      movement: null,
      job: null,
      speedLevel: 1,
      accuracyLevel: 1,
      specialty: null,
      departments: ['cleaning', 'maintenance'],
      absentToday: false,
      weekend: { sat: false, sun: false },
    }]);
  });

  it.each([
    { trait: 'relentless' as Trait, on: true },
    { trait: 'quick' as Trait, on: false },
    { trait: 'careful' as Trait, on: false },
    { trait: null, on: false },
  ])('switches both weekend days on: $trait gets $on', ({ trait, on }) => {
    const { state, send } = company();
    state.candidates = [candidate(1, 0, 0, { trait })];
    send(hire);
    expect(state.workers[0]!.weekend).toEqual({ sat: on, sun: on });
    expect(state.workers[0]!.departments).toEqual(['office']);
  });

  it('starts the worker at the shop nearest the player', () => {
    const { state, send } = company();
    state.cashCents = 1_000_000;
    send({ type: 'buyShop', lotId: lotsOf(state, 'shop')[1]!.id });
    for (const [index, shop] of state.shops.entries()) {
      const { access } = lotById(state, shop.lotId);
      state.player.pos = { ...access };
      state.candidates = [candidate(1, 0, 0)];
      send(hire);
      expect(state.workers[index]!.pos).toEqual(access);
      // A copy: the town's own tile must not move with the worker.
      expect(state.workers[index]!.pos).not.toBe(access);
    }
    expect(state.workers[0]!.pos).not.toEqual(state.workers[1]!.pos);
  });

  it.each([
    { when: 'just after leaving', done: 0.1, shop: 0 },
    { when: 'nearly there', done: 0.9, shop: 1 },
  ])('starts at the shop nearest the tile the player has reached, $when', ({ done, shop }) => {
    const { state, send } = company(1, workModule);
    state.cashCents = 1_000_000;
    send({ type: 'buyShop', lotId: lotsOf(state, 'shop')[1]!.id });
    const [home, far] = state.shops.map((entry) => lotById(state, entry.lotId).access);
    // The building goes next to the second shop, and the player sets out for it from the first.
    const fromFar = (lot: Lot) => roadDistance(state.town, lot.access, far!);
    state.buildings[0]!.lotId = lotsOf(state, 'building').sort((a, b) => fromFar(a) - fromFar(b))[0]!.id;
    state.player.pos = { ...home! };
    const task = cleaningTask(state);
    send({ type: 'startTask', taskId: task.id });
    const movement = state.player.movement!;
    while (movement.elapsedTicks < done * movement.totalTicks) send();
    const walked = movement.elapsedTicks;

    state.candidates = [candidate(1, 0, 0)];
    send(hire);
    expect(state.workers[0]!.pos).toEqual([home, far][shop]);
    // The player goes on as before.
    expect(state.player.pos).toEqual(home);
    expect(state.player.job!.taskId).toBe(task.id);
    expect(state.player.movement!.elapsedTicks).toBe(walked + 1);
    expect(state.tasks.find(({ id }) => id === task.id)!.assignee).toBe('player');
  });

  it('gives the worker stars of their own', () => {
    const { state, send } = company();
    const offered = candidate(1, 2, 0);
    state.candidates = [offered];
    send(hire);
    expect(state.workers[0]!.stars).toEqual(offered.stars);
    expect(state.workers[0]!.stars).not.toBe(offered.stars);
  });

  it('starts someone hired on a Monday as present', () => {
    const made = company();
    const { state, send } = made;
    for (let week = 0; week < 40; week += 1) {
      startDay(made, week * 7 + 7);
      state.cashCents = 100_000;
      send({ type: 'hire', candidateId: state.candidates[0]!.id });
      expect(state.workers.at(-1)!.absentToday).toBe(false);
    }
  });

  it('rejects a candidate who is not there, before looking at the cash', () => {
    const made = company();
    made.state.cashCents = 0;
    expectRejected(made, hire, 'notFound');
  });
});

describe('the news of a hire', () => {
  /** The module by itself: the engine drops the events of a rejected command, which would hide them. */
  function hiring(state: GameState, candidateId: string) {
    const events: GameEvent[] = [];
    const result = staffCommand(
      { state, emit: (event: GameEvent) => void events.push(event) } as unknown as Ctx, { type: 'hire', candidateId },
    );
    return { result, events };
  }

  it('says who was hired', () => {
    const { state, send } = company();
    state.cashCents = 1_000_000;
    state.candidates = [candidate(1, 0, 0)];
    const events = send(hire);
    expect(events).toContainEqual({ type: 'workerHired', workerId: state.workers[0]!.id });
  });

  it.each([
    ['there is no such candidate', 'nobody', 1_000_000],
    ['the cash does not reach', 'candidate-test', 0],
  ])('says nothing when %s', (_, candidateId, cashCents) => {
    const { state } = company();
    state.cashCents = cashCents;
    state.candidates = [candidate(1, 0, 0)];
    const { result, events } = hiring(state, candidateId);
    expect(result).toMatchObject({ ok: false });
    expect(events).toEqual([]);
  });
});

describe('dismiss', () => {
  function atWork(phase: 'travel' | 'work') {
    const made = company(1, coreModule);
    const { state, send } = made;
    const worker = addWorker(state);
    const task = cleaningTask(state);
    send({ type: 'assignWorker', workerId: worker.id, taskId: task.id });
    while (state.workers[0]!.job!.phase !== phase) send();
    return { ...made, worker, task };
  }

  it.each(['travel', 'work'] as const)('frees the task of someone in the %s phase, at no cost', (phase) => {
    const { state, send, worker, task } = atWork(phase);
    const cash = state.cashCents;
    const before = state.workers;
    send(dismiss(worker.id));
    expect(state.workers).toEqual([]);
    expect(before).toHaveLength(1);
    expect(state.cashCents).toBe(cash);
    expect(state.tasks.find(({ id }) => id === task.id)!.assignee).toBeNull();
    send({ type: 'startTask', taskId: task.id });
    expect(state.player.job!.taskId).toBe(task.id);
  });

  it('removes only that worker', () => {
    const { state, send } = company();
    const [first, second, third] = [addWorker(state), addWorker(state), addWorker(state)];
    send(dismiss(second!.id));
    expect(state.workers.map(({ id }) => id)).toEqual([first!.id, third!.id]);
  });

  it('rejects someone who does not work here', () => {
    expectRejected(company(), dismiss('worker-none'), 'notFound');
  });
});

describe('setDepartments', () => {
  it('takes any set, the empty one included, and stores it in the usual order', () => {
    const { state, send } = company();
    const { id } = addWorker(state);
    send(cover(id, []));
    expect(state.workers[0]!.departments).toEqual([]);
    send(cover(id, ['maintenance', 'office']));
    expect(state.workers[0]!.departments).toEqual(['office', 'maintenance']);
    send(cover(id, ['maintenance', 'cleaning', 'office']));
    expect(state.workers[0]!.departments).toEqual(['office', 'cleaning', 'maintenance']);
  });

  it('accepts a department without stars', () => {
    const { state, send } = company();
    const { id } = addWorker(state, { stars: { office: 1, cleaning: 0, maintenance: 0 }, departments: ['office'] });
    send(cover(id, ['cleaning']));
    expect(state.workers[0]!.departments).toEqual(['cleaning']);
  });

  it('lets whoever is working finish the task', () => {
    const { state, send } = company(1, coreModule);
    const { id } = addWorker(state);
    const task = cleaningTask(state);
    send({ type: 'assignWorker', workerId: id, taskId: task.id });
    send(cover(id, ['office']));
    expect(state.workers[0]!.job!.taskId).toBe(task.id);
    while (state.workers[0]!.job) send();
    expect(state.tasks.map((entry) => entry.id)).not.toContain(task.id);
  });

  it('rejects an unknown worker, a repeated department and an unknown one', () => {
    const made = company();
    const { id } = addWorker(made.state);
    expectRejected(made, cover('worker-none', ['office', 'office']), 'notFound');
    expectRejected(made, cover(id, ['office', 'office']), 'invalidValue');
    expectRejected(made, cover(id, ['office', 'garden']), 'invalidValue');
  });
});

describe('upgrade', () => {
  it.each([
    { stat: 'speed' as const, prices: [15_000, 27_000, 48_600, 87_500] },
    { stat: 'accuracy' as const, prices: [4_000, 6_400, 10_200, 16_400] },
  ])('raises $stat one level at a time, to 5, at $prices cents', ({ stat, prices }) => {
    const made = company();
    const { state, send } = made;
    const { id } = addWorker(state);
    const level = stat === 'speed' ? 'speedLevel' : 'accuracyLevel';
    const other = stat === 'speed' ? 'accuracyLevel' : 'speedLevel';
    for (const [index, price] of prices.entries()) {
      state.cashCents = price - 1;
      expectRejected(made, upgrade(id, stat), 'notEnoughCash');
      state.cashCents = price;
      send(upgrade(id, stat));
      expect(state.cashCents).toBe(0);
      expect(state.workers[0]![level]).toBe(index + 2);
    }
    expect(state.workers[0]![other]).toBe(1);
    // Too high comes before too poor.
    expectRejected(made, upgrade(id, stat), 'maxLevel');
  });

  it('rejects an unknown worker and then an unknown stat, whatever the cash', () => {
    const made = company();
    const { id } = addWorker(made.state);
    made.state.cashCents = 0;
    expectRejected(made, upgrade('worker-none', 'luck' as 'speed'), 'notFound');
    expectRejected(made, upgrade(id, 'luck' as 'speed'), 'invalidValue');
  });
});

describe('specialize', () => {
  it.each([
    { specialty: 'water', maintenance: 2 },
    { specialty: 'electricity', maintenance: 3 },
  ])('makes a $maintenance star worker a $specialty specialist for 600 euros', ({ specialty, maintenance }) => {
    const made = company();
    const { state, send } = made;
    const { id } = addWorker(state, { stars: { office: 0, cleaning: 0, maintenance } });
    state.cashCents = 59_999;
    expectRejected(made, specialize(id, specialty), 'notEnoughCash');
    state.cashCents = 60_000;
    send(specialize(id, specialty));
    expect(state.cashCents).toBe(0);
    expect(state.workers[0]!.specialty).toBe(specialty);
  });

  it('gives the reasons in order: notFound, invalidValue, alreadySpecialized, notQualified, notEnoughCash', () => {
    const made = company();
    const { state } = made;
    state.cashCents = 0;
    const one = { office: 3, cleaning: 1, maintenance: 1 };
    const specialist = addWorker(state, { specialty: 'electricity', stars: one });
    const unqualified = addWorker(state, { stars: one });
    expectRejected(made, specialize('worker-none', 'gas'), 'notFound');
    expectRejected(made, specialize(specialist.id, 'gas'), 'invalidValue');
    expectRejected(made, specialize(specialist.id), 'alreadySpecialized');
    expectRejected(made, specialize(unqualified.id), 'notQualified');
  });
});

describe('absence', () => {
  const absent = (state: GameState) => state.workers.filter((worker) => worker.absentToday).length;

  it('takes 1 worker in 20 on each day from Monday to Friday, and none at the weekend', () => {
    const made = company();
    const { state } = made;
    for (let i = 0; i < 200; i += 1) addWorker(state);
    // Twenty paydays, and nobody may quit.
    state.cashCents = 1_000_000_000;
    const perWeekday = [0, 0, 0, 0, 0, 0, 0];
    for (let day = 1; day <= 140; day += 1) {
      startDay(made, day);
      perWeekday[day % 7]! += absent(state);
    }
    // 20 weeks x 200 workers x 5% = 200 for each weekday.
    for (const count of perWeekday.slice(0, 5)) expect(Math.abs(count - 200)).toBeLessThan(60);
    expect(perWeekday.slice(5)).toEqual([0, 0]);
  });

  it('spares the relentless, who draw nothing', () => {
    const rngAfterTuesday = (traits: (Trait | null)[]) => {
      const made = company();
      for (const trait of traits) addWorker(made.state, { trait });
      startDay(made, 1);
      return made.state.rng;
    };
    expect(rngAfterTuesday(['relentless', 'relentless'])).toBe(rngAfterTuesday([]));
    expect(rngAfterTuesday(['quick'])).not.toBe(rngAfterTuesday([]));
    expect(rngAfterTuesday(['relentless', 'quick', 'relentless'])).toBe(rngAfterTuesday([null]));

    const made = company();
    const { state } = made;
    for (let i = 0; i < 100; i += 1) addWorker(state, { trait: 'relentless' });
    for (let day = 1; day <= 28; day += 1) {
      startDay(made, day);
      expect(absent(state)).toBe(0);
    }
  });

  it('draws nothing at the weekend', () => {
    const rngAfterSaturday = (workers: number) => {
      const made = company();
      for (let i = 0; i < workers; i += 1) addWorker(made.state);
      made.state.workers.forEach((worker) => { worker.absentToday = true; });
      startDay(made, 5);
      expect(absent(made.state)).toBe(0);
      return made.state.rng;
    };
    expect(rngAfterSaturday(3)).toBe(rngAfterSaturday(0));
  });

  it('lets someone already working finish the task', () => {
    const made = company(1, coreModule);
    const { state, send } = made;
    addWorker(state, { accuracyLevel: 5 });
    let day = 1;
    let task: Task;
    do {
      expect(day).toBeLessThan(200);
      // Weekdays only, with the work under way when the next day starts.
      while (day % 7 >= 5 || day % 7 === 0) day += 1;
      state.workers[0]!.absentToday = false;
      state.tasks = [];
      state.player.job = null;
      state.workers[0]!.job = null;
      state.workers[0]!.movement = null;
      state.tick = day * 300 - 100;
      task = cleaningTask(state);
      send({ type: 'assignWorker', workerId: state.workers[0]!.id, taskId: task.id });
      while (state.tick < day * 300) send();
      day += 1;
    } while (!state.workers[0]!.absentToday);
    expect(state.workers[0]!.job!.taskId).toBe(task.id);
    while (state.workers[0]!.job) send();
    expect(state.tasks.map((entry) => entry.id)).not.toContain(task.id);
  });
});
