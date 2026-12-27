// Development only: the real map on a made-up town, with a few controls. Run `npm run dev` and open
// /src/town/view/dev/street.html?seed=7&districts=9&x=12&y=8
//   buildings=1     how many, instead of nearly every lot
//   x, y            tile to look at, instead of the first building's street
//   highlight       marks the free shop lots at once
//   bare            hides the controls, for screenshots
//   trouble         everything that can go wrong, one thing at each building; trouble=fire,deadLight
//                   puts just these, together, at every building
//   anger=60        how cross the neighbours are; without a number, more from one building to the next
//   game=busy       a sample game (early, busy or huge) played by the real engine, instead of a still town
//   vehicles=1      with this vehicle upgrade
//   speed=4         played this many times as fast
// The production build starts from index.html and never reaches this file.
import { ISSUES } from '../../../config/balance.ts';
import type { Command } from '../../../contracts/api.ts';
import type { Building, GameState, IssueType, Size } from '../../../contracts/types.ts';
import type { TownView } from '../../../contracts/view.ts';
import { businessModule } from '../../../engine/business/index.ts';
import { coreModule } from '../../../engine/core/index.ts';
import { createEngine } from '../../../engine/engine.ts';
import { createBaseState } from '../../../engine/helpers.ts';
import { troubleModule } from '../../../engine/trouble/index.ts';
import { makeIssue, makeTask } from '../../../testing/make.ts';
import { makeSample, type SampleName } from '../../../testing/samples.ts';
import { generateDistrict } from '../../generator.ts';
import { pick, randomForText } from '../hash.ts';
import { createTownView } from '../view.ts';

const query = new URLSearchParams(location.search);
const number = (name: string, fallback: number): number => Number(query.get(name) ?? fallback);
const seed = number('seed', 7);
const sizes: readonly Size[] = ['S', 'S', 'M', 'M', 'L'];
const game = query.get('game') as SampleName | null;
const state: GameState = game ? makeSample(game) : createBaseState(seed);
if (query.has('vehicles')) state.vehicleLevel = number('vehicles', 0);
if (!game) state.town.districts = Array.from({ length: number('districts', 1) }, (_, i) => generateDistrict(seed, i));
const lots = (): GameState['town']['districts'][number]['lots'] => state.town.districts.flatMap((district) => district.lots);
const buildingOn = (id: string): Building => ({
  id: `building-${id}`, nameIndex: 0, lotId: id, size: pick(randomForText(`size ${id}`), sizes),
  features: [], weeklyFeeCents: 0, anger: 0, angerLog: [],
});
const breakThings = (building: Building, issues: readonly IssueType[]): void => {
  for (const issue of issues) state.tasks.push(makeIssue({ id: `dev-${state.tasks.length}`, buildingId: building.id, issue, createdTick: state.tick, dueTick: state.tick + 300 }));
};
if (!game) {
  state.tick = 1000;
  const sites = lots().filter(({ kind }) => kind === 'building');
  state.buildings = sites.slice(0, number('buildings', sites.length - 2)).map(({ id }) => buildingOn(id));
  state.shops = lots().filter(({ kind }) => kind === 'shop').slice(0, query.has('highlight') ? 0 : 2).map(({ id }) => ({ id: `shop-${id}`, lotId: id }));
  state.player.pos = { ...lots().find(({ id }) => id === state.buildings[0]?.lotId)?.access ?? { x: 0, y: 0 } };
}
const free = (kind: 'building' | 'shop'): string[] => {
  const used = new Set([...state.buildings, ...state.shops].map(({ lotId }) => lotId));
  return lots().filter((lot) => lot.kind === kind && !used.has(lot.id)).map(({ id }) => id);
};

const everyIssue = Object.keys(ISSUES) as IssueType[];
if (!game && query.has('trouble')) {
  const chosen = query.get('trouble')!.split(',').filter(Boolean) as IssueType[];
  state.buildings.forEach((building, i) => {
    const issue = everyIssue[i % (everyIssue.length + 3)];
    if (chosen.length || issue) breakThings(building, chosen.length ? chosen : [issue!]);
    else state.tasks.push(makeTask({ id: `dev-${state.tasks.length}`, buildingId: building.id, kind: (['cleaning', 'bill', 'meeting'] as const)[i % 3]!, createdTick: -9000 }));
  });
}
if (!game && query.has('anger')) state.buildings.forEach((building, i) => { building.anger = Number(query.get('anger') || Math.min(100, i * 9)); });

