// Development only: a filled district to look at. Run `npm run dev` and open
// /src/town/view/dev/street.html?seed=7&x=12&y=8&zoom=0.5 (tile in the middle, zoom 1 = art size).
// The production build starts from index.html and never reaches this file.
import { Application } from 'pixi.js';
import { TOWN } from '../../../config/balance.ts';
import type { Building, Size } from '../../../contracts/types.ts';
import { generateDistrict } from '../../generator.ts';
import { pick, randomForText } from '../hash.ts';
import { project } from '../iso.ts';
import { buildScene } from '../scene.ts';
import { loadArt, showScene } from '../sprites.ts';

const query = new URLSearchParams(location.search);
const number = (name: string, fallback: number): number => Number(query.get(name) ?? fallback);
const seed = number('seed', 7);
const districts = Array.from({ length: number('districts', 1) }, (_, i) => generateDistrict(seed, i));
const lots = districts.flatMap((district) => district.lots);
const sizes: readonly Size[] = ['S', 'S', 'S', 'M', 'M', 'L'];
const buildings = lots.filter(({ kind }) => kind === 'building').slice(0, -2).map(({ id }): Building => ({
  id: `building-${id}`, nameIndex: 0, lotId: id, size: pick(randomForText(`size ${id}`), sizes),
  features: [], weeklyFeeCents: 0, anger: 0, angerLog: [],
}));
const shops = lots.filter(({ kind }) => kind === 'shop').slice(0, 2).map(({ id }) => ({ id: `shop-${id}`, lotId: id }));

const app = new Application();
await app.init({ resizeTo: window, background: '#aab564', antialias: true, resolution: devicePixelRatio, autoDensity: true });
document.body.append(app.canvas);
const { world } = showScene(await loadArt(), buildScene({ seed, districts, buildings, shops }));
app.stage.addChild(world);

const middle = project(number('x', TOWN.districtTiles / 2), number('y', TOWN.districtTiles / 2));
const zoom = number('zoom', 0.5);
world.scale.set(zoom);
world.position.set(app.screen.width / 2 - middle.x * zoom, app.screen.height / 2 - middle.y * zoom);
app.render();
document.body.dataset.ready = 'true';
Object.assign(window, { app, world, districts, buildings });
