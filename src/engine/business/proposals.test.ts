import { describe, expect, it } from 'vitest';
import type { Command } from '../../contracts/api.ts';
import type { GameState, Proposal, ProposalLines, Size } from '../../contracts/types.ts';
import { roadDistance } from '../../town/roads.ts';
import { isLotFree } from '../helpers.ts';
import {
  company, expectRejected, fakeCore, lines, lotsOf, manage, nextRequest, openDistrict, sentProposal,
} from './testing.ts';

const price = (proposalId: string, prices: ProposalLines): Command => (
  { type: 'setProposalPrice', proposalId, lines: prices }
);
const officeTask = (state: GameState, proposal: Proposal) => (
  state.tasks.find((task) => task.proposalId === proposal.id)!
);
const finish = (state: GameState, proposal: Proposal): Command => (
  { type: 'startTask', taskId: officeTask(state, proposal).id }
);
const scaled = (base: ProposalLines, factor: number): ProposalLines => lines(
  Math.round(base.management * factor), Math.round(base.cleaning * factor),
  Math.round(base.maintenance * factor), Math.round(base.others * factor),
);

/** Clears every request as it comes, so that the limit of 3 never slows arrivals. */
function sample(made: ReturnType<typeof company>, count: number): Proposal[] {
  made.state.reputation = 100;
  return Array.from({ length: count }, () => {
    const { proposal } = nextRequest(made);
    made.state.proposals = [];
    made.state.tasks = [];
    return proposal;
  });
}

