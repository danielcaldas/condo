// One person of the company on the map: driving along a route, or standing where they are.
import { Sprite, type Container } from 'pixi.js';
import type { Actor, GameState, Id, Movement, Tile, Worker } from '../../../contracts/types.ts';
import { hashText } from '../hash.ts';
import type { TownLayers } from '../layers.ts';
import type { Art } from '../sprites.ts';
import { parkedAt } from './ambient.ts';
import { ridingPicture, standingPicture, tradeOf, type Trade } from './cast.ts';
import { createFigure } from './figure.ts';
import type { Jumps } from './jumps.ts';
import { wayBetween, type Place } from './lane.ts';
import { doorstep, PARKING, parkingRoom, parkingSpot, parkingWay, ROOM, standingOf, type Places, type Queue, type Standing } from './places.ts';
import { createTrail, type Ground, type Manner, type Trip } from './trail.ts';

/** Seconds of half a movement at work. */
const STROKE = 0.36;

/** Someone on foot whose place changes by more tiles than this pops up in the new one. */
const NEW_PLACE = 0.5;

/** What everybody shares. */
export interface Stage {
  art: Art;
  layers: TownLayers;
  jumps: Jumps;
  queue: Queue;
  /** The places in the road where a company car stands now, for the traffic to go round. */
  parked: Set<number>;
}
/** One moment for everybody. */
export interface Moment {
  state: GameState;
  places: Places;
  /** The tick to show, a fraction included. */
  tick: number;
  seconds: number;
  /** Seconds the town has been alive. */
  life: number;
  /** How large the company is drawn. */
  size: number;
  still: boolean;
  /** Nothing before this is known: the map was just opened, or another game was loaded. */
  first: boolean;
}

export interface Member {
  /** Returns whether the map changed. */
  update(actor: Actor | Worker, moment: Moment): boolean;
  /** Where they are, and the upgrade of what they sit in, or null when they are on foot. */
  readonly at: Ground;
  readonly vehicle: number | null;
  destroy(): void;
}

