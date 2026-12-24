import { beforeEach, describe, expect, it } from 'vitest';
import type { GameState, Task } from '../contracts/types.ts';
import { t } from '../copy/index.ts';
import { buildingNames, theBuilding } from '../copy/names.ts';
import { whyNotFast } from '../engine/forward.ts';
import { adviceFor, type Advice } from './TutorialAdvice.ts';
import { type Lesson, LESSONS } from './TutorialMemory.ts';
import { createGameStore, newCompany } from './store.ts';

/** On the first Monday, with the shop open and two bills to pay. */
function firstDay(): GameState {
  const store = createGameStore(newCompany(7));
  store.send({ type: 'chooseFirstShop', lotId: store.getState().town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id });
  store.tick();
  return store.getState();
}

let state: GameState;
beforeEach(() => { state = firstDay(); });

const home = () => state.buildings[0]!;
const homeId = () => state.buildings[0]?.id ?? null;
const upTo = (lesson: Lesson): Lesson[] => LESSONS.slice(0, LESSONS.indexOf(lesson));
/** What the guide says to someone who has learnt everything before this lesson. */
const at = (lesson: Lesson, over = false) => adviceFor(state, { done: upTo(lesson), over });
const spots = (advice: Advice | null) => advice!.steps.map(({ spot }) => spot);
const text = (advice: Advice | null, step?: number) => t(step === undefined ? advice!.say : advice!.steps[step]!.say, advice!.params);

let added = 0;
function add(task: Partial<Task> & Pick<Task, 'kind'>): Task {
  const site = ['cleaning', 'issue', 'inspection', 'meeting'].includes(task.kind);
  const made: Task = {
    id: `task-9${added += 1}`, department: null, place: site ? 'site' : 'shop', buildingId: homeId(), proposalId: null, issue: null, utility: null,
    baseSeconds: 5, createdTick: 0, dueTick: 2_100, blockedBy: null, assignee: null, ...task,
  };
  state.tasks.push(made);
  return made;
}
const nothingToDo = () => { state.tasks = []; };
const doing = (task: Task) => {
  task.assignee = state.player.id;
  state.player.job = { taskId: task.id, phase: 'work', elapsedTicks: 1, totalTicks: 50, attempt: 1 };
};