describe('request arrival', () => {
  // One per 5 days x (0.5 + reputation / 100), so over 3,000 days: 300, 600 and 900.
  it.each([
    { reputation: 0, expected: 300, tolerance: 45 },
    { reputation: 50, expected: 600, tolerance: 65 },
    { reputation: 100, expected: 900, tolerance: 80 },
  ])('arrives about $expected times in 3,000 days at reputation $reputation', ({ reputation, expected, tolerance }) => {
    const { state, send } = company(3);
    state.reputation = reputation;
    let arrived = 0;
    for (let i = 0; i < 900_000; i += 1) {
      send();
      if (state.proposals.length === 0) continue;
      arrived += state.proposals.length;
      state.proposals = [];
      state.tasks = [];
    }
    expect(Math.abs(arrived - expected)).toBeLessThan(tolerance);
  }, 60_000);

  it('creates the proposal and its office task together, with one deadline', () => {
    const made = company();
    const { state } = made;
    const { proposal, events } = nextRequest(made);
    const arrivedAt = state.tick - 1;
    expect(proposal).toMatchObject({ size: 'S', features: [], status: 'open', answerTick: null });
    expect(proposal.expiresTick).toBe(arrivedAt + 4 * 300);
    expect(proposal.clientNameIndex).toBeGreaterThanOrEqual(0);
    expect(proposal.clientNameIndex).toBeLessThan(40);
    const task = officeTask(state, proposal);
    expect(task).toMatchObject({
      kind: 'proposal', department: 'office', place: 'shop', buildingId: null, baseSeconds: 10,
      createdTick: arrivedAt, dueTick: proposal.expiresTick, assignee: null,
    });
    expect(events).toEqual([
      { type: 'proposalRequested', proposalId: proposal.id },
      { type: 'taskCreated', taskId: task.id, kind: 'proposal', buildingId: null },
    ]);
  });

  it('keeps at most 3 open, and does not count sent ones', () => {
    const made = company();
    const { state, send } = made;
    state.reputation = 100;
    const runLong = () => {
      for (let i = 0; i < 30_000; i += 1) {
        // Nothing expires, so only the limit can stop new requests.
        for (const proposal of state.proposals) proposal.expiresTick = 10_000_000;
        send();
      }
    };
    runLong();
    expect(state.proposals).toHaveLength(3);
    for (const proposal of state.proposals) {
      proposal.status = 'sent';
      proposal.answerTick = 10_000_000;
    }
    runLong();
    expect(state.proposals.map((proposal) => proposal.status)).toEqual(
      ['sent', 'sent', 'sent', 'open', 'open', 'open'],
    );
    expect(new Set(state.proposals.map((proposal) => proposal.lotId)).size).toBe(6);
  });

  it.each([
    { buildings: 2, sizes: ['S'] },
    { buildings: 3, sizes: ['M', 'S'] },
    { buildings: 5, sizes: ['M', 'S'] },
    { buildings: 6, sizes: ['L', 'M', 'S'] },
  ])('offers $sizes with $buildings buildings, each about as often', ({ buildings, sizes }) => {
    const made = company();
    manage(made.state, buildings);
    const picked = sample(made, 240).map((proposal) => proposal.size);
    expect([...new Set(picked)].sort()).toEqual(sizes);
    for (const size of sizes as Size[]) {
      const share = picked.filter((other) => other === size).length / picked.length;
      expect(Math.abs(share - 1 / sizes.length)).toBeLessThan(0.1);
    }
  });

  it('picks free building lots across the open districts', () => {
    const made = company();
    const { state } = made;
    openDistrict(state, 1);
    manage(state, 20);
    const taken = new Set(state.buildings.map((building) => building.lotId));
    const lots = sample(made, 200).map((proposal) => proposal.lotId);
    const free = [...lotsOf(state, 'building'), ...lotsOf(state, 'building', 1)]
      .map((lot) => lot.id).filter((id) => !taken.has(id));
    for (const id of lots) expect(free).toContain(id);
    // 4 lots left in district 0 and 24 in district 1: 200 draws reach nearly all of them.
    expect(new Set(lots).size).toBeGreaterThan(24);
  });

  it('brings nothing when no building lot is free', () => {
    const { state, send } = company();
    state.reputation = 100;
    manage(state, 24);
    for (let i = 0; i < 30_000; i += 1) send();
    expect(state.proposals).toEqual([]);
    expect(state.tasks).toEqual([]);
  });

  it('gives a medium building in Ribeirinha a pump, up to the building it becomes', () => {
    const made = company();
    const { state, send } = made;
    openDistrict(state, 1);
    expect(state.town.districts[1]!.type).toBe('riverside');
    manage(state, 24);
    const picked = sample(made, 60);
    for (const proposal of picked.filter(({ size }) => size === 'M')) {
      expect(proposal.features).toEqual(['elevator', 'pump']);
    }
    const medium = picked.find(({ size }) => size === 'M')!;
    state.proposals = [{ ...medium, status: 'sent', lines: lines(1), answerTick: state.tick }];
    send();
    expect(state.buildings.at(-1)).toMatchObject({ lotId: medium.lotId, features: ['elevator', 'pump'] });
  });

  it('suggests a price from the distance to the nearest shop', () => {
    const made = company(5);
    const { state, send } = made;
    state.cashCents = 1_000_000;
    send({ type: 'buyShop', lotId: lotsOf(state, 'shop')[1]!.id });
    send({ type: 'buyShop', lotId: lotsOf(state, 'shop')[2]!.id });
    state.reputation = 100;
    let farFromFirst = 0;
    for (let i = 0; i < 20; i += 1) {
      const { proposal } = nextRequest(made);
      const access = lotsOf(state, 'building').find((lot) => lot.id === proposal.lotId)!.access;
      const distances = lotsOf(state, 'shop').map((shop) => roadDistance(state.town, access, shop.access));
      const nearest = Math.min(...distances);
      if (distances[0]! > nearest) farFromFirst += 1;
      // Small, old quarter: 49.506 s of work a week and 3 trips at 4 tiles a second, at 2 euros a
      // second, rounded to 5 euros.
      const fee = Math.round(200 * (49.506 + 0.75 * nearest) / 500) * 500;
      const { management, cleaning, maintenance, others } = proposal.suggested;
      expect(management + cleaning + maintenance + others).toBe(fee);
      expect(proposal.lines).toEqual(proposal.suggested);
      state.proposals = [];
      state.tasks = [];
    }
    expect(farFromFirst).toBeGreaterThan(0);
  });
});

