// Trouble on the map: effects on and around buildings, and the signs above them.
//
// Ten times a second it reads the game again and stages anew only the buildings that changed, so
// everything starts and stops with the state, whatever changed it. Effects move twelve times a second,
// like figures of clay in a film. That suits them, and between those times nothing has to be drawn.
// Off screen and from far away, where a sign says it better, a building has no effects at all.
import { Container, Sprite } from 'pixi.js';
import type { Building, GameState, Id } from '../../../contracts/types.ts';
import type { Box } from '../camera.ts';
import { depthAt } from '../depth.ts';
import { unproject, type Point } from '../iso.ts';
import type { Standing, TownLayers } from '../layers.ts';
import { sizeOf } from '../parts.ts';
import type { Face } from '../recipe.ts';
import type { Art } from '../sprites.ts';
import { lookOf, signOf, troubleIn, type Trouble } from './facts.ts';
import { createSigns } from './signs.ts';
import { signHeight, stageOf, type Prop, type Staging } from './staging.ts';

const READS = 10;
const BEATS = 12;
/** From further away effects are specks, and signs keep still: moving one would draw the whole town again. */
const CLOSE = 0.13;
/** World pixels effects may reach from the middle of the lot: sideways, up over a burning tower, and down. */
const REACH = { side: 320, up: 760, down: 110 };
/** Laid over a building without power. */
const NIGHT = 0x5b6082;
/** Seconds, so that nothing leaps after the tab was hidden. */
const LONGEST_STEP = 0.25;

/** A drawn building and where it is. */
export interface Site { thing: Container; front: Face }

export interface TroubleOnMap {
  /** `siteOf` finds what is drawn for a building, if it is. `now` in seconds; `fresh` when buildings came or went. */
  read(state: GameState, now: number, fresh: boolean, siteOf: (building: Building) => Site | null): void;
  /** `still` for reduced motion. Returns whether the picture changed. */
  update(now: number, zoom: number, view: Box, still: boolean): boolean;
  /** The building whose sign is at a world point. */
  signAt(point: Point, zoom: number): Id | null;
  /** The world y of the top of a building's sign; null without one. */
  signTop(id: Id, zoom: number): number | null;
  /** What is drawn around a building now, at its place; null when nothing is. */
  effectsOf(id: Id): Container | null;
  destroy(): void;
}

interface Actor { sprite: Sprite; prop: Prop; pose: number }
interface Scene {
  look: string;
  sign: string;
  thing: Container;
  at: Point;
  staging: Staging;
  /** Only while it can be seen. */
  stage: { root: Container; spot: Standing; actors: Actor[] } | null;
}