describe('the lessons, in order', () => {
  it('begin with the shop, and never come back to it', () => {
    state = newCompany(7);
    expect(spots(at('shop'))).toEqual([{ css: '.first-shop' }]);
    expect(at('bill')).toBeNull();
  });

  it('pay the most urgent bill: the row, or the way to it', () => {
    const [first, second] = state.tasks;
    expect([first!.kind, second!.kind]).toEqual(['bill', 'bill']);
    expect(spots(at('bill'))).toEqual([
      { css: `[data-task="${first!.id}"] .primary` }, { css: '[data-program="inbox"]' }, { css: '#computer-button' },
    ]);
    second!.dueTick -= 1;
    expect(spots(at('bill'))[0]).toEqual({ css: `[data-task="${second!.id}"] .primary` });
  });

  it('threaten with a cut only for the bills that can bring one', () => {
    expect(at('bill')!.steps[0]!.say).toBe('tutorial.bill.row');
    state.tasks[0]!.utility = null;
    expect(at('bill')!.steps[0]!.say).toBe('tutorial.bill.rowPlain');
  });

  it('clean at the building, found on the map or by name in the computer', () => {
    const task = add({ kind: 'cleaning' });
    expect(spots(at('cleaning'))).toEqual([
      { css: `[data-task="${task.id}"] .primary` }, { building: home().id },
      { css: '.buildings-window .clay-row button', text: at('cleaning')!.params.building }, { css: '[data-program="buildings"]' }, { css: '#computer-button' },
    ]);
  });

  it('send a paused player to the clock before a row, as nothing can be started there', () => {
    add({ kind: 'cleaning' });
    expect(at('cleaning')!.steps.map(({ acts }) => acts ?? false)).toEqual([true, false, false, false, false]);
  });

  it('say where the building is as people do, with its article, and what to do there in the middle of a sentence', () => {
    // The Torre is a she, the Residencias are many.
    home().nameIndex = buildingNames.findIndex((name) => name.startsWith('Torre '));
    nothingToDo();
    const task = add({ kind: 'issue', issue: 'stuckDoor' });
    const where = `n${theBuilding(buildingNames[home().nameIndex]!)}`;
    expect(where).toMatch(/^na Torre /);
    expect(text(at('issue'), 1)).toContain(`Avaria ${where}: porta encravada.`);
    expect(text(at('issue'), 2)).toBe(`Carrega ${where}.`);
    expect(text(at('issue'), 3)).toContain(`procura ${where.slice(1)}.`);
    // On its row it is written as on the row.
    expect(text(at('issue'), 0)).toContain(`\u00ab${t('ui.issue.stuckDoor')}\u00bb`);
    task.issue = 'fire';
    expect(text(at('issue'), 1)).toContain(`grave: ${t('ui.issue.fire').toLowerCase()}!`);
  });

  it('fix an issue, naming it and what each late day costs', () => {
    nothingToDo();
    add({ kind: 'issue', issue: 'leakingPipe' });
    expect(text(at('issue'), 0)).toContain(t('ui.issue.leakingPipe'));
    // Moderate: 5 a day.
    expect(text(at('issue'), 0)).toContain('mais 5 de');
  });

  it('send a proposal, with another word for a price over the suggestion', () => {
    nothingToDo();
    const lines = { management: 5_000, cleaning: 4_000, maintenance: 2_000, others: 500 };
    state.proposals = [{
      id: 'proposal-1', clientNameIndex: 0, lotId: 'x', size: 'S', features: [], status: 'open', expiresTick: 1_000, suggested: lines, lines: { ...lines }, answerTick: null,
    }];
    add({ kind: 'proposal', proposalId: 'proposal-1', buildingId: null });
    const card = '.proposals-card[data-card="7:proposal-1"]';
    expect(spots(at('proposal'))).toEqual([
      { css: `${card} .proposals-draft .primary` }, { css: `${card} .proposals-task .primary` }, { css: '[data-program="proposals"]' }, { css: '#computer-button' },
    ]);
    expect(at('proposal')!.steps[1]!.say).toBe('tutorial.proposal.row');
    state.proposals[0]!.lines.cleaning -= 100;
    expect(at('proposal')!.steps[1]!.say).toBe('tutorial.proposal.row');
    state.proposals[0]!.lines.cleaning += 101;
    expect(at('proposal')!.steps[1]!.say).toBe('tutorial.proposal.dear');
  });

  it('end once all are learnt, whatever there is to do', () => {
    expect(adviceFor(state, { done: [...LESSONS], over: false })!.id).toBe('end');
    expect(adviceFor(state, { done: [...LESSONS], over: true })).toBeNull();
  });
});

