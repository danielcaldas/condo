// Sets the scene: which clay pieces show the trouble of a building, and where they go. Pure.
// The same building always puts the same trouble in the same place, so nothing jumps about while
// other things break or get mended.
import { ANGER } from '../../../config/balance.ts';
import type { Building, IssueType } from '../../../contracts/types.ts';
import { randomForText } from '../hash.ts';
import { HEIGHT_UNIT, project } from '../iso.ts';
import { part, type PartName } from '../parts.ts';
import { buildingLook, type Face } from '../recipe.ts';
import { bays, doorBay, FLOOR_HEIGHT, KINDS } from '../shape.ts';
import type { Trouble } from './facts.ts';
import { moodsAt } from './neighbours.ts';

/** Something put on or around a building, in world pixels from the middle of its lot. */
export interface Prop {
  /** Shown one after the other. The first alone must say it all, for reduced motion. */
  poses: PartName[];
  x: number;
  y: number;
  /** Poses a second. */
  pace: number;
  /** Where in the round it starts, from 0 to 1, so that neighbours do not move as one. */
  phase: number;
  tint?: number;
  alpha?: number;
  size?: number;
  /** Goes up, sideways and fades, this many world pixels over a round of seconds. */
  rise?: { height: number; drift: number; seconds: number };
}

export interface Staging { dark: boolean; props: Prop[] }

const FACES: readonly Face[] = ['l', 'r'];
const SOOT = [0x4a4450, 0x5d5661] as const;
const SMOKE = { puffs: 9, height: 250, drift: 150, seconds: 4.5 };
const BURNING = { S: 2, M: 3, L: 5 } as const;
/** Bed sheets on the wall when a meeting is called. */
const BANNERS = { S: 1, M: 2, L: 3 } as const;

interface Spot { face: Face; floor: number; bay: number }

