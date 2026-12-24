// @vitest-environment jsdom
import { Container, Sprite } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lot } from '../../contracts/types.ts';
import { depthAt } from './depth.ts';
import { project } from './iso.ts';
import { createLayers } from './layers.ts';
import { createMarkers } from './markers.ts';

const lot = (id: string, x: number, y: number): Lot => ({ id, tile: { x, y }, kind: 'shop' }) as unknown as Lot;
const [a, b, c] = [lot('a', 3, 4), lot('b', 8, 2), lot('c', 5, 9)];
const middle = ({ tile }: Lot) => project(tile.x + 0.5, tile.y + 0.5);

/** Where images lie in a layer, those inside containers included. */
const spritesIn = (root: Container): Sprite[] => root.children.flatMap((child) => (child instanceof Sprite ? [child] : spritesIn(child)));

const make = () => {
  const layers = createLayers({ texture: () => { throw new Error('Markers draw their own images'); }, release: () => {} });
  const markers = createMarkers(layers);
  const things = layers.world.children[3] as Container;
  const { signs } = layers;
  return {
    markers,
    rings: () => spritesIn(things),
    /** The rings that show through towers. */
    traces: () => signs.children.filter((child) => child instanceof Sprite),
    pins: () => signs.children.filter((child) => !(child instanceof Sprite)),
  };
};
const placesOf = (all: Container[]) => all.map(({ x, y }) => ({ x, y }));

beforeEach(() => {
  // Accepts any drawing command: the markers paint themselves on a small canvas.
  const paint: unknown = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => paint) as never);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('markers', () => {
  it('put a ring, its trace and a pin on every marked lot, the ring among what stands on its tile', () => {
    const { markers, rings, traces, pins } = make();
    expect(markers.any).toBe(false);
    markers.mark([a, b]);
    for (const parts of [rings(), traces(), pins()]) expect(placesOf(parts)).toEqual([middle(a), middle(b)]);
    for (const [i, { tile }] of [a, b].entries()) {
      const { zIndex, parent } = rings()[i]!;
      expect(Math.floor(parent!.zIndex)).toBe(tile.x + tile.y);
      // Above the empty plot in the middle of the same tile.
      expect(zIndex).toBeGreaterThan(depthAt(tile.x + 0.5, tile.y + 0.5));
    }
    expect(markers.any).toBe(true);
  });

  it('take every part away from a lot that is no longer marked, and leave the others as they are', () => {
    const { markers, rings, traces, pins } = make();
    markers.mark([a, b]);
    const kept = [rings()[1], traces()[1], pins()[1]];
    const gone = [rings()[0]!, traces()[0]!, pins()[0]!];
    markers.mark([b, c]);
    for (const parts of [rings(), traces(), pins()]) expect(placesOf(parts)).toEqual([middle(b), middle(c)]);
    expect([rings()[0], traces()[0], pins()[0]]).toEqual(kept);
    expect(gone.every(({ destroyed }) => destroyed)).toBe(true);
    markers.mark([]);
    expect([...rings(), ...traces(), ...pins()]).toEqual([]);
    expect(markers.any).toBe(false);
  });

  it('number the pins in the order given, and again when it changes', () => {
    const { markers, pins } = make();
    const imageAt = ({ tile }: Lot) => spritesIn(pins().find(({ x, y }) => x === project(tile.x + 0.5, tile.y + 0.5).x && y === middle({ tile } as Lot).y) as Container)[0]!.texture;
    markers.mark([a, b]);
    const [one, two] = [imageAt(a), imageAt(b)];
    expect(one).not.toBe(two);
    markers.mark([b, a]);
    expect([imageAt(b), imageAt(a)]).toEqual([one, two]);
    markers.mark([c]);
    expect(imageAt(c)).toBe(one);
  });

  it('move with a lot that is elsewhere in a new town', () => {
    const { markers, rings, traces, pins } = make();
    markers.mark([a]);
    markers.mark([{ ...c, id: 'a' }]);
    for (const parts of [rings(), traces(), pins()]) expect(placesOf(parts)).toEqual([middle(c)]);
    expect(Math.floor(rings()[0]!.parent!.zIndex)).toBe(14);
    // Pins nearer the player cover the ones behind.
    expect(pins()[0]!.zIndex).toBe(middle(c).y);
  });

  it('pulse, unless they have to be still, and keep the size of the pin on screen', () => {
    const { markers, rings, traces, pins } = make();
    markers.mark([a]);
    const look = (time: number, zoom: number, still: boolean, hovered: string | null) => {
      markers.update(time, zoom, still, hovered);
      const [ring, trace, pin] = [rings()[0]!, traces()[0]!, pins()[0]!];
      expect(trace.scale.x).toBe(ring.scale.x);
      return { ring: ring.scale.x, alpha: ring.alpha, pin: pin.scale.x, head: pin.children[0]!.y };
    };
    const [low, high] = [look(0, 0.5, false, null), look(0.9, 0.5, false, null)];
    expect(high.ring).toBeGreaterThan(low.ring);
    expect(high.alpha).toBeGreaterThan(low.alpha);
    expect(high.head).toBeLessThan(low.head);
    expect(low.pin).toBe(2);
    expect(look(0, 0.25, false, null).pin).toBe(4);
    expect(look(0, 0.5, true, null)).toEqual(look(0.9, 0.5, true, null));
    const chosen = look(0, 0.5, true, 'a');
    expect(chosen.ring).toBeGreaterThan(look(0, 0.5, true, 'b').ring);
    expect(chosen.pin).toBeGreaterThan(2);
  });

  it('show the home with a pin of its own, behind the numbers, until it is no longer asked for', () => {
    const { markers, rings, pins } = make();
    const roof = { x: 40, y: 300 };
    markers.showHome(roof);
    // It never moves, so nothing has to be drawn for it.
    expect(markers.any).toBe(false);
    expect(rings()).toEqual([]);
    expect(placesOf(pins())).toEqual([roof]);
    markers.update(0, 0.5, true, null);
    expect(pins()[0]!.scale.x).toBe(2);
    // Even one as far north as a town may go.
    markers.mark([lot('far', -40, -40)]);
    const [home, first] = pins();
    expect(home!.zIndex).toBeLessThan(first!.zIndex);
    expect((home!.children[0] as Sprite).texture).not.toBe((first!.children[0] as Sprite).texture);
    markers.showHome({ x: 50, y: 310 });
    expect(placesOf(pins())).toContainEqual({ x: 50, y: 310 });
    expect(pins()).toHaveLength(2);
    markers.showHome(null);
    expect(placesOf(pins())).toEqual([middle(lot('far', -40, -40))]);
  });

  it('give back their images', () => {
    const { markers, rings, traces, pins } = make();
    markers.mark([a]);
    markers.showHome({ x: 0, y: 0 });
    const textures = [rings()[0]!, ...pins().map(({ children }) => children[0] as Sprite)].map(({ texture }) => texture);
    const sources = textures.map(({ source }) => source);
    markers.destroy();
    expect([...rings(), ...traces(), ...pins()]).toEqual([]);
    expect([...textures, ...sources].map(({ destroyed }) => destroyed)).toEqual(Array(6).fill(true));
  });
});
