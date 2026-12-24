// Where one person of the company is shown, from the routes the engine gives them. Pure.
//
// The map is a moment behind the engine (clock.ts), so a new route is known before it has to be shown:
// a trail keeps the last trip and those still to come. The engine puts someone who is stopped back on the
// tile they last reached; the map lets them go on from where they were seen.
import type { Actor, Movement, Tile } from '../../../contracts/types.ts';
import { along, type Place } from './lane.ts';

export interface Ground { x: number; y: number }

/** How this person travels. */
export interface Manner {
  /** Tiles to the right of the middle of the road. */
  side: number;
  /** Tiles they hang back on the open road, so that people who leave together do not overlap. */
  lag: number;
}
/** Where a trip leaves the road. */
export interface Doors {
  /** Of the shop they jump from and the one they arrive in. */
  out: Ground | null;
  in: Ground | null;
  /** Of the place they are going to, and how many tiles before the end of the road they turn to it. */
  end: Ground | null;
  short: number;
}

export interface Trip {
  movement: Movement;
  /** Tiles of an earlier trip that lead to the route, then the route. */
  path: Tile[];
  lead: number;
  start: number;
  ticks: number;
  distance: number;
  /** As in Route, but in `path`. */
  jump: number | null;
  /** They were stopped at this tick. */
  cut: number;
  /** Tiles ahead of the route's first tile at the start; made up for over the first `settle` tiles. */
  join: number;
  settle: number;
  /** From the lane to where they were really seen at the start. */
  off: Ground;
  manner: Manner;
  doors: Doors;
}

export interface Travelling extends Place {
  /** They have gone through the teleport of this trip. */
  jumped: boolean;
}

/** Tiles over which someone gets from a door to the lane, or back. */
const STEP_OUT = 0.5;
/** The same for the leftover distance to where they were seen. */
const DRIFT = 0.75;
/** Tiles after which a person has caught up with the route. */
const SETTLE = 3;
/** Someone seen further than this from the start of a new trip was somewhere the map missed. */
const ELSEWHERE = 2.5;
/** From the middle of the road to the pavement. */
const KERB = 0.4;

const share = (value: number): number => Math.min(Math.max(value, 0), 1);
const ease = (value: number): number => share(value) ** 2 * (3 - 2 * share(value));
const towards = (place: Place, to: Ground, part: number): void => {
  place.x += (to.x - place.x) * part;
  place.y += (to.y - place.y) * part;
};

const endOf = (trip: Trip): number => Math.min(trip.start + trip.ticks, trip.cut);

/** Where the trip is at this tick, as a place on its path and as the engine's own count of tiles. */
function progress(trip: Trip, tick: number) {
  const { path, lead, jump, distance, start, ticks, join, settle, manner } = trip;
  const walked = distance * share((Math.min(tick, trip.cut) - start) / ticks);
  const jumped = jump !== null && walked > jump - lead;
  const index = lead + walked + (jumped ? 1 : 0);
  const first = jumped ? jump + 1 : 0;
  const last = jumped || jump === null ? path.length - 1 : jump;
  const at = join !== 0 && !jumped
    ? index + join * (1 - share(walked / settle))
    : index - manner.lag * share(Math.min(index - Math.max(first, lead), last - index) / 2);
  return { walked, jumped, index, first, last, at };
}

function travelling(trip: Trip, tick: number): Travelling {
  const { path, off, doors, manner } = trip;
  const { walked, jumped, first, last, at: reached } = progress(trip, tick);
  const isLast = jumped || trip.jump === null;
  const stop = isLast ? Math.max(first, last - doors.short) : last;
  const at = Math.min(reached, stop);
  const place = along(path, at, manner.side, first, last);
  if (jumped) {
    if (doors.in) towards(place, doors.in, 1 - ease((at - first) / STEP_OUT));
  } else {
    const left = 1 - share(walked / DRIFT);
    place.x += off.x * left;
    place.y += off.y * left;
  }
  const door = isLast ? doors.end : doors.out;
  if (door) towards(place, door, 1 - ease((stop - at) / STEP_OUT));
  return { ...place, jumped };
}

const sameTile = (a: Tile | undefined, b: Tile | undefined): boolean => a !== undefined && b !== undefined && a.x === b.x && a.y === b.y;