export function stageOf({ id, size }: Pick<Building, 'id' | 'size'>, front: Face, { issues, dirty, anger }: Trouble): Staging {
  const { floors, extras } = buildingLook(id, size);
  const { width, bays: perFace } = KINDS[size];
  const wall = width / 2;
  const side: Face = front === 'l' ? 'r' : 'l';
  const broken = (issue: IssueType): boolean => issues.includes(issue);
  const onWalls: (Prop & { floor: number })[] = [];
  const onGround: (Prop & { depth: number })[] = [];
  const used = new Set<string>();
  const key = ({ face, floor, bay }: Spot): string => `${face}${floor}.${bay}`;

  const poses = (name: string, count: number): PartName[] =>
    (count === 1 ? [part(name)] : Array.from({ length: count }, (_, i) => part(`${name}-${i + 1}`)));
  const moving = (salt: string): number => randomForText(`${id} ${salt}`)();
  /** `out` tiles away from the wall, `along` it from the middle, as seen by who faces it. */
  const ground = (face: Face, along: number, out: number): [number, number] =>
    (face === 'l' ? [along, wall + out] : [wall + out, -along]);

  /** On the wall, `name` ending in its face. */
  const hang = (name: string, count: number, spot: Spot, pace = 0, more: Partial<Prop> = {}, lift = 0): void => {
    const { face, floor, bay } = spot;
    const u = bays(size)[bay]!;
    const [x, y] = face === 'l' ? [u, wall] : [wall, -u];
    used.add(key(spot));
    onWalls.push({ poses: poses(`${name}-${face}`, count), ...project(x, y, floor * FLOOR_HEIGHT + lift), pace, phase: moving(name + key(spot)), floor, ...more });
  };
  const put = (name: string, count: number, x: number, y: number, pace = 0, more: Partial<Prop> & { depth?: number } = {}): void => {
    onGround.push({ poses: poses(name, count), ...project(x, y), pace, phase: moving(name), depth: x + y, ...more });
  };

  /** Windows above the ground floor, in an order of this building's own. */
  const order = randomForText(`${id} windows`);
  const windows = Array.from({ length: (floors - 1) * perFace * 2 }, (_, i): Spot & { at: number } => ({
    face: FACES[i % 2]!, floor: 1 + Math.floor(i / 2 / perFace), bay: Math.floor(i / 2) % perFace, at: order(),
  })).sort((a, b) => a.at - b.at);
  const extraAt = ({ face, floor, bay }: Spot): string | null => extras[floor - 1]![bay + (face === 'r' ? perFace : 0)]!;
  const free = (): Spot[] => windows.filter((spot) => !used.has(key(spot)));

  // The front is on the street, so what lies on the ground goes there: beside the building there may be
  // trees in the way. What needs most room chooses first, always in this order.
  const door: Spot = { face: front, floor: 0, bay: doorBay(size) };
  /** Beside the door: towards the corner between both walls, and away from it. A small front has one of them. */
  const inner = front === 'l' ? perFace - 1 : 0;
  const outer = perFace > 2 ? perFace - 1 - inner : 1;
  /** Along the front, from its middle towards the corner. */
  const inwards = front === 'l' ? 1 : -1;
  used.add(key({ ...door, floor: 1 }));
  const shaftAt = (spot: Spot): Spot => {
    used.add(key(spot)).add(key({ ...spot, floor: spot.floor + 1 }));
    return spot;
  };
  if (broken('stuckElevator')) hang('lift', 2, shaftAt({ face: side, floor: size === 'L' ? 2 : 1, bay: 1 }), 2.5);
  if (broken('elevatorCrash')) {
    hang('shaft', 1, shaftAt({ face: front, floor: 1, bay: inner }));
    put('crash', 2, ...ground(front, bays(size)[inner]!, 0.12), 4);
  }
  if (broken('leakingPipe')) {
    // On a small building the glass needs the front window.
    const pipe: Spot = size === 'S' ? { face: side, floor: 1, bay: side === 'l' ? 1 : 0 } : { face: front, floor: 1, bay: outer };
    used.add(key({ ...pipe, floor: 0 }));
    put('puddle', 1, ...ground(pipe.face, bays(size)[pipe.bay]!, 0.11), 0, { depth: -1 });
    hang('leak', 3, pipe, 8);
  }
  if (broken('alarmFault')) hang('siren', 2, { face: front, floor: floors - 1, bay: inner }, 7, { size: 1.5 }, 0.12);
  if (broken('brokenGlass')) {
    const pane: Spot = { face: front, floor: 0, bay: perFace > 2 ? inner : 1 };
    hang(`${size}-broken`, 1, pane);
    put('shards', 1, ...ground(front, bays(size)[pane.bay]!, 0.1));
  }
  if (broken('pumpFailure')) {
    put('puddle', 1, wall + 0.02, wall + 0.02, 0, { size: 1.35, depth: -1 });
    put('geyser', 3, wall + 0.03, wall + 0.03, 8);
  }
  if (broken('waterFailure')) put('thirsty', 2, ...ground(front, inwards * wall * 0.55, 0.09), 1.5);
  if (broken('deadLight')) hang(`${size}-dark`, 2, door, 1.2);
  if (broken('stuckDoor')) hang('pull', 2, door, 3);
  if (dirty) put('rubbish', 1, ...ground(front, bays(size)[door.bay]! + 0.17 * (perFace > 2 ? -inwards : 1), 0.06));

  const burning = broken('fire');
  if (burning) {
    // The top floor always burns, where the smoke comes from.
    const high = free().sort((a, b) => Number(b.floor === floors - 1) - Number(a.floor === floors - 1));
    for (const spot of high.slice(0, BURNING[size])) hang('fire', 3, spot, 9);
    const roof = floors * FLOOR_HEIGHT;
    for (let i = 0; i < SMOKE.puffs; i += 1) {
      const at = project(0.05 * Math.sin(i * 2.6), 0.05 * Math.cos(i * 1.9), roof + 0.32);
      onWalls.push({ poses: poses(`puff-${1 + (i % 2)}`, 1), ...at, pace: 0, phase: i / SMOKE.puffs, floor: floors, tint: SOOT[i % 2]!, alpha: 0.92, rise: SMOKE });
    }
    onWalls.push({ poses: poses('blaze', 3), ...project(0.08, 0.08, roof + 0.06), pace: 9, phase: 0, floor: floors + 1 });
  }

  const dark = broken('powerFailure');
  const scene = anger >= ANGER.meetingAt;
  if (scene) {
    const sheets = free().filter(({ floor }) => floor < floors - 1 || floors === 2);
    for (const spot of sheets.slice(0, BANNERS[size])) hang('banner', 2, spot, 2, {}, 0.06);
    [-0.26, -0.09, 0.08, 0.25].forEach((along, i) => put(`crowd-${i + 1}`, 2, ...ground(front, along, 0.16 + 0.045 * (i % 2)), 4));
  }

  // Where a door opens onto a balcony, out they come; the others lean out of the window.
  const room = free().sort((a, b) => Number(isOpen(extraAt(b))) - Number(isOpen(extraAt(a))));
  moodsAt(anger, size).slice(0, room.length).forEach((mood, i) => {
    const spot = room[i]!;
    const extra = extraAt(spot);
    const who = 1 + Math.floor(moving(`who ${key(spot)}`) * 3);
    hang(`${isOpen(extra) ? extra : 'window'}-${mood}-${who}`, mood === 'cross' ? 1 : 2, spot, mood === 'rage' ? 5 : 3);
  });

  if (dark) {
    // A candle here and there, where nothing hangs in front of the window.
    const lit = free().filter((spot) => extraAt(spot) === null).slice(0, floors);
    const below = FACES.flatMap((face) => Array.from({ length: perFace }, (_, bay): Spot => ({ face, floor: 0, bay })))
      .filter((spot) => key(spot) !== key(door) && !used.has(key(spot)));
    for (const spot of [...lit, ...below.slice(0, 1)]) hang(`${size}-candle`, 2, spot, 4);
  }

  onWalls.sort((a, b) => a.floor - b.floor);
  onGround.sort((a, b) => a.depth - b.depth);
  const props = [...onWalls.map(({ floor: _, ...prop }) => prop), ...onGround.map(({ depth: _, ...prop }) => prop)];
  return { dark, props };
}

const isOpen = (extra: string | null): extra is 'balcony' | 'veranda' => extra === 'balcony' || extra === 'veranda';

/** World pixels from the lot up to where the tip of a sign goes, clear of the roof. */
export const signHeight = (building: Pick<Building, 'id' | 'size'>): number =>
  buildingLook(building.id, building.size).floors * FLOOR_HEIGHT * HEIGHT_UNIT + 46;
