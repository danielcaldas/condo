// Development only: the real map on a made-up town, with a few controls. Run `npm run dev` and open
// /src/town/view/dev/street.html?seed=7&districts=9&x=12&y=8
//   buildings=1     how many, instead of nearly every lot
//   x, y            tile to look at, instead of the first building's street
//   highlight       marks the free shop lots at once
//   bare            hides the controls, for screenshots
// The production build starts from index.html and never reaches this file.
import type { Building, GameState, Size } from '../../../contracts/types.ts';
import type { TownView } from '../../../contracts/view.ts';
import { generateDistrict } from '../../generator.ts';
import { pick, randomForText } from '../hash.ts';
import { createTownView } from '../view.ts';

const query = new URLSearchParams(location.search);
const number = (name: string, fallback: number): number => Number(query.get(name) ?? fallback);
const seed = number('seed', 7);
const sizes: readonly Size[] = ['S', 'S', 'M', 'M', 'L'];
const districts = Array.from({ length: number('districts', 1) }, (_, i) => generateDistrict(seed, i));
const lots = (): GameState['town']['districts'][number]['lots'] => districts.flatMap((district) => district.lots);
const buildingOn = (id: string): Building => ({
  id: `building-${id}`, nameIndex: 0, lotId: id, size: pick(randomForText(`size ${id}`), sizes),
  features: [], weeklyFeeCents: 0, anger: 0, angerLog: [],
});
const sites = lots().filter(({ kind }) => kind === 'building');
const buildings = sites.slice(0, number('buildings', sites.length - 2)).map(({ id }) => buildingOn(id));
const shops = lots().filter(({ kind }) => kind === 'shop').slice(0, query.has('highlight') ? 0 : 2).map(({ id }) => ({ id: `shop-${id}`, lotId: id }));
// The map reads only these.
const state = { seed, town: { seed, districts }, buildings, shops } as unknown as GameState;
const free = (kind: 'building' | 'shop'): string[] => {
  const used = new Set([...buildings, ...shops].map(({ lotId }) => lotId));
  return lots().filter((lot) => lot.kind === kind && !used.has(lot.id)).map(({ id }) => id);
};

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
  if (query.has('x') || query.has('y')) view.focusOn({ x: number('x', 12), y: number('y', 12) });
};
const close = (): void => {
  view?.destroy();
  view = null;
};

const controls: Record<string, () => void> = {
  'Mark shop lots': () => view?.highlightLots(free('shop')),
  'Unmark': () => view?.highlightLots([]),
  'Go to a random building': () => {
    const { lotId } = buildings[Math.floor(Math.random() * buildings.length)]!;
    view?.focusOn(lots().find(({ id }) => id === lotId)!.tile);
  },
  'Add building': () => {
    const [id] = free('building');
    if (id) buildings.push(buildingOn(id));
  },
  'Lose building': () => void buildings.pop(),
  'Open shop': () => {
    const [id] = free('shop');
    if (id) shops.push({ id: `shop-${id}`, lotId: id });
  },
  'Open district': () => void districts.push(generateDistrict(seed, districts.length)),
  'Close / reopen map': () => { if (view) close(); else void open(); },
};
for (const [name, run] of Object.entries(controls)) {
  const button = Object.assign(document.createElement('button'), { textContent: name });
  button.addEventListener('click', run);
  tools.append(button);
}
tools.append(said);

const frame = (): void => {
  view?.render(state);
  requestAnimationFrame(frame);
};
await open();
frame();
document.body.dataset.ready = 'true';
Object.assign(window, { town: { state, picked, open, close, view: () => view, render: () => view?.render(state) } });