export function createTrouble(layers: Pick<TownLayers, 'stand' | 'signs'>, art: Art): TroubleOnMap {
  const signs = createSigns(layers.signs, art);
  const scenes = new Map<Id, Scene>();
  let nextRead = -Infinity;
  /** Seconds the effects have been running: like the clock of the game, they stop in a pause. */
  let played = 0;
  let playedAt: number | null = null;
  let paused = false;
  let lastBeat: number | null = null;
  let stale = false;

  const strike = (scene: Scene): void => {
    if (!scene.stage) return;
    scene.stage.spot.leave();
    scene.stage.root.destroy({ children: true });
    scene.stage = null;
    stale = true;
  };
  const drop = (id: Id, scene: Scene): void => {
    strike(scene);
    if (!scene.thing.destroyed) scene.thing.tint = 0xffffff;
    signs.post(id, scene.at, null);
    scenes.delete(id);
    stale = true;
  };
  const raise = (id: Id, building: Building, trouble: Trouble, { thing, front }: Site): void => {
    const old = scenes.get(id);
    const look = `${building.size} ${front} ${lookOf(trouble)}`;
    const sign = signOf(trouble);
    if (old && old.thing === thing && old.look === look && old.sign === sign) return;
    const at = { x: thing.x, y: thing.y };
    const same = old?.look === look && old.thing === thing;
    if (old && !same) strike(old);
    const staging = same ? old!.staging : stageOf(building, front, trouble);
    thing.tint = staging.dark ? NIGHT : 0xffffff;
    scenes.set(id, { look, sign, thing, at, staging, stage: same ? old!.stage : null });
    if (old?.sign !== sign || old.thing !== thing) signs.post(id, { x: at.x, y: at.y - signHeight(building) }, trouble.sign);
    stale = true;
  };

  const pose = ({ sprite, prop }: Actor, index: number): void => {
    const name = prop.poses[index]!;
    sprite.texture = art.texture(name);
    sprite.anchor.copyFrom(sprite.texture.defaultAnchor!);
    sprite.scale.set(sizeOf(name) * (prop.size ?? 1));
  };
  const enter = (scene: Scene): void => {
    const actors = scene.staging.props.map((prop): Actor => {
      const sprite = new Sprite({ x: prop.x, y: prop.y, alpha: prop.alpha ?? 1, tint: prop.tint ?? 0xffffff });
      const actor = { sprite, prop, pose: 0 };
      pose(actor, 0);
      return actor;
    });
    const root = new Container({ children: actors.map(({ sprite }) => sprite) });
    const spot = layers.stand(root, REACH.up);
    const ground = unproject(scene.at);
    // Just in front of the building itself.
    spot.move(scene.at.x, scene.at.y, depthAt(ground.x, ground.y) + 0.002);
    scene.stage = { root, spot, actors };
    stale = true;
  };
  /** Returns whether anybody moved. */
  const act = (actors: Actor[], time: number, still: boolean): boolean => {
    let moved = false;
    for (const actor of actors) {
      const { prop: { poses, pace, phase, rise, y, x, alpha = 1 }, sprite } = actor;
      const index = still || poses.length === 1 ? 0 : Math.floor(time * pace + phase * poses.length) % poses.length;
      if (index !== actor.pose) {
        actor.pose = index;
        pose(actor, index);
        moved = true;
      }
      if (!rise) continue;
      moved = true;
      const share = still ? phase : (time / rise.seconds + phase) % 1;
      sprite.position.set(x + rise.drift * share ** 1.5, y - rise.height * share);
      sprite.scale.set(sizeOf(poses[index]!) * (0.7 + 1.7 * share));
      sprite.alpha = alpha * Math.min(1, share * 7) * (1 - share ** 3);
    }
    return moved;
  };

  return {
    read(state, now, fresh, siteOf) {
      if (!fresh && now < nextRead) return;
      nextRead = now + 1 / READS;
      paused = state.paused || state.meeting !== null;
      const troubles = troubleIn(state);
      const sites = new Map<Id, Site>();
      for (const building of state.buildings) {
        const trouble = troubles.get(building.id);
        const site = trouble && siteOf(building);
        if (!site) continue;
        sites.set(building.id, site);
        raise(building.id, building, trouble, site);
      }
      for (const [id, scene] of scenes) if (!sites.has(id)) drop(id, scene);
    },
    update(now, zoom, view, still) {
      if (!paused) played += Math.min(now - (playedAt ?? now), LONGEST_STEP);
      playedAt = now;
      const beat = still ? -1 : Math.floor(played * BEATS);
      const acts = beat !== lastBeat;
      lastBeat = beat;
      const time = beat / BEATS;
      for (const scene of scenes.values()) {
        const { at: { x, y }, staging } = scene;
        const seen = zoom >= CLOSE && staging.props.length > 0
          && x - REACH.side < view.right && view.left < x + REACH.side && y - REACH.up < view.bottom && view.top < y + REACH.down;
        if (!seen) {
          strike(scene);
          continue;
        }
        const entering = !scene.stage;
        if (entering) enter(scene);
        if (!acts && !entering) continue;
        if (act(scene.stage!.actors, time, still)) stale = true;
      }
      const changed = signs.update(still || zoom < CLOSE ? null : time, zoom, view) || stale;
      stale = false;
      return changed;
    },
    signAt: signs.at,
    signTop: signs.top,
    effectsOf: (id) => scenes.get(id)?.stage?.root ?? null,
    destroy() {
      for (const scene of scenes.values()) strike(scene);
      scenes.clear();
      signs.destroy();
    },
  };
}
