// Everybody on the map: the player, the workers with their vehicles, and the life of the town.
//
//   clock.ts     which moment to show, between two ticks of the engine
//   trail.ts     where someone on a route is then; lane.ts the road itself
//   places.ts    where those who are not travelling stand, and who is inside or at home
//   member.ts    one person of the company, drawn; jumps.ts the teleport; sign.ts the player's pin
//   ambient.ts   the town's own traffic, which the game knows nothing of; townLife.ts draws it
//   cast.ts      what they all look like; figure.ts one of them as sprites
import { Sprite } from 'pixi.js';
import type { Actor, GameState, Id, Lot, Worker } from '../../../contracts/types.ts';
import { visibleBox, type Camera, type View } from '../camera.ts';
import { HEIGHT_UNIT, project } from '../iso.ts';
import type { TownLayers } from '../layers.ts';
import { sizeOf } from '../parts.ts';
import type { Art } from '../sprites.ts';
import { createClock } from './clock.ts';
import { createJumps } from './jumps.ts';
import { createMember, type Member, type Moment, type Stage } from './member.ts';
import { createQueue, findPlaces, type Places } from './places.ts';
import { createPlayerSign } from './sign.ts';
import { createTownLife } from './townLife.ts';

/** Longest step in seconds of what only decorates: it need not make up for slow frames. */
const LONGEST_STEP = 0.1;
/** Everybody is a little large for the houses, as toys are. */
const TOY_SIZE = 1.2;
/** Seen from further away than this the company is drawn larger still, up to a point, to stay easy to follow. */
const [CLEAR_ZOOM, LARGEST] = [0.3, 2.2];
/** The top of the player, in tiles: on foot, and in each vehicle. */
const ON_FOOT = 0.4;
const IN_VEHICLE = [0.45, 0.3, 0.38] as const;

export interface People {
  /** What stands on the lots changed. */
  settle(state: GameState, lots: ReadonlyMap<Id, Lot>): void;
  /**
   * Once per frame, after `layers.show`, with the time in seconds; `still` for reduced motion. Returns
   * whether the map has to be drawn again.
   */
  update(state: GameState, time: number, camera: Camera, view: View, still: boolean): boolean;
  destroy(): void;
}

export function createPeople(art: Art, layers: TownLayers): People {
  const clock = createClock();
  const stage: Stage = { art, layers, jumps: createJumps(art, layers), queue: createQueue(), parked: new Set() };
  const sign = createPlayerSign(art, layers);
  const town = createTownLife(art, layers);
  const members = new Map<Id, Member>();
  let places: Places = findPlaces({ buildings: [], shops: [] }, new Map());
  let lastTime: number | null = null;
  let life = 0;

  const clear = (): void => {
    for (const member of members.values()) member.destroy();
    members.clear();
  };
  const halo = (): Sprite => {
    const ring = new Sprite(art.texture('player-ring'));
    ring.anchor.copyFrom(ring.texture.defaultAnchor!);
    ring.scale.set(sizeOf('player-ring'));
    return ring;
  };

  return {
    settle(state, lots) {
      places = findPlaces(state, lots);
      town.open(state.town.seed, state.town.districts);
    },
    update(state, time, camera, view, still) {
      const passed = time - (lastTime ?? time);
      const seconds = Math.min(passed, LONGEST_STEP);
      lastTime = time;
      const { shown: tick, jumped: first } = clock.read(state.tick, passed);
      if (first) clear();
      // The town rests with the game, but is awake while the first shop is chosen.
      if (!state.paused && !state.meeting && state.phase !== 'gameOver') life += seconds;
      const size = TOY_SIZE * Math.min(Math.max(CLEAR_ZOOM / camera.zoom, 1), LARGEST);
      const moment: Moment = { state, places, tick, seconds, life, size, still, first };

      let changed = first;
      const { player, workers } = state;
      stage.parked.clear();
      const meet = (actor: Actor | Worker): Member => {
        let member = members.get(actor.id);
        if (!member) members.set(actor.id, member = createMember(actor.id, stage, actor === player ? halo : null));
        changed = member.update(actor, moment) || changed;
        return member;
      };
      const me = meet(player);
      for (const worker of workers) meet(worker);
      if (members.size > workers.length + 1) {
        const present = new Set([player.id, ...workers.map(({ id }) => id)]);
        for (const [id, member] of members) {
          if (present.has(id)) continue;
          member.destroy();
          members.delete(id);
          changed = true;
        }
      }

      const box = visibleBox(camera, view);
      changed = town.update(life, box, camera.zoom, TOY_SIZE, still, stage.parked) || changed;
      changed = stage.jumps.tick(seconds, box, still) || changed;
      // Its place is on the lots to choose from, and nobody has to find the player yet.
      if (state.phase === 'choosingShop') {
        sign.hide();
        return changed;
      }
      const head = project(me.at.x, me.at.y);
      head.y -= (me.vehicle === null ? ON_FOOT : IN_VEHICLE[Math.min(me.vehicle, 2)]!) * size * HEIGHT_UNIT;
      return sign.show(head, camera, view, life, still) || changed;
    },
    destroy() {
      clear();
      town.destroy();
      stage.jumps.destroy();
      sign.destroy();
    },
  };
}
