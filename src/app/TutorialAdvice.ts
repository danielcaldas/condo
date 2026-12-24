/**
 * What the guide says now. It is worked out from the game each time and remembers nothing, so it is
 * right as well after a reload, a task that was dropped, or a player who does things in another order.
 */
import { ANGER, ISSUES, SEVERITIES, TASKS } from '../config/balance.ts';
import type { GameState, Id, Task } from '../contracts/types.ts';
import { type CopyKey, type CopyParams, t } from '../copy/index.ts';
import { inBuilding, theBuilding } from '../copy/names.ts';
import { totalOf } from '../rules/money.ts';
import { buildingName, midSentence, taskName, weekdayName } from '../ui/format.ts';
import type { Mood } from '../ui/pictures/index.ts';
import { type Learnt, type Lesson, LESSONS } from './TutorialMemory.ts';

/** Something on the screen: an element, a button by its text, or a building on the map. */
export type Spot = { css: string; text?: string } | { building: Id };

export interface Step {
  spot: Spot;
  say: CopyKey;
  /** It sends a command, which the game refuses while the clock is stopped. */
  acts?: boolean;
}

export interface Advice {
  /** The same as long as the advice is about the same thing. */
  id: string;
  /** The first whose spot can be seen is the one to do now: the last click first, the way there after it. */
  steps: readonly Step[];
  /** When there is nothing to point at. */
  say: CopyKey;
  params: CopyParams;
  mood: Mood;
  /** No lesson: read once, it only takes up room. */
  quiet?: boolean;
}

const COMPUTER = '#computer-button';
const program = (id: string) => `[data-program="${id}"]`;
const PAUSE = '.pause button';
export const PAUSE_SPOT: Spot = { css: PAUSE };

const listed = new Intl.ListFormat('pt-PT');

/** Names of controls, so that the guide always says what is written on them. */
const controls = (): CopyParams => ({
  computer: t('ui.computer'), inbox: t('ui.inbox.title'), buildings: t('ui.buildings.title'), proposals: t('ui.proposals.title'),
  jobs: t('ui.jobs.title'), start: t('ui.start'), prepare: t('ui.proposals.prepare'), pause: t('ui.pause'), fast: t('ui.fast'), resume: t('ui.resume'),
  save: t('ui.proposals.save'), limit: ANGER.meetingAt, days: TASKS.email.dueDays,
  weekdays: listed.format(TASKS.cleaning.weekdays.map(weekdayName)),
});

/** The lessons that are a kind of task. */
const KIND_OF = { bill: 'bill', cleaning: 'cleaning', issue: 'issue', proposal: 'proposal' } as const;
type TaskLesson = keyof typeof KIND_OF;
const isTaskLesson = (lesson: Lesson): lesson is TaskLesson => lesson !== 'shop';

const isSevere = ({ kind, issue }: Task): boolean => kind === 'issue' && issue !== null && ISSUES[issue].severity === 'severe';

const byDeadline = (a: Task, b: Task): number => a.dueTick - b.dueTick;

/** What has to be done first for a task that waits for another. */
function rootOf({ tasks }: GameState, task: Task): Task {
  let root = task;
  while (root.blockedBy) {
    const blocker = tasks.find(({ id }) => id === root.blockedBy);
    if (!blocker) break;
    root = blocker;
  }
  return root;
}

const rowOf = ({ id }: Task): Spot => ({ css: `[data-task="${id}"] .primary` });

function paramsOf(state: GameState, task: Task): CopyParams {
  const building = state.buildings.find(({ id }) => id === task.buildingId);
  const name = building ? buildingName(building) : '';
  const what = taskName(task);
  return { ...controls(), task: what, what: midSentence(what), building: name, the: theBuilding(name), in: inBuilding(name) };
}

/** A task done at the building: the way there is a click on it on the map, or on its name in the computer. */
function atBuilding(state: GameState, task: Task, id: string, say: { row: CopyKey; way: CopyKey }, mood: Mood): Advice {
  const params = paramsOf(state, task);
  return {
    id: `${id}:${task.id}`, mood, params, say: say.way,
    steps: [
      { spot: rowOf(task), say: say.row, acts: true },
      { spot: { building: task.buildingId! }, say: say.way },
      { spot: { css: '.buildings-window .clay-row button', text: String(params.building) }, say: 'tutorial.way.building' },
      { spot: { css: program('buildings') }, say: 'tutorial.way.buildings' },
      { spot: { css: COMPUTER }, say: 'tutorial.way.computer' },
    ],
  };
}

function payBill(state: GameState, task: Task): Advice {
  return {
    id: `bill:${task.id}`, mood: 'calm', params: paramsOf(state, task), say: 'tutorial.bill.computer',
    steps: [
      { spot: rowOf(task), say: task.utility ? 'tutorial.bill.row' : 'tutorial.bill.rowPlain', acts: true },
      { spot: { css: program('inbox') }, say: 'tutorial.bill.program' },
      { spot: { css: COMPUTER }, say: 'tutorial.bill.computer' },
    ],
  };
}

function sendProposal(state: GameState, task: Task): Advice {
  const proposal = state.proposals.find(({ id }) => id === task.proposalId)!;
  const dear = totalOf(proposal.lines) > totalOf(proposal.suggested);
  const card = `.proposals-card[data-card="${state.seed}:${proposal.id}"]`;
  return {
    id: `proposal:${task.id}`, mood: 'pleased', params: paramsOf(state, task), say: 'tutorial.proposal.computer',
    steps: [
      // While a price is typed and not saved, nothing can be sent.
      { spot: { css: `${card} .proposals-draft .primary` }, say: 'tutorial.proposal.save', acts: true },
      { spot: { css: `${card} .proposals-task .primary` }, say: dear ? 'tutorial.proposal.dear' : 'tutorial.proposal.row', acts: true },
      { spot: { css: program('proposals') }, say: 'tutorial.proposal.program' },
      { spot: { css: COMPUTER }, say: 'tutorial.proposal.computer' },
    ],
  };
}