describe('a game that goes another way', () => {
  it('says once, in the first quiet moment, how to make it shorter', () => {
    nothingToDo();
    const about = LESSONS.filter((lesson) => lesson !== 'shop' && text(at(lesson)).includes(`«${t('ui.fast')}»`));
    expect(about).toEqual(['cleaning']);
    expect(whyNotFast(state)).toBeNull();
  });

  it('teaches what there is now instead of waiting for the next lesson', () => {
    nothingToDo();
    const issue = add({ kind: 'issue', issue: 'stuckDoor' });
    expect(at('bill')!.id).toBe(`issue:${issue.id}`);
  });

  it('puts a severe issue before every other lesson, but not a lesser one', () => {
    const issue = add({ kind: 'issue', issue: 'stuckDoor' });
    expect(at('bill')!.id).toMatch(/^bill:/);
    issue.issue = 'fire';
    expect(at('bill')!.id).toBe(`issue:${issue.id}`);
    expect(text(at('bill'), 0)).toContain(t('ui.issue.fire'));
    // Severe: 25 a day.
    expect(text(at('bill'), 1)).toContain('mais 25 de');
    // Whoever has learnt it is not told again to drop everything.
    expect(adviceFor(state, { done: ['shop', 'issue'], over: false })!.id).toMatch(/^bill:/);
  });

  it('leaves alone what a worker already has, and says so when nothing else is left', () => {
    nothingToDo();
    const task = add({ kind: 'issue', issue: 'fire', assignee: 'worker-1' });
    expect(at('issue')).toMatchObject({ say: 'tutorial.team', steps: [] });
    task.kind = 'cleaning';
    expect(at('issue')!.say).toBe('tutorial.wait.issue');
  });

  it.each([
    ['bill', 'segunda-feira'], ['cleaning', '-feira e sexta-feira'], ['issue', 'avarias'], ['proposal', 'proposta'],
  ] as const)('says what is coming while there is nothing to do: %s', (lesson, words) => {
    nothingToDo();
    expect(at(lesson)!.steps).toEqual([]);
    expect(text(at(lesson))).toContain(words);
  });

  it('leads to other work meanwhile, the shortest deadline first', () => {
    nothingToDo();
    add({ kind: 'cleaning', dueTick: 900 });
    const email = add({ kind: 'email', dueTick: 800 });
    expect(at('issue')).toMatchObject({ id: `todo:${email.id}`, say: 'tutorial.todo.email' });
    expect(spots(at('issue'))[0]).toEqual({ css: `[data-task="${email.id}"] .primary` });
    expect(new Set(at('issue')!.steps.map(({ say }) => say))).toEqual(new Set(['tutorial.todo.email']));
    add({ kind: 'cleaning' });
    expect(at('issue')!.say).toBe('tutorial.todo.email');
    add({ kind: 'cleaning' });
    expect(text(at('issue'))).toContain(' 4 assuntos');
  });

  it.each(['bill', 'email', 'cleaning', 'issue', 'majorRepair', 'inspection'] as const)('has words for more of the same: %s', (kind) => {
    nothingToDo();
    const task = add({ kind, issue: kind === 'issue' || kind === 'inspection' ? 'brokenGlass' : null });
    const advice = adviceFor(state, { done: ['shop', 'bill', 'cleaning', 'issue'], over: false });
    expect(advice).toMatchObject({ id: `todo:${task.id}`, say: `tutorial.todo.${kind}` });
    expect(text(advice).length).toBeGreaterThan(30);
  });

  it('knows that a cut supply comes back with the bill, not with a repair', () => {
    const [bill] = state.tasks;
    state.tasks = [bill!];
    add({ kind: 'issue', issue: 'waterFailure', blockedBy: bill!.id });
    const advice = at('issue');
    expect(advice!.id).toBe(`cut:${bill!.id}`);
    expect(spots(advice)[0]).toEqual({ css: `[data-task="${bill!.id}"] .primary` });
    expect(text(advice, 0)).toContain(t('ui.issue.waterFailure'));
    bill!.assignee = 'worker-1';
    expect(at('issue')!.say).toBe('tutorial.team');
  });

  it('repairs the power, not the water that waits for it', () => {
    nothingToDo();
    const power = add({ kind: 'issue', issue: 'powerFailure' });
    const water = add({ kind: 'issue', issue: 'waterFailure', blockedBy: power.id, dueTick: 100 });
    state.tasks = [water, power];
    expect(at('issue')!.id).toBe(`issue:${power.id}`);
    expect(at('issue')!.params.task).toBe(t('ui.issue.powerFailure'));
  });

  it('keeps hope in proposals when the building is lost', () => {
    nothingToDo();
    state.buildings = [];
    expect(at('cleaning')!.say).toBe('tutorial.homeless');
    state.proposals = [{
      id: 'proposal-1', clientNameIndex: 0, lotId: 'x', size: 'S', features: [], status: 'open', expiresTick: 1_000,
      suggested: { management: 1, cleaning: 1, maintenance: 1, others: 1 }, lines: { management: 1, cleaning: 1, maintenance: 1, others: 1 }, answerTick: null,
    }];
    add({ kind: 'proposal', proposalId: 'proposal-1', buildingId: null });
    expect(at('cleaning')!.id).toMatch(/^proposal:/);
  });
});

describe('while the player is at work', () => {
  it('says something about it, and goes back to the lesson when it is dropped', () => {
    const [bill] = state.tasks;
    doing(bill!);
    expect(at('bill')).toMatchObject({ say: 'tutorial.doing.bill', steps: [] });
    expect(at('cleaning')).toMatchObject({ say: 'tutorial.doing.other', steps: [] });
    bill!.assignee = null;
    state.player.job = null;
    expect(at('bill')!.id).toBe(`bill:${bill!.id}`);
  });
});

describe('a meeting', () => {
  it('comes before everything, also before what the player is doing, until they are on the way', () => {
    const meeting = add({ kind: 'meeting', dueTick: 500 });
    add({ kind: 'issue', issue: 'fire' });
    doing(state.tasks[0]!);
    expect(at('bill')!.id).toBe(`meeting:${meeting.id}`);
    expect(spots(at('bill'))).toContainEqual({ building: home().id });
    expect(text(at('bill'), 0)).toContain('100');
    doing(meeting);
    expect(at('bill')).toMatchObject({ say: 'tutorial.doing.meeting', steps: [] });
  });

  it('is left to its own screen, and so is the end of the game', () => {
    state.meeting = { buildingId: home().id, complaints: [], current: 0, score: 0 };
    expect(at('bill')).toBeNull();
    state.meeting = null;
    state.phase = 'gameOver';
    expect(at('bill')).toBeNull();
  });
});
