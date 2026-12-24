// The golden pin over the player's head. It keeps its size at every zoom, shows through houses, and waits
// at the edge of the map, pointing the way, while the player is somewhere else in town.
import { Sprite } from 'pixi.js';
import { toView, toWorld, type Camera, type View } from '../camera.ts';
import { HEIGHT_UNIT, type Point } from '../iso.ts';
import type { TownLayers } from '../layers.ts';
import { sizeOf } from '../parts.ts';
import type { Art } from '../sprites.ts';

/** View pixels from tip to top, over the player and at the edge. */
const HEIGHT = 46;
/** Height of the pin as modelled, in tiles. */
const MODEL = 0.325;
/** View pixels kept free along the edges, where the bars of the game are. */
const EDGE = { left: 34, right: 34, top: 104, bottom: 130 };
/** Notices lie over the bars at the bottom, on either side: how much higher they reach, how wide they are, and
 * over how many pixels beside them the pin makes way. */
const NOTICES = { height: 160, width: 430, slope: 110 };
/** View pixels beyond the edge over which it turns to point outwards. */
const TURN = 60;
/** Seconds of one soft bounce, and its height in view pixels. */
const [BOUNCE, LIFT] = [1.5, 5];

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

/** Where the tip goes, in view pixels, and how far it turns to point at `target`. Pure. */
export function pinPlace(target: Point, view: View): Point & { angle: number; away: boolean } {
  const x = clamp(target.x, EDGE.left, Math.max(EDGE.left, view.width - EDGE.right));
  const floor = view.height - EDGE.bottom;
  // Only for a player out of view, so that the pin never leaves one who can be seen.
  const out = clamp(Math.max(Math.abs(target.x - x), target.y - floor) / TURN, 0, 1);
  const beside = clamp((NOTICES.width + NOTICES.slope - Math.min(x, view.width - x)) / NOTICES.slope, 0, 1);
  const tip = { x, y: clamp(target.y, EDGE.top, Math.max(EDGE.top, floor - NOTICES.height * out * beside)) };
  const [dx, dy] = [target.x - tip.x, target.y - tip.y];
  const beyond = Math.hypot(dx, dy);
  if (beyond === 0) return { ...tip, angle: 0, away: false };
  // The tip points down by itself: a quarter turn from the way angles are counted.
  let angle = Math.atan2(dy, dx) - Math.PI / 2;
  if (angle < -Math.PI) angle += 2 * Math.PI;
  return { ...tip, angle: angle * Math.min(1, beyond / TURN), away: beyond > TURN };
}

export interface PlayerSign {
  /** `head` is the top of the player in world pixels. Returns whether it changed. */
  show(head: Point, camera: Camera, view: View, time: number, still: boolean): boolean;
  hide(): void;
  destroy(): void;
}

export function createPlayerSign(art: Art, { signs }: Pick<TownLayers, 'signs'>): PlayerSign {
  const pin = new Sprite(art.texture('player-pin'));
  pin.anchor.copyFrom(pin.texture.defaultAnchor!);
  pin.zIndex = 1e9;
  pin.visible = false;
  signs.addChild(pin);
  let last = '';
  return {
    show(head, camera, view, time, still) {
      const { x, y, angle, away } = pinPlace(toView(camera, view, head), view);
      const lift = still || away ? 0 : LIFT * Math.abs(Math.sin((time / BOUNCE) * Math.PI));
      const at = toWorld(camera, view, { x, y: y - lift });
      const now = `${at.x} ${at.y} ${angle} ${camera.zoom}`;
      if (now === last && pin.visible) return false;
      last = now;
      pin.visible = true;
      pin.position.set(at.x, at.y);
      pin.rotation = angle;
      pin.scale.set((sizeOf('player-pin') * HEIGHT) / (MODEL * HEIGHT_UNIT * camera.zoom));
      return true;
    },
    hide() { pin.visible = false; },
    destroy() { pin.destroy(); },
  };
}
