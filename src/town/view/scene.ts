// Turns the town into a list of things to draw. Pure: PixiJS only shows the result (sprites.ts).
import { TOWN } from '../../config/balance.ts';
import type { Building, District, Id, Lot, Shop, Tile } from '../../contracts/types.ts';
import { depthAt } from './depth.ts';
import { project } from './iso.ts';
import { piece, type Piece } from './parts.ts';
import { buildingPieces, buildingShadow, type Face } from './recipe.ts';
import { dressDistrict, dressMeadow, type Dressing, type Prop } from './scenery.ts';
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

/** A piece of the town that is drawn, and drawn again, on its own. */
export interface ScenePart {
  /** Changes exactly when the part must be built again. */
  signature: string;
  /** Where it starts: the first of its tiles. */
  tile: Tile;
  build(): Scene;
}
/** By a key that stays the same for the same place. */
export type SceneParts = Map<string, ScenePart>;

/** Meadow drawn around the open districts, so the town never ends in a hard edge. */
const OUTSKIRTS = 8;
/** Tiles covered by one image of lawn. */
const LAWN = 4;
export const SHADOW_STRENGTH = 0.8;

export interface SceneInput { seed: number; districts: readonly District[]; buildings: readonly Building[]; shops: readonly Shop[] }

/** Lawn, roads, gardens and the meadow around. A road tile changes when a neighbouring district joins it. */
export function landParts({ seed, districts }: Pick<SceneInput, 'seed' | 'districts'>): SceneParts {
  const size = TOWN.districtTiles;
  const roads = roadMap(districts);
  const parts: SceneParts = new Map();
  const outside = outskirts(districts, size);
  const lawn = (x: number, y: number): void => {
    parts.set(`lawn ${x},${y}`, { signature: '', tile: { x, y }, build: () => collect(({ lay }) => lay('grass', x + LAWN / 2, y + LAWN / 2)) });
  };
  for (const { origin } of districts) {
    for (let y = 0; y < size; y += LAWN) for (let x = 0; x < size; x += LAWN) lawn(origin.x + x, origin.y + y);
  }
  for (const { origin } of outside) lawn(origin.x, origin.y);
  for (const { origin } of outside) {
    parts.set(`meadow ${origin.x},${origin.y}`, {
      signature: `${seed}`,
      tile: origin,
      build: () => collect(({ place }) => {
        for (const { tile, props } of dressMeadow(seed, origin, LAWN)) for (const prop of props) place(tile, prop);
      }),
    });
  }
  for (const district of districts) {
    const { origin, type } = district;
    const lots = new Set(district.lots.map(({ tile }) => `${tile.x},${tile.y}`));
    // A whole district is dressed at once, and only when one of its tiles is needed.
    let dressed: Map<string, Dressing> | undefined;
    const dressing = (key: string): Dressing | undefined => {
      dressed ??= new Map(dressDistrict(seed, district, roads, size).map((made) => [`${made.tile.x},${made.tile.y}`, made]));
      return dressed.get(key);
    };
    for (let y = origin.y; y < origin.y + size; y += 1) {
      for (let x = origin.x; x < origin.x + size; x += 1) {
        const key = `${x},${y}`;
        if (lots.has(key)) continue;
        const road = roads.has(x, y) ? `road-${roads.mask(x, y)}` : null;
        parts.set(`tile ${key}`, {
          signature: `${seed} ${type} ${road}`,
          tile: { x, y },
          build: () => collect(({ lay, place }) => {
            const { ground = null, props = [] } = dressing(key) ?? {};
            const surface = road ?? ground;
            if (surface) lay(surface, x + 0.5, y + 0.5);
            for (const prop of props) place({ x, y }, prop);
          }),
        });
      }
    }
  }
  return parts;
}

/** Every lot: a building, a shop or an empty plot. */
export function lotParts({ districts, buildings, shops }: Omit<SceneInput, 'seed'>): SceneParts {
  const buildingOn = new Map(buildings.map((building) => [building.lotId, building]));
  const shopOn = new Set(shops.map(({ lotId }) => lotId));
  const parts: SceneParts = new Map();
  for (const lot of districts.flatMap((district) => district.lots)) {
    const [x, y] = [lot.tile.x + 0.5, lot.tile.y + 0.5];
    const building = buildingOn.get(lot.id);
    const use = building ? `building ${building.size} ${building.id}` : shopOn.has(lot.id) ? 'shop' : 'vacant';
    parts.set(lot.id, {
      signature: `${x},${y} ${frontOf(lot)} ${use}`,
      tile: lot.tile,
      build: () => collect(({ scene, lay, shade, stand }) => {
        if (building) {
          lay('plot', x, y);
          scene.shadows.push({ ...at(buildingShadow(building.id, building.size), x, y), alpha: SHADOW_STRENGTH });
          stand(x, y, buildingPieces(building.id, building.size, frontOf(lot)), { lotId: lot.id, buildingId: building.id });
        } else if (use === 'shop') {
          lay('plot', x, y);
          shade('shop-shadow', x, y);
          stand(x, y, [piece('shop')], { lotId: lot.id });
        } else {
          stand(x, y, [piece('vacant')], { lotId: lot.id });
        }
      }),
    });
  }
  return parts;
}

/** What to take away and what to build so that a drawn town, given by its signatures, becomes `wanted`. */
export function comparePlans(drawn: ReadonlyMap<string, string>, wanted: SceneParts): { remove: string[]; build: string[] } {
  const remove = [...drawn].filter(([key, signature]) => wanted.get(key)?.signature !== signature).map(([key]) => key);
  const build = [...wanted].filter(([key, { signature }]) => drawn.get(key) !== signature).map(([key]) => key);
  return { remove, build };
}

/** The whole town at once. */
export function buildScene(input: SceneInput): Scene {
  const whole: Scene = { ground: [], shadows: [], things: [] };
  for (const { build } of [...landParts(input).values(), ...lotParts(input).values()]) {
    const { ground, shadows, things } = build();
    whole.ground.push(...ground);
    whole.shadows.push(...shadows);
    whole.things.push(...things);
  }
  whole.things.sort((a, b) => a.depth - b.depth);
  return whole;
}

interface Collector {
  scene: Scene;
  lay(name: string, x: number, y: number): void;
  shade(name: string, x: number, y: number): void;
  stand(x: number, y: number, pieces: Piece[], extra?: Partial<Thing>): void;
  place(tile: Tile, prop: Prop): void;
}

function collect(fill: (collector: Collector) => void): Scene {
  const scene: Scene = { ground: [], shadows: [], things: [] };
  const lay = (name: string, x: number, y: number): void => { scene.ground.push(piece(name, x, y)); };
  const shade = (name: string, x: number, y: number): void => { scene.shadows.push({ ...piece(name, x, y), alpha: SHADOW_STRENGTH }); };
  const stand = (x: number, y: number, pieces: Piece[], extra: Partial<Thing> = {}): void => {
    scene.things.push({ ...project(x, y), depth: depthAt(x, y), pieces, ...extra });
  };
  const place = (tile: Tile, { name, u, v, depth }: Prop): void => {
    const [x, y] = [tile.x + u, tile.y + v];
    shade(`${name}-shadow`, x, y);
    stand(x, y, [piece(name)], depth === undefined ? {} : { depth: tile.x + tile.y + depth });
  };
  fill({ scene, lay, shade, stand, place });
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