/** `halo` lies on the ground under the player. */
export function createMember(id: Id, { art, layers, jumps, queue, parked }: Stage, halo: (() => Sprite) | null): Member {
  const trail = createTrail();
  const [onWheels, onFoot] = [createFigure(art, layers), createFigure(art, layers)];
  if (halo) for (const { under } of [onWheels, onFoot] as { under: Container }[]) under.addChild(halo());
  /** From -1 to 1 and the same for ever, so that people who do the same are not in the same place. */
  const own = halo ? 0 : (hashText(`own ${id}`) >>> 0) / 2 ** 31 - 1;
  const manner: Manner = halo ? { side: 0.1, lag: 0 } : { side: 0.09 + own * 0.03, lag: 0.6 + own * 0.6 };

  let trade: Trade = 'player';
  let trip: Trip | null = null;
  let jumped = false;
  let standing: Standing | null = null;
  /** The tick and the places `standing` was worked out for. */
  let known: { tick: number; places: Places } | null = null;
  /** Upgrade of the vehicle they set out with. */
  let level = 0;
  let car: { place: Place; key: number } | null = null;
  /** Where they are seen, for the next trip to start from. */
  let at: Ground = { x: 0, y: 0 };
  let riding = false;
  /** Where they stand, since they got out. */
  let stood: Ground | null = null;

  /** The place at the kerb that is theirs, from the moment they set out; 0 when all are taken or none is needed. */
  const placeForCar = (state: GameState, { atBuilding, lot }: Standing): number => {
    if (atBuilding && state.vehicleLevel > 0) return queue.take(`cars ${lot!.id}`, `car ${id}`, PARKING);
    queue.leave(`car ${id}`);
    return 0;
  };

  /** Whoever is done with a job stays at that door, with their car, until they set out. */
  const stay = (now: Standing): Standing =>
    (standing && !now.working && standing.lot ? { ...now, lot: standing.lot, atBuilding: standing.atBuilding } : now);

  const start = (movement: Movement, actor: Actor, { state, places, first }: Moment) => {
    const { path, teleportAfter } = movement.route;
    const door = (tile: Tile): Place => doorstep(places.shopAt(tile) ?? places.lotAt(tile), tile, 0);
    const to = path.at(-1)!;
    const site = standingOf(state, { ...actor, pos: to }, places);
    const kerb = placeForCar(state, site);
    return {
      seen: first ? null : at,
      manner,
      doors: {
        out: teleportAfter === null ? null : door(path[teleportAfter]!),
        in: teleportAfter === null ? null : door(path[teleportAfter + 1]!),
        ...(kerb > 0
          ? { end: parkingSpot(to, lastWay(path) ?? parkingWay(site.lot), kerb), short: Math.max(0, -parkingRoom(kerb)) }
          : { end: doorstep(site.lot, to, 0), short: 0 }),
      },
    };
  };

  const travel = (going: NonNullable<ReturnType<typeof trail.show>>, { state, size, first }: Moment): boolean => {
    if (trip !== trail.trip) {
      trip = trail.trip;
      level = state.vehicleLevel;
      // Whoever was under way before the map opened jumped unseen.
      jumped = first && going.jumped;
    }
    if (going.jumped && !jumped) {
      const { out, in: arrival } = trip!.doors;
      if (out) jumps.play(out, false, size);
      if (arrival) jumps.play(arrival, true, size);
      onWheels.vanish();
    }
    jumped = going.jumped;
    queue.leave(id);
    car = null;
    standing = null;
    riding = true;
    stood = null;
    at = going;
    onFoot.hide();
    return onWheels.show(going, ridingPicture(trade, level, going.way), size);
  };

  const rest = (actor: Actor | Worker, { state, places, life, size }: Moment): boolean => {
    // It takes a search through the tasks, so only when the engine has moved on.
    const now = standing && known?.tick === state.tick && known.places === places ? standing : stay(standingOf(state, actor, places));
    known = { tick: state.tick, places };
    if (standing?.lot !== now.lot || standing.working !== now.working) {
      queue.leave(id);
      car = null;
      const kerb = trail.halt ? 0 : placeForCar(state, now);
      if (kerb > 0) {
        const way = trail.arrival ?? parkingWay(now.lot);
        car = { place: parkingSpot(now.tile, way, kerb), key: parkedAt(now.tile, way) };
        level = trip && level > 0 ? level : state.vehicleLevel;
      }
    }
    standing = now;
    riding = false;
    let changed = false;
    if (car) changed = onWheels.show(car.place, ridingPicture(trade, level, car.place.way), size);
    else onWheels.hide();

    const spot = halo || !now.outside ? 0 : queue.take(now.lot?.id ?? `${now.tile.x},${now.tile.y}`, id, now.working ? ROOM.working : ROOM.idle);
    const place = trail.halt || doorstep(now.lot, now.tile, spot);
    at = car?.place ?? place;
    if (!halo && spot === 0) {
      queue.leave(id);
      onFoot.hide();
      return changed;
    }
    if (stood && Math.hypot(place.x - stood.x, place.y - stood.y) > NEW_PLACE) onFoot.vanish();
    stood = place;
    const stroke = now.working ? Math.floor(life / STROKE + (own + 1) * 5) : null;
    return onFoot.show(place, standingPicture(trade, place.way, stroke), size) || changed;
  };

  return {
    update(actor, moment) {
      if ('stars' in actor) trade = tradeOf(actor);
      const { state, tick, seconds, still, first } = moment;
      trail.follow(actor, state.tick, (movement) => start(movement, actor, moment));
      const going = trail.show(tick);
      let changed = false;
      if (going) changed = travel(going, moment);
      // For the engine they are on their next trip already; here they rest for a last moment.
      else if (!actor.movement || !standing) changed = rest(actor, moment);
      if (car) parked.add(car.key);
      for (const figure of [onWheels, onFoot]) changed = figure.tick(seconds, still || first) || changed;
      return changed;
    },
    // Beside their car, once they have got out.
    get at() { return riding || !car ? at : doorstep(standing!.lot, standing!.tile, 0); },
    get vehicle() { return riding ? level : null; },
    destroy() {
      queue.leave(id);
      queue.leave(`car ${id}`);
      onWheels.destroy();
      onFoot.destroy();
    },
  };
}

/** The way the last step of a path goes, or null when there is none or it is a jump. */
function lastWay(path: readonly Tile[]): number | null {
  const [a, b] = path.slice(-2);
  if (!a || !b || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) return null;
  return wayBetween(a, b);
}