/** The new trip as it follows on from the one before, which it ends. */
function follow(before: Trip | null, movement: Movement, start: number, seen: Ground | null, manner: Manner, doors: Doors): Trip {
  const { route, totalTicks: ticks } = movement;
  const trip: Trip = {
    movement, path: route.path, lead: 0, start, ticks, distance: route.distance, jump: route.teleportAfter,
    cut: Infinity, join: 0, settle: 1, off: { x: 0, y: 0 }, manner, doors,
  };
  const from = seen ?? (before && travelling(before, start));
  if (before && Math.min(before.cut, start) < before.start + before.ticks) {
    // Stopped on the way. `reached` is the tile where the engine left them.
    before.cut = Math.min(before.cut, start);
    const { path } = before;
    const { index, at, first } = progress(before, start);
    const reached = Math.floor(index);
    const ahead = at - reached;
    if (sameTile(path[reached], route.path[0])) {
      const goesOn = sameTile(path[reached + 1], route.path[1]);
      // They turn round and go back to that tile first.
      if (ahead > 0 && !goesOn) Object.assign(trip, { path: [path[reached + 1]!, ...route.path], lead: 1, join: -ahead });
      else if (ahead > 0) trip.join = ahead;
      else {
        const lead = path.slice(Math.max(first, Math.floor(at)), reached);
        Object.assign(trip, { path: [...lead, ...route.path], lead: lead.length, join: ahead });
      }
      if (trip.jump !== null) trip.jump += trip.lead;
      const open = route.teleportAfter ?? route.path.length - 1;
      trip.settle = Math.min(SETTLE, open);
      if (open === 0) trip.join = 0;
    }
  }
  if (from) {
    const { at, last } = progress(trip, start);
    const lane = along(trip.path, at, manner.side, 0, last);
    const off = { x: from.x - lane.x, y: from.y - lane.y };
    if (Math.hypot(off.x, off.y) < ELSEWHERE) trip.off = off;
  }
  return trip;
}

/** Whether these are one and the same trip: a copied or loaded state holds other objects. */
const isSame = (trip: Trip, { route, totalTicks }: Movement, start: number): boolean =>
  trip.start === start && trip.ticks === totalTicks && trip.distance === route.distance
  && sameTile(trip.movement.route.path[0], route.path[0]) && sameTile(trip.movement.route.path.at(-1), route.path.at(-1));

export interface Trail {
  /**
   * Reads what the engine says, once per frame and before `show`. `begin` is asked when they set out:
   * `seen` is where they were shown in the last frame, or null when nothing is known of before.
   */
  follow(actor: Actor, tick: number, begin: (movement: Movement) => { seen: Ground | null; manner: Manner; doors: Doors }): void;
  /** Where they are on their way at this moment, or null when they are resting. */
  show(tick: number): Travelling | null;
  /** The pavement where they were stopped halfway, or null when they arrived or have worked there since. */
  readonly halt: Place | null;
  /** The trip on show, or the last one. */
  readonly trip: Trip | null;
  /** The way along the road they were going at the end of it, if they came by road. */
  readonly arrival: number | null;
}

export function createTrail(): Trail {
  /** The one on show, or the last one shown. */
  let now: Trip | null = null;
  let coming: Trip[] = [];
  let lastTick = 0;
  let lastShown = -Infinity;
  /** A trip after which they have done something where they were stopped. */
  let settled: Trip | null = null;

  return {
    follow({ movement, pos, job }, tick, begin) {
      const latest = coming.at(-1) ?? now;
      if (movement) {
        const start = tick - movement.elapsedTicks;
        if (!latest || !isSame(latest, movement, start)) {
          const { seen, manner, doors } = begin(movement);
          // Not seen to rest yet, only known to: they go on from the end of the trip on show.
          const resting = !latest || endOf(latest) <= lastShown;
          const next = follow(resting && latest === settled ? null : latest, movement, start, resting ? seen : null, manner, doors);
          if (now) coming.push(next);
          else now = next;
        }
      } else if (latest) {
        // Stopped before they arrived, right after what was last seen of them. On the last tick of a trip
        // only the place where the engine left them tells that from arriving.
        const end = latest.start + latest.ticks;
        const short = tick < end || !sameTile(pos, latest.path.at(-1));
        if (latest.cut === Infinity && lastTick < end && short) latest.cut = Math.max(lastTick, latest.start);
        if (job) settled = latest;
      }
      lastTick = tick;
    },
    show(tick) {
      lastShown = tick;
      while (coming.length > 0 && tick >= coming[0]!.start) now = coming.shift()!;
      return now && tick < endOf(now) ? travelling(now, tick) : null;
    },
    get halt() {
      if (!now || now === settled || now.cut >= now.start + now.ticks) return null;
      const { at, first, last } = progress(now, now.cut);
      return along(now.path, at, KERB, first, last);
    },
    get trip() { return now; },
    get arrival() {
      if (!now || now.path.length - 1 === (now.jump ?? -2) + 1) return null;
      return along(now.path, now.path.length - 1, 0).way;
    },
  };
}