/** A problem that waits for a bill is not solved at the building: the bill brings the supply back. */
function fixIssue(state: GameState, task: Task): Advice {
  const root = rootOf(state, task);
  if (root.kind === 'bill') {
    const pay = payBill(state, root);
    return { ...pay, id: `cut:${root.id}`, mood: 'grumpy', steps: pay.steps.map((step) => ({ ...step, say: 'tutorial.issue.cut' })), say: 'tutorial.issue.cut', params: { ...pay.params, issue: taskName(task) } };
  }
  const severe = isSevere(root);
  const advice = atBuilding(
    state, root, 'issue',
    severe ? { row: 'tutorial.severe.row', way: 'tutorial.severe.way' } : { row: 'tutorial.issue.row', way: 'tutorial.issue.way' },
    severe ? 'cross' : 'grumpy',
  );
  return { ...advice, params: { ...advice.params, anger: SEVERITIES[ISSUES[root.issue!].severity].angerPerDayLate } };
}

function teach(state: GameState, lesson: TaskLesson, task: Task): Advice {
  switch (lesson) {
    case 'bill': return payBill(state, task);
    case 'cleaning': return atBuilding(state, task, 'cleaning', { row: 'tutorial.cleaning.row', way: 'tutorial.cleaning.way' }, 'calm');
    case 'issue': return fixIssue(state, task);
    case 'proposal': return sendProposal(state, task);
  }
}

const still = (id: string, say: CopyKey, params: CopyParams = {}, mood: Mood = 'calm'): Advice =>
  ({ id, say, mood, steps: [], params: { ...controls(), ...params } });

/** Lists shorter than this need no advice on where to begin. */
const MANY = 4;

/** Something the player has already learnt to do, or that explains itself. */
function remind(state: GameState, task: Task, count: number): Advice {
  const { kind } = task as { kind: Exclude<Task['kind'], 'meeting'> };
  const way = kind === 'proposal' ? sendProposal(state, task) : task.place === 'shop' ? payBill(state, task)
    : atBuilding(state, task, kind, { row: 'tutorial.way.computer', way: 'tutorial.way.computer' }, 'calm');
  const say: CopyKey = count >= MANY ? 'tutorial.todo.many' : `tutorial.todo.${kind}`;
  return { ...way, id: `todo:${task.id}`, quiet: true, mood: 'calm', say, steps: way.steps.map((step) => ({ ...step, say })), params: { ...way.params, count } };
}

/** Nothing to learn right now: what else there is to do, or what is coming. */
function meanwhile(state: GameState, lesson: TaskLesson, free: readonly Task[]): Advice {
  if (free[0]) return remind(state, free[0], free.length);
  if (state.tasks.some(({ kind }) => kind === KIND_OF[lesson])) return { ...still(`team:${lesson}`, 'tutorial.team', {}, 'pleased'), quiet: true };
  if (lesson === 'bill') return { ...still('wait:bill', 'tutorial.wait.bill', { day: weekdayName(TASKS.bill.weekday) }), quiet: true };
  return { ...still(`wait:${lesson}`, `tutorial.wait.${lesson}`), quiet: true };
}

/** Null when the guide has nothing to say. */
export function adviceFor(state: GameState, { done, over }: Learnt): Advice | null {
  const { phase, meeting, player, tasks, buildings } = state;
  if (over || meeting || phase === 'gameOver') return null;
  const left = LESSONS.filter((lesson) => !done.includes(lesson));
  if (phase === 'choosingShop') {
    if (!left.includes('shop')) return null;
    return { ...still('shop', 'tutorial.shop', {}, 'pleased'), steps: [{ spot: { css: '.first-shop' }, say: 'tutorial.shop' }] };
  }
  const toLearn = left.filter(isTaskLesson);
  if (toLearn.length === 0) return still('end', 'tutorial.end', {}, 'pleased');

  const doing = player.job && tasks.find(({ id }) => id === player.job!.taskId);
  /** What the player could start, the shortest deadline first. */
  const free = tasks.filter(({ assignee, blockedBy }) => !assignee && !blockedBy).sort(byDeadline);
  const called = tasks.find(({ kind }) => kind === 'meeting');
  if (called && doing !== called) return atBuilding(state, called, 'meeting', { row: 'tutorial.meeting', way: 'tutorial.meeting' }, 'cross');
  if (doing) {
    const lesson = toLearn.find((one) => KIND_OF[one] === doing.kind);
    if (called) return still('meeting:going', 'tutorial.doing.meeting', {}, 'grumpy');
    return lesson ? still(`doing:${doing.id}`, `tutorial.doing.${lesson}`, {}, 'pleased') : { ...still('busy', 'tutorial.doing.other'), quiet: true };
  }

  const open = (lesson: TaskLesson): Task | undefined =>
    tasks.filter((task) => task.kind === KIND_OF[lesson] && !rootOf(state, task).assignee).sort(byDeadline)[0];
  const severe = toLearn.includes('issue') && tasks.find((task) => isSevere(task) && !rootOf(state, task).assignee);
  if (severe) return fixIssue(state, severe);
  for (const lesson of toLearn) {
    const task = open(lesson);
    if (task) return teach(state, lesson, task);
  }
  if (buildings.length === 0) return still('homeless', 'tutorial.homeless', {}, 'grumpy');
  return meanwhile(state, toLearn[0]!, free);
}