document.body.classList.toggle('bare', query.has('bare'));
const host = document.querySelector<HTMLElement>('#map')!;
const tools = document.querySelector<HTMLElement>('#tools')!;
const said = Object.assign(document.createElement('output'), { id: 'said', textContent: 'Click a building' });
const picked: string[] = [];
const say = (text: string): void => {
  picked.push(text);
  said.textContent = text;
};

let view: TownView | null = null;
const open = async (): Promise<void> => {
  view = await createTownView(host, {
    onSelectBuilding: (id) => say(`Building ${id}`),
    onSelectLot: (id) => say(`Lot ${id}`),
  });
  if (query.has('highlight')) view.highlightLots(free('shop'));
  if (query.has('x') || query.has('y')) view.focusOn({ x: number('x', 12), y: number('y', 12) }, wholeWindow());
};
const wholeWindow = () => ({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
const close = (): void => {
  view?.destroy();
  view = null;
};

const engine = createEngine([coreModule, troubleModule, businessModule]);
let commands: Command[] = [];
const send = (command: Command): void => { commands.push(command); };
/** As the app does it: ten ticks a second, a meeting apologised for at once so that the town goes on. */
let owed = 0;
let before = performance.now();
const play = (): void => {
  const now = performance.now();
  owed += Math.min(now - before, 500) * number('speed', 1);
  before = now;
  for (; owed >= 100; owed -= 100) {
    if (state.meeting) send({ type: 'answerComplaint', response: 'apologise' });
    engine.advance(state, commands);
    commands = [];
  }
};

const controls: Record<string, () => void> = {
  'Mark shop lots': () => view?.highlightLots(free('shop')),
  'Unmark': () => view?.highlightLots([]),
  'Go to a random building': () => {
    const { lotId } = state.buildings[Math.floor(Math.random() * state.buildings.length)]!;
    view?.focusOn(lots().find(({ id }) => id === lotId)!.tile, wholeWindow());
  },
  'Add building': () => {
    const [id] = free('building');
    if (id) state.buildings.push(buildingOn(id));
  },
  'Lose building': () => void state.buildings.pop(),
  'Break something': () => breakThings(pick(Math.random, state.buildings), [pick(Math.random, everyIssue)]),
  'Mend everything': () => void state.tasks.splice(0),
  'Annoy everybody': () => { for (const building of state.buildings) building.anger = Math.min(100, building.anger + 15); },
  'Open shop': () => {
    const [id] = free('shop');
    if (id) state.shops.push({ id: `shop-${id}`, lotId: id });
  },
  'Open district': () => void state.town.districts.push(generateDistrict(state.seed, state.town.districts.length)),
  'Close / reopen map': () => { if (view) close(); else void open(); },
  ...(game ? {
    'Pause / go on': () => send({ type: 'setPaused', paused: !state.paused }),
    'Send me to work': () => {
      const open = state.tasks.filter(({ assignee, blockedBy }) => assignee === null && blockedBy === null);
      const task = open[Math.floor(Math.random() * open.length)];
      if (task) send({ type: 'startTask', taskId: task.id });
    },
    'Stop me': () => send({ type: 'abandonTask' }),
    'Buy vehicles': () => { state.cashCents += 1_000_000; send({ type: 'upgradeVehicles' }); },
  } : {}),
};
for (const [name, run] of Object.entries(controls)) {
  const button = Object.assign(document.createElement('button'), { textContent: name });
  button.addEventListener('click', run);
  tools.append(button);
}
tools.append(said);

const frame = (): void => {
  if (game) play();
  view?.render(state);
  requestAnimationFrame(frame);
};
await open();
frame();
document.body.dataset.ready = 'true';
Object.assign(window, { town: { state, picked, send, open, close, view: () => view, render: () => view?.render(state) } });
