import { Container, Rectangle, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { generateDistrict } from '../generator.ts';
import type { Building } from '../../contracts/types.ts';
import type { Box } from './camera.ts';
import { project } from './iso.ts';
import { createLayers } from './layers.ts';
import { frames, type PartName } from './parts.ts';
import { buildScene, landParts, lotParts, type Scene } from './scene.ts';
import type { Art } from './sprites.ts';

const source = new TextureSource({ width: 10, height: 10 });
/** Every image as large as it really is. */
const art: Art = {
  texture: (name) => {
    const [x, y, w, h, anchorX, anchorY] = frames[name] as [number, number, number, number, number, number, number];
    return new Texture({ source, frame: new Rectangle(x, y, w, h), defaultAnchor: { x: anchorX / w, y: anchorY / h } });
  },
  release: () => {},
};
const only = (scene: Partial<Scene>): Scene => ({ ground: [], shadows: [], things: [], ...scene });
const thingAt = (x: number, y: number) => ({ ...project(x, y), depth: Math.floor(x) + Math.floor(y) + 0.5, pieces: [{ part: 'lamp' as const, x: 0, y: 0 }] });
const everything = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
const sprites = (root: Container): number => (root.children.length ? root.children.reduce((sum, child) => sum + sprites(child), 0) : root.constructor === Container ? 0 : 1);
const visible = (root: Container): number => (!root.visible ? 0 : root.children.length ? root.children.reduce((sum, child) => sum + visible(child), 0) : root.constructor === Container ? 0 : 1);

/** All images in the world with the ground they cover, and whether they are drawn. */
function drawnBoxes(root: Container, x = 0, y = 0, shown = true): (Box & { shown: boolean })[] {
  return root.children.flatMap((child) => {
    const [atX, atY, seen] = [x + child.x, y + child.y, shown && child.visible];
    if (!(child instanceof Sprite)) return drawnBoxes(child, atX, atY, seen);
    const { texture, anchor, scale } = child;
    const [width, height] = [texture.width * scale.x, texture.height * scale.y];
    const [left, top] = [atX - anchor.x * width, atY - anchor.y * height];
    return [{ left, top, right: left + width, bottom: top + height, shown: seen }];
  });
}
/** Everything in the world in the order it is painted, sorted the way PixiJS does before drawing. */
function paintOrder(root: Container): Container[] {
  if (root.sortableChildren) root.sortChildren();
  return root.children.flatMap((child) => [child, ...paintOrder(child)]);
}
/** A view this large around a ground position. */
const viewAt = (x: number, y: number, width = 600, height = 400): Box => {
  const middle = project(x, y);
  return { left: middle.x - width / 2, top: middle.y - height / 2, right: middle.x + width / 2, bottom: middle.y + height / 2 };
};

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

  it('draws every image that reaches into the view, however little', () => {
    const layers = createLayers(art);
    layers.add(town);
    let [crossing, hidden] = [0, 0];
    for (const [x, y, width, height] of [[12, 12, 600, 400], [3, 20, 300, 900], [23, 1, 1500, 200], [0, 0, 40, 40], [12, 26, 800, 500], [6.5, 6.5, 2, 2]] as const) {
      const view = viewAt(x, y, width, height);
      layers.show(view);
      for (const { left, top, right, bottom, shown } of drawnBoxes(layers.world)) {
        if (!shown) hidden += 1;
        if (left >= view.right || right <= view.left || top >= view.bottom || bottom <= view.top) continue;
        crossing += 1;
        if (!shown) expect.fail(`An image at ${left},${top} is missing from the view at ${x},${y}`);
      }
    }
    expect(crossing).toBeGreaterThan(500);
    expect(hidden).toBeGreaterThan(10_000);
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

  it('draws everything that stands from back to front', () => {
    const layers = createLayers(art);
    const { sprites: placed } = layers.add(town);
    const things = new Set(placed.filter((made) => !(made instanceof Sprite)));
    const depths = paintOrder(layers.world).filter((made) => things.has(made)).map(({ zIndex }) => zIndex);
    expect(depths).toHaveLength(town.things.length);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });

  it('paints the same picture whatever is added first', () => {
    // Two districts side by side, with buildings: neighbouring kerbs, pavements and plots overlap a little.
    const districts = [generateDistrict(7, 0), generateDistrict(7, 1)];
    const sites = districts.flatMap(({ lots }) => lots).filter(({ kind }) => kind === 'building');
    const buildings = sites.map(({ id }, i): Building => (
      { id, nameIndex: 0, lotId: id, size: (['S', 'M', 'L'] as const)[i % 3]!, features: [], weeklyFeeCents: 0, anger: 0, angerLog: [] }));
    const land = [...landParts({ seed: 7, districts }).values()].map(({ build }) => build());
    const lots = [...lotParts({ districts, buildings, shops: [] }).values()].map(({ build }) => build());
    const painted = (scenes: Scene[]): string[] => {
      const layers = createLayers(art);
      for (const scene of scenes) layers.add(scene);
      return paintOrder(layers.world).filter((made) => made instanceof Sprite).map((made) => {
        const { x, y, width, height } = made.texture.frame;
        const [atX, atY] = made.parent!.isRenderGroup ? [0, 0] : [made.parent!.x, made.parent!.y];
        return `${x},${y},${width},${height} at ${(made.x + atX).toFixed(3)},${(made.y + atY).toFixed(3)}`;
      });
    };
    const expected = painted([...land, ...lots]);
    expect(expected.length).toBeGreaterThan(6000);
    // As the map does it: the lots, what is around the camera, and the rest.
    const middle = Math.floor(land.length / 3);
    const inSteps = [...lots, ...land.slice(middle, middle + 200), ...land.slice(middle + 200).toReversed(), ...land.slice(0, middle)];
    for (const order of [inSteps, [...land, ...lots].toReversed()]) {
      const found = painted(order);
      expect(found.length).toBe(expected.length);
      expect(found.findIndex((image, i) => image !== expected[i])).toBe(-1);
    }
  });

  it('paints flat things from back to front, also from one chunk to the next', () => {
    const layers = createLayers(art);
    const tiles = [0, 1, 15, 16, 17, 31, 32].flatMap((x) => [0, 1, 15, 16, 17, 31, 32].map((y) => ({ x, y })));
    const places = new Map<Container, { x: number; y: number }>();
    const lay = (part: PartName, { x, y }: { x: number; y: number }) =>
      layers.add(only({ ground: [{ part, ...project(x + 0.5, y + 0.5) }] })).sprites[0]!;
    for (const tile of tiles.toReversed()) places.set(lay('road-5', tile), tile);
    const order = paintOrder(layers.world).flatMap((made) => places.get(made) ?? []);
    expect(order).toHaveLength(tiles.length);
    order.forEach((back, i) => {
      for (const front of order.slice(0, i)) expect(front.x >= back.x && front.y >= back.y).toBe(false);
    });
  });

  it('shows the whole edge of a raised plot over the pavement in front', () => {
    for (const x of [3, 15]) {
      for (const first of ['plot', 'road-5'] as const) {
        const layers = createLayers(art);
        const made = { plot: { ground: [{ part: 'plot' as const, ...project(x + 0.5, 0.5) }] }, 'road-5': { ground: [{ part: 'road-5' as const, ...project(x + 1.5, 0.5) }] } };
        const placed = new Map([first, first === 'plot' ? 'road-5' as const : 'plot' as const].map((name) => [layers.add(only(made[name])).sprites[0]!, name]));
        expect(paintOrder(layers.world).flatMap((sprite) => placed.get(sprite as Sprite) ?? [])).toEqual(['road-5', 'plot']);
      }
    }
  });

  it('draws a passer-by between the far and the near side of its tile, wherever on it they are', () => {
    const layers = createLayers(art);
    const [person, car] = [new Container(), new Container()];
    const [walker, driver] = [layers.stand(person), layers.stand(car)];
    // Here before the tile has anything else on it.
    walker.move(0, 0, 5.9);
    driver.move(0, 0, 5.4);
    // In no order. The plot is a lot's, in the very middle of its tile.
    const names = new Map<Container, string>();
    for (const [name, depth] of [['near', 5.7], ['next tile', 6.1], ['far', 5.3], ['tile before', 4.9], ['plot', 5.5]] as const) {
      const { thing } = layers.add(only({ things: [{ ...project(2, 2), depth, lotId: name, pieces: [{ part: 'lamp', x: 0, y: 0 }] }] }));
      names.set(thing!, name);
    }
    names.set(person, 'person').set(car, 'car');
    const order = () => paintOrder(layers.world).flatMap((thing) => names.get(thing) ?? []);
    for (const depth of [5.9, 5.05, 5.45]) {
      walker.move(0, 0, depth);
      const both = depth < 5.4 ? ['person', 'car'] : ['car', 'person'];
      expect(order()).toEqual(['tile before', 'far', 'plot', ...both, 'near', 'next tile']);
    }
    walker.move(0, 0, 6.05);
    driver.move(0, 0, 4.2);
    expect(order()).toEqual(['car', 'tile before', 'far', 'plot', 'near', 'next tile', 'person']);
  });

  it('puts a passer-by where it is told', () => {
    const layers = createLayers(art);
    const person = new Container();
    layers.stand(person).move(30, 40, 5.5);
    expect(person.position).toMatchObject({ x: 30, y: 40 });
  });

  describe('something that walks', () => {
    /** On the tiles from (0, 20) to (20, 0), one row from left to right, with a lamp at the far left. */
    const walkIn = (view: Box) => {
      const layers = createLayers(art);
      layers.add(only({ things: [thingAt(0, 20)] }));
      layers.show(view);
      const person = new Container();
      const standing = layers.stand(person);
      const walkTo = (x: number, y = 20 - x): boolean => standing.move(project(x, y).x, project(x, y).y, Math.floor(x + y) + 0.5);
      const drawn = (): boolean => {
        let at: Container | null = person;
        while (at && at !== layers.world && at.visible) at = at.parent;
        return at === layers.world;
      };
      return { layers, person, standing, walkTo, drawn };
    };

    it('shows as soon as it enters a view that stays still, and leaves nothing behind', () => {
      const { layers, walkTo, drawn } = walkIn(viewAt(10, 10));
      expect(visible(layers.world)).toBe(0);
      expect(walkTo(2)).toBe(false);
      expect(drawn()).toBe(false);
      expect(walkTo(10)).toBe(true);
      expect(drawn()).toBe(true);
      expect(walkTo(10.5)).toBe(true);
      // The lamp far away in the same row is still skipped.
      expect(visible(layers.world)).toBe(0);
      // Its last picture has to be wiped away, once.
      expect(walkTo(18)).toBe(true);
      expect(drawn()).toBe(false);
      expect(visible(layers.world)).toBe(0);
      expect(walkTo(19)).toBe(false);
      expect(layers.show(viewAt(10.1, 10))).toBe(false);
    });

    it('needs no drawing while it rests', () => {
      const { walkTo } = walkIn(viewAt(10, 10));
      expect(walkTo(10)).toBe(true);
      expect(walkTo(10)).toBe(false);
    });

    it('shows or hides when the camera moves instead', () => {
      const { layers, person, walkTo, drawn } = walkIn(viewAt(10, 10));
      walkTo(3);
      walkTo(4);
      expect(layers.show(viewAt(4, 16))).toBe(true);
      expect(drawn()).toBe(true);
      expect(person.position).toMatchObject(project(4, 16));
      expect(layers.show(viewAt(4.1, 16))).toBe(false);
      expect(layers.show(viewAt(16, 4))).toBe(true);
      expect(drawn()).toBe(false);
    });

    it('shows with any part of it, a tile wide and two high', () => {
      const { layers, walkTo, drawn } = walkIn(everything);
      walkTo(10);
      const { x, y } = project(10, 10);
      const sides: [Box, boolean][] = [
        [{ left: x + 120, right: x + 500, top: y - 20, bottom: y }, true],
        [{ left: x - 500, right: x - 120, top: y - 20, bottom: y }, true],
        [{ left: x - 5, right: x + 5, top: y - 500, bottom: y - 250 }, true],
        [{ left: x - 5, right: x + 5, top: y + 60, bottom: y + 500 }, true],
        [{ left: x + 260, right: x + 500, top: y - 20, bottom: y }, false],
        [{ left: x - 500, right: x - 260, top: y - 20, bottom: y }, false],
        [{ left: x - 5, right: x + 5, top: y - 900, bottom: y - 400 }, false],
        [{ left: x - 5, right: x + 5, top: y + 200, bottom: y + 500 }, false],
      ];
      for (const [view, seen] of sides) {
        layers.show(view);
        expect(drawn()).toBe(seen);
      }
    });

    it('shows by its top when it is said to be taller', () => {
      const layers = createLayers(art);
      const { x, y } = project(5, 5);
      layers.show({ left: x - 100, right: x + 100, top: y - 900, bottom: y - 500 });
      expect(layers.stand(new Container()).move(x, y, 10.5)).toBe(false);
      expect(layers.stand(new Container(), 499).move(x, y, 10.5)).toBe(false);
      expect(layers.stand(new Container(), 501).move(x, y, 10.5)).toBe(true);
    });

    it('changes no list of what stands still', () => {
      const { layers, walkTo } = walkIn(everything);
      const changed = () => paintOrder(layers.world).filter((part) => part.isRenderGroup && part.renderGroup.structureDidChange);
      paintOrder(layers.world);
      for (const part of [layers.world, ...paintOrder(layers.world)]) if (part.isRenderGroup) part.renderGroup.structureDidChange = false;
      // Through the tile of the lamp as well.
      for (const x of [0, 0.3, 0.6, 1, 5]) walkTo(x);
      expect(layers.world.renderGroup.structureDidChange).toBe(true);
      expect(changed()).toEqual([]);
    });

    it('is gone once it leaves the map, whatever the camera does', () => {
      const { layers, person, walkTo, standing } = walkIn(viewAt(10, 10));
      walkTo(10);
      standing.leave();
      expect(person.parent).toBeNull();
      expect(person.destroyed).toBe(false);
      person.destroy();
      standing.leave();
      layers.show(viewAt(4, 16));
      expect(layers.show(viewAt(10, 10))).toBe(false);
      expect(visible(layers.world)).toBe(0);
    });

    it('can come back to the very place it left', () => {
      const { walkTo, standing, drawn } = walkIn(viewAt(10, 10));
      walkTo(10);
      standing.leave();
      expect(walkTo(10)).toBe(true);
      expect(drawn()).toBe(true);
    });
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
