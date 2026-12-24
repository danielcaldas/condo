// Where people are shown when they are not on their way. Pure.
//
// Working at a building: in front of its door, two at most. With nothing to do: in front of their shop,
// four at most. The others are inside, so a big company never makes a crowd. Paperwork is done inside the
// shop, and who is absent or off duty is at home. The player is always shown.
import type { Actor, GameState, Id, Lot, Tile, Worker } from '../../../contracts/types.ts';
import { isOnDuty } from '../../../rules/work.ts';
import type { Place } from './lane.ts';

type Company = Pick<GameState, 'buildings' | 'shops' | 'tasks' | 'player' | 'tick'>;

export interface Standing {
  lot: Lot | null;
  tile: Tile;
  working: boolean;
  /** The lot is a building they came to, where their car is parked; not a shop. */
  atBuilding: boolean;
  /** In front of the door, if there is room. */
  outside: boolean;
}

const keyOf = ({ x, y }: Tile): string => `${x},${y}`;

/** Which lots people use, looked up by tile. Make a new one when the lots change. */
export interface Places {
  shopAt(tile: Tile): Lot | null;
  /** The shop or building used from this tile. */
  lotAt(tile: Tile): Lot | null;
  lotOf(buildingId: Id): Lot | null;
}

export function findPlaces({ buildings, shops }: Pick<Company, 'buildings' | 'shops'>, lots: ReadonlyMap<Id, Lot>): Places {
  const shopLots = shops.flatMap(({ lotId }) => lots.get(lotId) ?? []);
  const byBuilding = new Map(buildings.flatMap(({ id, lotId }) => {
    const lot = lots.get(lotId);
    return lot ? [[id, lot] as const] : [];
  }));
  const shopBy = new Map(shopLots.map((lot) => [keyOf(lot.access), lot]));
  const anyBy = new Map([...byBuilding.values(), ...shopLots].map((lot) => [keyOf(lot.access), lot]));
  return {
    shopAt: (tile) => shopBy.get(keyOf(tile)) ?? null,
    lotAt: (tile) => anyBy.get(keyOf(tile)) ?? null,
    lotOf: (id) => byBuilding.get(id) ?? null,
  };
}

/** What someone at `actor.pos` is doing, or has come to do. */
export function standingOf(state: Company, actor: Actor | Worker, places: Places): Standing {
  const { pos: tile, job } = actor;
  const isPlayer = actor.id === state.player.id;
  if (job) {
    const task = state.tasks.find(({ id }) => id === job.taskId);
    const building = task?.place === 'site' && task.buildingId ? places.lotOf(task.buildingId) : null;
    if (building) return { lot: building, tile, working: true, atBuilding: true, outside: true };
    return { lot: places.shopAt(tile), tile, working: true, atBuilding: false, outside: isPlayer };
  }
  const lot = places.shopAt(tile) ?? places.lotAt(tile);
  const free = 'stars' in actor && isOnDuty(actor, state.tick);
  return { lot, tile, working: false, atBuilding: lot?.kind === 'building', outside: isPlayer || free };
}

/** Along the front of the lot, on both sides of its middle, where the player stands. */
const SPOTS = [0.2, -0.2, 0.38, -0.38] as const;
export const ROOM = { working: 2, idle: 4 } as const;
/** Places for cars on one side of the road at a building, and how far from the door each is, to keep it in sight. */
export const PARKING = 2;
const CLEAR = 0.45;

/** In front of a lot, or on the pavement of the road when there is none. Spot 0 is the player's. */
export function doorstep(lot: Lot | null, access: Tile, spot: number): Place {
  const [dx, dy] = lot ? [lot.tile.x - lot.access.x, lot.tile.y - lot.access.y] : [0, -1];
  const along = spot === 0 ? 0 : SPOTS[spot - 1]!;
  const out = spot === 0 ? 0.36 : 0.41;
  return {
    x: access.x + 0.5 + dx * out + Math.abs(dy) * along,
    y: access.y + 0.5 + dy * out + Math.abs(dx) * along,
    // Everybody shows their face: they look across the road, or along it when that would be away from us.
    way: dx === -1 || dy === 1 ? 2 : 0,
  };
}

/** Tiles past the door that a car stops in the first place, and before it in the second. */
export const parkingRoom = (spot: number): number => (spot === 1 ? CLEAR : -CLEAR);

/** Beside the kerb, on the right of a road going `way`. */
export function parkingSpot(tile: Tile, way: number, spot: number): Place {
  const along = parkingRoom(spot);
  const [dx, dy] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[way / 2]!;
  return { x: tile.x + 0.5 + dx * along - dy * 0.24, y: tile.y + 0.5 + dy * along + dx * 0.24, way };
}

/** The way a car faces that has the lot on its right. */
export function parkingWay(lot: Lot | null): number {
  if (!lot) return 0;
  const [dx, dy] = [lot.tile.x - lot.access.x, lot.tile.y - lot.access.y];
  return dx === 1 ? 4 : dx === -1 ? 0 : dy === 1 ? 2 : 6;
}

/** Gives the few spots in front of each door to whoever came first, for as long as they stay. */
export interface Queue {
  /** The spot of this person from 1 up, or 0 when it is full and they are inside. */
  take(door: string, id: Id, room: number): number;
  leave(id: Id): void;
}

export function createQueue(): Queue {
  const spots = new Map<string, (Id | undefined)[]>();
  const at = new Map<Id, string>();
  const leave = (id: Id): void => {
    const door = at.get(id);
    if (door === undefined) return;
    at.delete(id);
    const taken = spots.get(door)!;
    taken[taken.indexOf(id)] = undefined;
  };
  return {
    take(door, id, room) {
      if (at.get(id) === door) return spots.get(door)!.indexOf(id) + 1;
      leave(id);
      let taken = spots.get(door);
      if (!taken) spots.set(door, taken = []);
      for (let i = 0; i < room; i += 1) {
        if (taken[i] !== undefined) continue;
        taken[i] = id;
        at.set(id, door);
        return i + 1;
      }
      return 0;
    },
    leave,
  };
}