describe('prices', () => {
  it('starts a request at the company percentage', () => {
    const made = company();
    made.send({ type: 'setAutoPrice', percent: 80 });
    const { proposal } = nextRequest(made);
    expect(made.state.autoPricePercent).toBe(80);
    expect(proposal.lines).toEqual(scaled(proposal.suggested, 0.8));
  });

  it('moves open requests not edited by hand to a new percentage, and no others', () => {
    const made = company();
    const { state, send } = made;
    state.reputation = 100;
    send({ type: 'setAutoPrice', percent: 80 });
    // Days can pass between requests, so the earlier ones must not expire meanwhile.
    const lasting = () => Object.assign(nextRequest(made).proposal, { expiresTick: 10_000_000 });
    const untouched = lasting();
    const edited = lasting();
    const sent = lasting();
    expect(state.proposals).toEqual([untouched, edited, sent]);
    send(price(edited.id, lines(12_300)), finish(state, sent));
    send({ type: 'setAutoPrice', percent: 150 });
    expect(untouched.lines).toEqual(scaled(untouched.suggested, 1.5));
    expect(edited.lines).toEqual(lines(12_300));
    expect(sent.lines).toEqual(scaled(sent.suggested, 0.8));
  });

  it.each([0, 501, -5, 99.5, Number.NaN, Infinity])('rejects %s percent', (percent) => {
    expectRejected(company(), { type: 'setAutoPrice', percent }, 'invalidValue');
  });

  it.each([1, 500])('accepts %s percent', (percent) => {
    const { state, send } = company();
    send({ type: 'setAutoPrice', percent });
    expect(state.autoPricePercent).toBe(percent);
  });

  it('takes whole cents in every line, zeros included, and keeps its own copy', () => {
    const made = company();
    const { proposal } = nextRequest(made);
    const prices = lines(0, 0, 0, 1);
    made.send(price(proposal.id, prices));
    prices.others = -1;
    expect(proposal.lines).toEqual(lines(0, 0, 0, 1));
    expect(proposal.suggested.management).toBeGreaterThan(0);
  });

  it.each([
    lines(0),
    lines(-1, 100),
    lines(100, -1),
    lines(100, 0, 0.5),
    lines(100, 0, 0, Number.NaN),
    lines(2 ** 53),
    lines(Infinity),
    { management: 100, cleaning: 0, maintenance: 0 } as ProposalLines,
  ])('rejects the lines %j', (prices) => {
    const made = company();
    const { proposal } = nextRequest(made);
    expectRejected(made, price(proposal.id, prices), 'invalidValue');
  });

  it('rejects an unknown proposal and one already sent', () => {
    const made = company();
    const { state, send } = made;
    const { proposal } = nextRequest(made);
    expectRejected(made, price('proposal-none', lines(100)), 'notFound');
    send(finish(state, proposal));
    expectRejected(made, price(proposal.id, lines(100)), 'notNow');
  });
});

