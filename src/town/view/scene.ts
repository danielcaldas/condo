// Turns the town into a list of things to draw. Pure: PixiJS only shows the result (sprites.ts).
import { TOWN } from '../../config/balance.ts';
import type { Building, District, Id, Lot, Shop, Tile } from '../../contracts/types.ts';
import { depthAt } from './depth.ts';
import { project } from './iso.ts';
import { piece, type Piece } from './parts.ts';
import { buildingPieces, buildingShadow, type Face } from './recipe.ts';
import { dressDistrict, dressMeadow, type Prop } from './scenery.ts';
import { roadMap } from './streets.ts';

/** Something standing on the map. `x`, `y` are world pixels of its middle on the ground. */
export interface Thing {
  x: number;
  y: number;
  depth: number;
  pieces: Piece[];
  /** Set on what the player can point at. */
  lotId?: Id;
  buildingId?: Id;
}
export interface Scene {
  /** Flat, never overlapping, drawn first. */
  ground: Piece[];
  /** On top of the ground, under everything that stands. */
  shadows: Piece[];
  things: Thing[];
}

/** Meadow drawn around the open districts, so the town never ends in a hard edge. */
const OUTSKIRTS = 8;
/** Tiles covered by one image of lawn. */
const LAWN = 4;
export const SHADOW_STRENGTH = 0.8;

export interface SceneInput { seed: number; districts: readonly District[]; buildings: readonly Building[]; shops: readonly Shop[] }

export function buildScene({ seed, districts, buildings, shops }: SceneInput): Scene {
  const size = TOWN.districtTiles;
  const roads = roadMap(districts);
  const scene: Scene = { ground: [], shadows: [], things: [] };
  const lay = (name: string, x: number, y: number): void => { scene.ground.push(piece(name, x, y)); };
  const shade = (name: string, x: number, y: number): void => { scene.shadows.push({ ...piece(name, x, y), alpha: SHADOW_STRENGTH }); };
  const stand = (x: number, y: number, pieces: Piece[], extra: Partial<Thing> = {}): void => {
    scene.things.push({ ...project(x, y), depth: depthAt(x, y), pieces, ...extra });
  };
  const place = (tile: { x: number; y: number }, { name, u, v, depth }: Prop): void => {
    const [x, y] = [tile.x + u, tile.y + v];
    shade(`${name}-shadow`, x, y);
    stand(x, y, [piece(name)], depth === undefined ? {} : { depth: tile.x + tile.y + depth });
  };

  for (const { origin } of districts) {
    for (let y = 0; y < size; y += LAWN) for (let x = 0; x < size; x += LAWN) lay('grass', origin.x + x + LAWN / 2, origin.y + y + LAWN / 2);
  }
  for (const { origin } of outskirts(districts, size)) {
    lay('grass', origin.x + LAWN / 2, origin.y + LAWN / 2);
    for (const { tile, props } of dressMeadow(seed, origin, LAWN)) for (const prop of props) place(tile, prop);
  }
  const buildingOn = new Map(buildings.map((building) => [building.lotId, building]));
  const shopOn = new Set(shops.map(({ lotId }) => lotId));
  for (const district of districts) {
    for (const { x, y } of district.roads) lay(`road-${roads.mask(x, y)}`, x + 0.5, y + 0.5);
    for (const { tile, ground, props } of dressDistrict(seed, district, roads, size)) {
      if (ground) lay(ground, tile.x + 0.5, tile.y + 0.5);
      for (const prop of props) place(tile, prop);
    }
    for (const lot of district.lots) {
      const [x, y] = [lot.tile.x + 0.5, lot.tile.y + 0.5];
      const building = buildingOn.get(lot.id);
      if (building) {
        lay('plot', x, y);
        scene.shadows.push({ ...at(buildingShadow(building.id, building.size), x, y), alpha: SHADOW_STRENGTH });
        stand(x, y, buildingPieces(building.id, building.size, frontOf(lot)), { lotId: lot.id, buildingId: building.id });
      } else if (shopOn.has(lot.id)) {
        lay('plot', x, y);
        shade('shop-shadow', x, y);
        stand(x, y, [piece('shop')], { lotId: lot.id });
      } else {
        stand(x, y, [piece('vacant')], { lotId: lot.id });
      }
    }
  }
  scene.things.sort((a, b) => a.depth - b.depth);
  return scene;
}

/** Lawn-sized cells near a district but in none. */
function outskirts(districts: readonly District[], size: number): { origin: Tile }[] {
  const inside = new Set<string>();
  const around = new Map<string, { origin: Tile }>();
  const cells = (from: Tile, margin: number, visit: (key: string, origin: Tile) => void): void => {
    for (let y = from.y - margin; y < from.y + size + margin; y += LAWN) {
      for (let x = from.x - margin; x < from.x + size + margin; x += LAWN) visit(`${x},${y}`, { x, y });
    }
  };
  for (const { origin } of districts) cells(origin, 0, (key) => inside.add(key));
  for (const { origin } of districts) cells(origin, OUTSKIRTS, (key, cell) => around.set(key, { origin: cell }));
  return [...around].filter(([key]) => !inside.has(key)).map(([, cell]) => cell);
}

function at(what: Piece, x: number, y: number): Piece {
  const offset = project(x, y);
  return { ...what, x: what.x + offset.x, y: what.y + offset.y };
}

/** Doors go on a wall the player can see; only a road to the east turns them right. */
export const frontOf = ({ tile, access }: Lot): Face => (access.x > tile.x ? 'r' : 'l');
