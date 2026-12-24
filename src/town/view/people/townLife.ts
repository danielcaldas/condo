// The traffic and the passers-by of every district in view, drawn from ambient.ts.
import { TOWN } from '../../../config/balance.ts';
import type { District } from '../../../contracts/types.ts';
import type { Box } from '../camera.ts';
import { project } from '../iso.ts';
import type { TownLayers } from '../layers.ts';
import type { Art } from '../sprites.ts';
import { placeOf, trafficOf, type Traffic } from './ambient.ts';
import { passerPicture, trafficPicture } from './cast.ts';
import { createFigure, type Figure } from './figure.ts';

/** From further away than this they would be a few pixels wide, and are not drawn. */
const [PASSER_ZOOM, CAR_ZOOM] = [0.16, 0.07];
/** World pixels that cars and people reach past the ground of their district. */
const REACH = 100;
/** Steps in a tile, and how high a passer-by bounces on each, in tiles. */
const [PACE, BOUNCE] = [7.5, 0.012];

export interface TownLife {
  /** Exactly these districts have a life. */
  open(seed: number, districts: readonly District[]): void;
  /** `life` in seconds. `still`, for reduced motion, leaves only people, and they stand. Returns whether the map changed. */
  update(life: number, box: Box, zoom: number, size: number, still: boolean, parked: ReadonlySet<number>): boolean;
  destroy(): void;
}

interface Quarter { district: District; box: Box; traffic: Traffic; figures: Figure[]; shown: boolean }

export function createTownLife(art: Art, layers: TownLayers): TownLife {
  let quarters: Quarter[] = [];
  const close = (): void => {
    for (const { figures } of quarters) for (const figure of figures) figure.destroy();
    quarters = [];
  };
  return {
    open(seed, districts) {
      if (quarters.some(({ district }, i) => district !== districts[i])) close();
      for (const district of districts.slice(quarters.length)) {
        quarters.push({ district, box: groundBox(district), traffic: trafficOf(seed, district), figures: [], shown: false });
      }
    },
    update(life, box, zoom, size, still, parked) {
      let changed = false;
      for (const quarter of quarters) {
        const { box: { left, top, right, bottom }, traffic: { cars, passers } } = quarter;
        const inView = left < box.right && box.left < right && top < box.bottom && box.top < bottom;
        if (!inView && !quarter.shown) continue;
        quarter.shown = inView;
        if (quarter.figures.length === 0) quarter.figures = [...cars, ...passers].map(() => createFigure(art, layers));
        const { figures } = quarter;
        cars.forEach((car, i) => {
          const figure = figures[i]!;
          if (inView && !still && zoom >= CAR_ZOOM) {
            const place = placeOf(car, life, parked);
            if (!car.taxi) figure.tint = car.paint;
            changed = figure.show(place, trafficPicture(car.taxi, place.way), size) || changed;
          } else figure.hide();
          changed = figure.tick(0, true) || changed;
        });
        passers.forEach((passer, i) => {
          const figure = figures[cars.length + i]!;
          if (inView && zoom >= PASSER_ZOOM) {
            const now = still ? 0 : life;
            const steps = (passer.start + passer.speed * now) * PACE;
            const place = placeOf(passer, now);
            const hop = still ? 0 : BOUNCE * Math.abs(Math.sin(steps * Math.PI));
            changed = figure.show(place, passerPicture(passer.look, Math.floor(steps), place.way), size, hop) || changed;
          } else figure.hide();
          changed = figure.tick(0, true) || changed;
        });
      }
      return changed;
    },
    destroy: close,
  };
}

function groundBox({ origin: { x, y } }: District): Box {
  const size = TOWN.districtTiles;
  return {
    left: project(x, y + size).x - REACH, right: project(x + size, y).x + REACH,
    top: project(x, y).y - REACH, bottom: project(x + size, y + size).y + REACH,
  };
}
