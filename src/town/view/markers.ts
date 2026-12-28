// The signs on lots the player may pick: a ring lying on it and a numbered pin above it. Another pin, with a
// house on it, shows the building they are chosen for. Shape and
// position tell them apart from the town, not colour alone. The numbers are those of the lists in the windows.
import { Container, Sprite, Texture } from 'pixi.js';
import type { Id, Lot } from '../../contracts/types.ts';
import { depthAt } from './depth.ts';
import { project, TILE_HEIGHT, TILE_WIDTH, type Point } from './iso.ts';
import type { Standing, TownLayers } from './layers.ts';
import { PIN } from './picking.ts';

/** Seconds of one soft pulse. */
const PULSE = 1.8;
/** View pixels the pin rises and sinks. */
const BOB = 4;
/** Times the pin is drawn larger than shown, for dense screens. */
export const PIN_DETAIL = 3;
const [PIN_WIDTH, PIN_BOX] = [56, 76];
const CREAM = '#fff6e3';
const TEAL = '#2b7c80';
/** Lightest first. */
const CLAY = { lot: ['#5fb3b2', '#358c8f', '#236a6e'], home: ['#e58a6c', '#c4492f', '#93301e'] } as const;

export interface Markers {
  /** Marks exactly these lots, numbered from 1. Ones already marked are left alone, so nothing starts over. */
  mark(lots: readonly Lot[]): void;
  /** Puts a pin with a house on it here, in world pixels, behind the numbers; null takes it away. It keeps still. */
  showHome(at: Point | null): void;
  /** Whether any lot is marked, and therefore moving when motion is allowed. */
  readonly any: boolean;
  /** `time` in seconds; `still` for reduced motion. */
  update(time: number, zoom: number, still: boolean, hovered: Id | null): void;
  destroy(): void;
}

export function createMarkers({ stand, signs }: Pick<TownLayers, 'stand' | 'signs'>): Markers {
  const ringTexture = Texture.from(drawRing(TEAL));
  const smooth = (texture: Texture): Texture => {
    texture.source.autoGenerateMipmaps = true;
    texture.source.updateMipmaps();
    return texture;
  };
  smooth(ringTexture);
  /** By number, drawn when first needed. */
  const pinTextures: Texture[] = [];
  let homeTexture: Texture | null = null;
  const pinTexture = (number: number): Texture => pinTextures[number] ??= smooth(Texture.from(drawPin(number)));
  const shown = new Map<Id, { ring: Sprite; spot: Standing; trace: Sprite; pin: Container; head: Sprite }>();
  let home: { pin: Container; head: Sprite } | null = null;
  const makePin = (texture: Texture): { pin: Container; head: Sprite } => {
    const head = new Sprite({ texture, anchor: { x: 0.5, y: 1 }, scale: 1 / PIN_DETAIL });
    return { pin: new Container({ children: [head] }), head };
  };
  const remove = (id: Id): void => {
    const marker = shown.get(id);
    if (!marker) return;
    marker.spot.leave();
    marker.ring.destroy();
    marker.trace.destroy();
    marker.pin.destroy({ children: true });
    shown.delete(id);
  };

  return {
    mark(lots) {
      const wanted = new Set(lots.map(({ id }) => id));
      for (const id of [...shown.keys()]) if (!wanted.has(id)) remove(id);
      for (const [i, { id, tile }] of lots.entries()) {
        const at = project(tile.x + 0.5, tile.y + 0.5);
        // Just above the empty plot, and behind whatever is in front of it.
        const depth = depthAt(tile.x + 0.5, tile.y + 0.5) + 0.001;
        const marker = shown.get(id);
        if (marker) {
          for (const part of [marker.trace, marker.pin]) part.position.copyFrom(at);
          marker.pin.zIndex = at.y;
          marker.head.texture = pinTexture(i + 1);
          marker.spot.move(at.x, at.y, depth);
          continue;
        }
        const ring = new Sprite({ texture: ringTexture, anchor: 0.5 });
        // Shows through a tower in front, which would otherwise look marked itself.
        const trace = new Sprite({ texture: ringTexture, anchor: 0.5, alpha: 0.45, ...at, zIndex: -1e9 });
        const { pin, head } = makePin(pinTexture(i + 1));
        // Pins nearer the player cover the ones behind.
        Object.assign(pin, { x: at.x, y: at.y, zIndex: at.y });
        const spot = stand(ring);
        spot.move(at.x, at.y, depth);
        signs.addChild(trace, pin);
        shown.set(id, { ring, spot, trace, pin, head });
      }
    },
    showHome(at) {
      if (!at) {
        home?.pin.destroy({ children: true });
        home = null;
        return;
      }
      if (!home) {
        home = makePin(homeTexture ??= smooth(Texture.from(drawPin(null))));
        home.pin.zIndex = -1e8;
        signs.addChild(home.pin);
      }
      home.pin.position.copyFrom(at);
    },
    get any() { return shown.size > 0; },
    update(time, zoom, still, hovered) {
      const wave = still ? 0.5 : (1 - Math.cos((time / PULSE) * 2 * Math.PI)) / 2;
      for (const [id, { ring, trace, pin, head }] of shown) {
        const chosen = id === hovered;
        const spread = (chosen ? 1.06 : 1) * (0.97 + 0.06 * wave);
        ring.scale.set(spread);
        trace.scale.set(spread);
        ring.alpha = chosen ? 1 : 0.75 + 0.25 * wave;
        // The pin keeps its size on screen, so it can be read and hit from far away.
        pin.scale.set((chosen ? 1.12 : 1) / zoom);
        head.y = -BOB * wave;
      }
      home?.pin.scale.set(1 / zoom);
    },
    destroy() {
      for (const id of [...shown.keys()]) remove(id);
      this.showHome(null);
      ringTexture.destroy(true);
      for (const texture of [homeTexture, ...pinTextures]) texture?.destroy(true);
    },
  };
}

