import { Container, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { generateDistrict } from '../generator.ts';
import { project } from './iso.ts';
import { createLayers } from './layers.ts';
import { buildScene, type Scene } from './scene.ts';
import type { Art } from './sprites.ts';

const source = new TextureSource({ width: 10, height: 10 });
const art: Art = { texture: () => new Texture({ source, defaultAnchor: { x: 0.5, y: 0.5 } }), release: () => {} };
const only = (scene: Partial<Scene>): Scene => ({ ground: [], shadows: [], things: [], ...scene });
const thingAt = (x: number, y: number) => ({ ...project(x, y), depth: Math.floor(x) + Math.floor(y) + 0.5, pieces: [{ part: 'lamp' as const, x: 0, y: 0 }] });
const everything = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
const sprites = (root: Container): number => (root.children.length ? root.children.reduce((sum, child) => sum + sprites(child), 0) : root.constructor === Container ? 0 : 1);
const visible = (root: Container): number => (!root.visible ? 0 : root.children.length ? root.children.reduce((sum, child) => sum + visible(child), 0) : root.constructor === Container ? 0 : 1);

describe('layers', () => {
  const town = buildScene({ seed: 7, districts: [generateDistrict(7, 0)], buildings: [], shops: [] });

  it('hides what is off screen and nothing else', () => {
    const layers = createLayers(art);
    layers.add(town);
    const all = sprites(layers.world);
    expect(all).toBeGreaterThan(3000);
    expect(visible(layers.world)).toBe(all);
    const middle = project(12, 12);
    expect(layers.show({ left: middle.x - 300, top: middle.y - 200, right: middle.x + 300, bottom: middle.y + 200 })).toBe(true);
    expect(visible(layers.world)).toBeLessThan(all / 2);
    expect(visible(layers.world)).toBeGreaterThan(50);
    expect(layers.show(everything)).toBe(true);
    expect(visible(layers.world)).toBe(all);
    expect(layers.show(everything)).toBe(false);
  });

  it('keeps a tower whose roof alone reaches into the view', () => {
    const layers = createLayers(art);
    layers.add(only({ things: [{ ...thingAt(5.5, 5.5), pieces: [{ part: 'L-wall', x: 0, y: 0 }, { part: 'L-roof', x: 0, y: -350 }] }] }));
    const { x, y } = project(5.5, 5.5);
    layers.show({ left: x - 10, right: x + 10, top: y - 500, bottom: y - 380 });
    expect(visible(layers.world)).toBe(2);
    layers.show({ left: x - 10, right: x + 10, top: y - 900, bottom: y - 600 });
    expect(visible(layers.world)).toBe(0);
  });

  it('draws rows from back to front, and a passer-by in the row it stands in', () => {
    const layers = createLayers(art);
    layers.add(only({ things: [thingAt(6, 6), thingAt(2, 2), thingAt(4, 4)] }));
    const person = new Container({ ...project(3, 2) });
    layers.stand(person, 5.5);
    const row = person.parent!;
    const things = row.parent!;
    things.sortChildren();
    expect(things.children.map(({ zIndex }) => zIndex)).toEqual([4, 5, 8, 12]);
    layers.stand(person, 8.25);
    expect(person.parent).not.toBe(row);
    person.parent!.sortChildren();
    expect(person.parent!.children.map(({ zIndex }) => zIndex)).toEqual([8.25, 8.5]);
  });

  it('takes away exactly what was added', () => {
    const layers = createLayers(art);
    const kept = layers.add(only({ things: [thingAt(1, 1)], ground: [{ part: 'plot', x: 0, y: 0 }] }));
    const placed = layers.add(only({ things: [thingAt(1.2, 1)], ground: [{ part: 'grass', x: 0, y: 0 }], shadows: [{ part: 'lamp-shadow', x: 0, y: 0 }] }));
    expect(sprites(layers.world)).toBe(5);
    layers.remove(placed);
    expect(sprites(layers.world)).toBe(2);
    expect(placed.sprites.every(({ destroyed }) => destroyed)).toBe(true);
    expect(kept.sprites.some(({ destroyed }) => destroyed)).toBe(false);
  });
});