describe('sending and answering', () => {
  it('sends when the office task is finished and answers one day later', () => {
    const made = company();
    const { state, send } = made;
    const { proposal } = nextRequest(made);
    const sentAt = state.tick;
    send(finish(state, proposal));
    expect(proposal).toMatchObject({ status: 'sent', answerTick: sentAt + 300 });
    let events = send();
    while (!events.some((event) => event.type === 'proposalAnswered')) {
      expect(state.tick).toBeLessThan(sentAt + 301);
      events = send();
    }
    expect(state.tick).toBe(sentAt + 301);
    expect(state.proposals).toEqual([]);
  });

  it('adds the building at the offered total when the client accepts', () => {
    const { state, send } = company();
    state.proposals = [{
      ...sentProposal(state, 1), size: 'M', features: ['elevator'], lines: lines(2000, 1500, 1000, 500),
    }];
    const { lotId } = state.proposals[0]!;
    const events = send();
    const building = state.buildings.at(-1)!;
    expect(building).toMatchObject({ lotId, size: 'M', features: ['elevator'], weeklyFeeCents: 5000 });
    expect(events).toEqual([
      { type: 'proposalAnswered', proposalId: 'proposal-test', won: true },
      { type: 'buildingGained', buildingId: building.id },
    ]);
    expect(state.proposals).toEqual([]);
  });

  it('frees the lot when the client refuses', () => {
    const { state, send } = company();
    // Ten times the suggestion: refused at any draw.
    state.proposals = [sentProposal(state, 100_000)];
    const { lotId } = state.proposals[0]!;
    expect(isLotFree(state, lotId)).toBe(false);
    expect(send()).toEqual([{ type: 'proposalAnswered', proposalId: 'proposal-test', won: false }]);
    expect(state.proposals).toEqual([]);
    expect(state.buildings).toHaveLength(1);
    expect(isLotFree(state, lotId)).toBe(true);
  });

  it('answers every proposal that is due in the same tick', () => {
    const { state, send } = company();
    state.proposals = [sentProposal(state, 100_000, 'a'), sentProposal(state, 100_000, 'b')];
    send();
    expect(state.proposals).toEqual([]);
  });

  // 1 / (1 + e^(7.06 x (ratio - midpoint))), midpoint 1.12 + (reputation - 50) / 250.
  it.each([
    { total: 8000, reputation: 50, expected: 0.905 },
    { total: 10_000, reputation: 50, expected: 0.700 },
    { total: 13_000, reputation: 50, expected: 0.219 },
    { total: 13_000, reputation: 100, expected: 0.535 },
  ])('wins $expected of the time at $total and reputation $reputation', ({ total, reputation, expected }) => {
    const { state, send } = company(2);
    const [starter] = state.buildings;
    let wins = 0;
    for (let i = 0; i < 4000; i += 1) {
      state.buildings = [starter!];
      state.tasks = [];
      state.proposals = [sentProposal(state, total)];
      state.reputation = reputation;
      send();
      wins += state.buildings.length - 1;
    }
    expect(Math.abs(wins / 4000 - expected)).toBeLessThan(0.025);
  });
});

describe('expiry', () => {
  it('drops an unsent request at its deadline, frees whoever was on it and frees the lot', () => {
    const made = company();
    const { state, send } = made;
    const { proposal } = nextRequest(made);
    const task = officeTask(state, proposal);
    task.assignee = 'player';
    state.player.job = { taskId: task.id, phase: 'work', elapsedTicks: 0, totalTicks: 100, attempt: 1 };
    while (state.tick < proposal.expiresTick) {
      expect(send().map((event) => event.type)).not.toContain('proposalExpired');
    }
    expect(state.proposals).toContain(proposal);
    expect(send()).toContainEqual({ type: 'proposalExpired', proposalId: proposal.id });
    expect(state.proposals).not.toContain(proposal);
    expect(state.tasks).not.toContain(task);
    expect(state.player.job).toBeNull();
    expect(isLotFree(state, proposal.lotId)).toBe(true);
  });

  it('counts a proposal finished in its last tick as sent, and then lets it live', () => {
    let due: { id: string; tick: number } | null = null;
    const made = company(1, fakeCore((state) => (due && state.tick === due.tick ? [due.id] : [])));
    const { state, send } = made;
    const { proposal } = nextRequest(made);
    due = { id: officeTask(state, proposal).id, tick: proposal.expiresTick };
    const seen: string[] = [];
    while (state.tick <= proposal.expiresTick + 1) {
      seen.push(...send().map((event) => event.type));
    }
    expect(seen).not.toContain('proposalExpired');
    expect(state.proposals.find(({ id }) => id === proposal.id)).toMatchObject({
      status: 'sent', answerTick: proposal.expiresTick + 300,
    });
  });
});

describe('same seed', () => {
  function play(seed: number): GameState {
    // Every office task is finished 100 ticks after it appears.
    const made = company(seed, fakeCore((state) => (
      state.tasks.filter((task) => state.tick - task.createdTick >= 100).map((task) => task.id)
    )));
    made.state.reputation = 100;
    made.send({ type: 'setAutoPrice', percent: 90 });
    for (let i = 0; i < 30_000; i += 1) made.send();
    return made.state;
  }

  it('gives the same game, and another seed a different one', () => {
    const first = play(11);
    expect(first.buildings.length).toBeGreaterThan(3);
    expect(play(11)).toEqual(first);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    expect(play(12).buildings.map((building) => building.lotId))
      .not.toEqual(first.buildings.map((building) => building.lotId));
  });
});