/** Something to paint on. */
export function paper(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const made = document.createElement('canvas');
  made.width = width;
  made.height = height;
  const context = made.getContext('2d');
  if (!context) throw new Error('This browser cannot draw the map markers');
  return [made, context];
}

/** A band around the lot, in world pixels, edged in `edge`. */
export function drawRing(edge: string): HTMLCanvasElement {
  const [made, context] = paper(TILE_WIDTH + 32, TILE_HEIGHT + 32);
  context.translate(made.width / 2, made.height / 2);
  context.scale(1, 0.5);
  context.rotate(Math.PI / 4);
  const side = TILE_WIDTH / Math.SQRT2 - 8;
  context.beginPath();
  context.roundRect(-side / 2, -side / 2, side, side, 34);
  context.fillStyle = 'rgba(255, 246, 227, 0.35)';
  context.fill();
  for (const [width, colour] of [[20, edge], [11, CREAM]] as const) {
    context.lineWidth = width;
    context.strokeStyle = colour;
    context.stroke();
  }
  return made;
}

/**
 * A round clay pin with a number, with a house for null, or with a dot on what stands out. Its tip is in the middle
 * of the bottom edge.
 */
export function drawPin(face: number | 'mark' | null): HTMLCanvasElement {
  const [light, clayColour, dark] = CLAY[typeof face === 'number' ? 'lot' : 'home'];
  const [made, context] = paper(PIN_WIDTH * PIN_DETAIL, PIN_BOX * PIN_DETAIL);
  context.scale(PIN_DETAIL, PIN_DETAIL);
  const [x, y, radius] = [PIN_WIDTH / 2, PIN_BOX - PIN.height, PIN.radius];
  const drop = (r: number, tip: number): void => {
    context.beginPath();
    context.arc(x, y, r, Math.PI * 0.8, Math.PI * 0.2);
    context.quadraticCurveTo(x + r * 0.45, y + r * 1.25, x, tip);
    context.quadraticCurveTo(x - r * 0.45, y + r * 1.25, x + r * Math.cos(Math.PI * 0.8), y + r * Math.sin(Math.PI * 0.8));
    context.closePath();
  };
  context.shadowColor = 'rgba(60, 40, 30, 0.45)';
  context.shadowBlur = 5 * PIN_DETAIL;
  context.shadowOffsetY = 2 * PIN_DETAIL;
  context.fillStyle = CREAM;
  drop(radius + 3, PIN_BOX - 6);
  context.fill();
  context.shadowColor = 'transparent';
  const clay = context.createRadialGradient(x - 7, y - 9, 2, x, y, radius * 1.25);
  clay.addColorStop(0, light);
  clay.addColorStop(0.55, clayColour);
  clay.addColorStop(1, dark);
  context.fillStyle = clay;
  drop(radius - 1, PIN_BOX - 13);
  context.fill();
  context.fillStyle = CREAM;
  if (face === 'mark') {
    context.beginPath();
    context.arc(x, y, 8, 0, 2 * Math.PI);
    context.fill();
    return made;
  }
  if (face === null) {
    context.beginPath();
    for (const [dx, dy] of [[0, -12], [13, -1], [9, -1], [9, 10], [3, 10], [3, 3], [-3, 3], [-3, 10], [-9, 10], [-9, -1], [-13, -1]] as const) context.lineTo(x + dx, y + dy);
    context.fill();
    return made;
  }
  context.font = '700 25px Fredoka, "Arial Rounded MT Bold", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(face), x, y + 2);
  return made;
}
