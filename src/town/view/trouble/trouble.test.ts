import { Container, Rectangle, Sprite, Texture, TextureSource } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import type { Building, GameState, Id, IssueType, Task } from '../../../contracts/types.ts';
import { makeIssue, makeTask } from '../../../testing/make.ts';
import type { Box } from '../camera.ts';
import { project } from '../iso.ts';
import { createLayers } from '../layers.ts';
import { frames, type PartName } from '../parts.ts';
import type { Art } from '../sprites.ts';
import { createTrouble, type Site } from './trouble.ts';

const source = new TextureSource({ width: 10, height: 10 });
const textures = new Map(Object.entries(frames).map(([name, [x, y, w, h]]) =>
  [name, new Texture({ label: name, source, frame: new Rectangle(x, y, w, h), defaultAnchor: { x: 0.5, y: 0.5 } })]));
const art: Art = { texture: (name: PartName) => textures.get(name)!, release: () => {} };

const EVERYWHERE: Box = { left: -1e6, top: -1e6, right: 1e6, bottom: 1e6 };
const STREET = 0.45;
const FAR = 0.08;

/** A town of buildings ten tiles apart, and a clock. */
function town(count = 1) {
  const layers = createLayers(art);
  const map = createTrouble(layers, art);
  const state = { tasks: [] as Task[], buildings: [] as Building[], tick: 100_000, paused: false, meeting: null } as unknown as GameState;
  const sites = new Map<Id, Site>();
  const add = (id: Id, x: number): Building => {
    const building: Building = { id, nameIndex: 0, lotId: id, size: 'M', features: [], weeklyFeeCents: 0, anger: 0, angerLog: [] };
    state.buildings.push(building);
    sites.set(id, { thing: new Container(project(x + 0.5, 0.5)), front: 'l' });
    return building;
  };
  for (let i = 0; i < count; i += 1) add(`b${i}`, i * 10);
  let [now, still] = [50, false];
  /** One frame of 20 ms unless told otherwise. */
  const frame = ({ zoom = STREET, view = EVERYWHERE, seconds = 0.02, fresh = false } = {}): boolean => {
    now += seconds;
    map.read(state, now, fresh, ({ id }) => sites.get(id) ?? null);
    return map.update(now, zoom, view, still);
  };
  const settle = (options = {}): void => { for (let i = 0; i < 12; i += 1) frame(options); };
  const images = (from: Container = layers.world): { name: string; sprite: Sprite }[] =>
    (!from.visible ? [] : [...(from instanceof Sprite ? [{ name: from.texture.label!, sprite: from }] : []), ...from.children.flatMap((child) => images(child))]);
  const names = (): string[] => images().map(({ name }) => name).sort();
  const shows = (start: string): boolean => names().some((name) => name.startsWith(start));
  const issue = (type: IssueType, buildingId = 'b0', more: Partial<Task> = {}): Task => {
    const made = makeIssue({ id: `task-${state.tasks.length}`, issue: type, buildingId, createdTick: state.tick, dueTick: state.tick + 300, ...more });
    state.tasks.push(made);
    return made;
  };
  return { layers, map, state, sites, add, frame, settle, images, names, shows, issue, reduce: (on: boolean) => { still = on; } };
}
/** How everything stands: which image, where, how large. */
const picture = ({ images }: ReturnType<typeof town>): string[] => images().map(({ name, sprite }) =>
  `${name} ${sprite.x.toFixed(2)},${(sprite.y + sprite.parent!.y).toFixed(2)} ${sprite.scale.x.toFixed(3)} ${sprite.alpha.toFixed(3)}`);

describe('trouble on the map', () => {
  let map: { destroy(): void } | null = null;
  const open = (count?: number) => {
    const made = town(count);
    map = made.map;
    return made;
  };
  afterEach(() => {
    map?.destroy();
    map = null;
  });

  it('is there in the first picture of a game that already has it, as after loading', () => {
    const game = open();
    game.issue('fire');
    game.frame();
    expect(game.shows('blaze')).toBe(true);
    expect(game.names()).toContain('sign-fire');
  });

  it('comes and goes with the state, a tenth of a second later at most', () => {
    const game = open();
    game.settle();
    expect(game.names()).toEqual([]);
    game.issue('leakingPipe');
    game.settle({ seconds: 0.01 });
    expect(game.names()).toContain('sign-leakingPipe');
    expect(game.shows('leak')).toBe(true);
    game.state.tasks = [];
    game.settle({ seconds: 0.01 });
    expect(game.names()).toEqual([]);
  });

  it('is quiet when there is no trouble', () => {
    const game = open();
    game.frame();
    for (let i = 0; i < 50; i += 1) expect(game.frame()).toBe(false);
  });

  it('changes only the building concerned', () => {
    const game = open(2);
    game.issue('fire', 'b0');
    game.issue('leakingPipe', 'b1');
    game.reduce(true);
    game.settle();
    const pipe = game.images().find(({ name }) => name.startsWith('leak'))!.sprite;
    game.state.tasks.shift();
    game.settle();
    expect(game.shows('blaze')).toBe(false);
    expect(game.images().find(({ name }) => name.startsWith('leak'))!.sprite).toBe(pipe);
  });

  it('goes with a building that is lost, at once', () => {
    const game = open(2);
    game.issue('powerFailure', 'b0');
    game.issue('fire', 'b1');
    game.frame();
    game.state.buildings.shift();
    game.sites.get('b0')!.thing.destroy();
    game.sites.delete('b0');
    game.frame({ fresh: true });
    expect(game.names()).not.toContain('sign-powerFailure');
    expect(game.shows('M-candle')).toBe(false);
    expect(game.names()).toContain('sign-fire');
  });

  it('moves with a building that is drawn again elsewhere', () => {
    const game = open();
    game.issue('powerFailure');
    game.frame();
    const before = game.sites.get('b0')!.thing;
    const after = new Container(project(40.5, 0.5));
    game.sites.set('b0', { thing: after, front: 'l' });
    game.frame({ fresh: true });
    expect(after.tint).not.toBe(0xffffff);
    const far = after.x - before.x;
    for (const { sprite } of game.images()) {
      let x = sprite.x;
      for (let up = sprite.parent; up; up = up.parent) x += up.x;
      expect(Math.abs(x - after.x)).toBeLessThan(far / 10);
    }
  });

  it('darkens a building without power, and lights it again', () => {
    const game = open(2);
    const { thing } = game.sites.get('b0')!;
    game.issue('powerFailure');
    game.settle();
    expect(thing.tint).toBeLessThan(0x808090);
    expect(game.sites.get('b1')!.thing.tint).toBe(0xffffff);
    // Something else may still be wrong.
    game.issue('fire');
    game.state.tasks.shift();
    game.settle();
    expect(thing.tint).toBe(0xffffff);
    game.issue('powerFailure');
    game.settle();
    expect(thing.tint).not.toBe(0xffffff);
    game.state.tasks = [];
    game.settle();
    expect(thing.tint).toBe(0xffffff);
  });

  it('leaves the effects out from far away, but not the dark nor the signs', () => {
    const game = open();
    game.issue('powerFailure');
    game.settle({ zoom: FAR });
    expect(game.names()).toEqual(['sign-powerFailure']);
    expect(game.sites.get('b0')!.thing.tint).not.toBe(0xffffff);
    game.settle({ zoom: STREET });
    expect(game.shows('M-candle')).toBe(true);
    game.settle({ zoom: FAR });
    expect(game.names()).toEqual(['sign-powerFailure']);
  });

  it('rests from far away, so that the whole town is not drawn again and again', () => {
    const game = open();
    game.issue('fire');
    game.settle({ zoom: FAR });
    for (let i = 0; i < 50; i += 1) expect(game.frame({ zoom: FAR })).toBe(false);
  });

  it('has nothing to do off screen, and appears when it comes into view', () => {
    const game = open();
    game.issue('fire');
    const { x, y } = project(0.5, 0.5);
    const view = { left: x + 2000, right: x + 4000, top: y, bottom: y + 1000 };
    game.settle({ view });
    expect(game.names()).toEqual([]);
    for (let i = 0; i < 50; i += 1) expect(game.frame({ view })).toBe(false);
    game.frame({ view: { ...view, left: x - 100 } });
    expect(game.shows('blaze')).toBe(true);
    game.frame({ view });
    expect(game.names()).toEqual([]);
  });

  it('still shows the smoke of a tower whose foot is below the view', () => {
    const game = open();
    game.issue('fire');
    const { x, y } = project(0.5, 0.5);
    game.frame({ view: { left: x - 500, right: x + 500, top: y - 1500, bottom: y - 500 } });
    expect(game.shows('puff')).toBe(true);
  });

  it('moves at a dozen poses a second, however many frames there are', () => {
    const game = open();
    game.issue('fire');
    game.frame();
    let drawn = 0;
    for (let i = 0; i < 100; i += 1) if (game.frame({ seconds: 0.01 })) drawn += 1;
    expect(drawn).toBeGreaterThanOrEqual(11);
    expect(drawn).toBeLessThanOrEqual(13);
  });

  it.each([
    ['a pause', { paused: true }, { paused: false }],
    ['a meeting', { meeting: {} as GameState['meeting'] }, { meeting: null }],
  ])('stands still during %s and goes on after', (_, stop, go) => {
    const game = open();
    game.issue('fire');
    game.settle();
    Object.assign(game.state, stop);
    game.settle();
    const held = picture(game);
    for (let i = 0; i < 100; i += 1) expect(game.frame()).toBe(false);
    Object.assign(game.state, go);
    game.settle();
    expect(picture(game)).not.toEqual(held);
  });

  it('goes on from where it was after the tab was hidden, without a leap', () => {
    const [away, here] = [town(), town()];
    for (const game of [away, here]) {
      game.issue('fire');
      game.settle();
    }
    away.frame({ seconds: 600 });
    here.frame({ seconds: 0.25 });
    expect(picture(away)).toEqual(picture(here));
    away.map.destroy();
    here.map.destroy();
  });

  it('stands still with reduced motion, and shows as much', () => {
    const game = open(2);
    game.issue('fire');
    game.issue('elevatorCrash');
    game.state.buildings[1]!.anger = 100;
    game.state.tasks.push(makeTask({ id: 'm', kind: 'meeting', buildingId: 'b1', dueTick: game.state.tick + 100 }));
    game.settle();
    const things = (names: string[]): string[] => names.map((name) => name.replace(/-\d$/, '')).sort();
    const moving = things(game.names());
    game.reduce(true);
    game.frame();
    const held = picture(game);
    for (let i = 0; i < 100; i += 1) expect(game.frame()).toBe(false);
    expect(picture(game)).toEqual(held);
    expect(things(game.names())).toEqual(moving);
    // The smoke is a whole plume, not one lump at the roof.
    const smoke = game.images().filter(({ name }) => name.startsWith('puff')).map(({ sprite }) => sprite.y);
    expect(Math.max(...smoke) - Math.min(...smoke)).toBeGreaterThan(150);
    game.reduce(false);
    game.settle();
    expect(picture(game)).not.toEqual(held);
  });

  it('has balconies that fill with the anger', () => {
    const game = open();
    const outside = (): number => game.names().filter((name) => /^(balcony|window)/.test(name)).length;
    const seen = [0, 29, 30, 60, 90, 100].map((anger) => {
      game.state.buildings[0]!.anger = anger;
      game.settle();
      return outside();
    });
    expect(seen.slice(0, 3)).toEqual([0, 0, 1]);
    expect(seen[3]).toBeGreaterThan(1);
    expect(seen[4]).toBeGreaterThan(seen[3]!);
    expect(game.shows('crowd')).toBe(true);
    game.state.buildings[0]!.anger = 40;
    game.settle();
    expect(game.shows('crowd')).toBe(false);
  });
});

describe('signs', () => {
  it('say what, how many and whether it is late', () => {
    const game = town();
    game.issue('fire');
    game.settle();
    expect(game.names().filter((name) => /^(sign|late|count)/.test(name))).toEqual(['sign-fire']);
    game.issue('deadLight');
    game.settle();
    expect(game.names().filter((name) => /^(sign|late|count)/.test(name))).toEqual(['count-2', 'sign-fire']);
    game.state.tick += 300;
    game.settle();
    expect(game.names().filter((name) => /^(sign|late|count)/.test(name))).toEqual(['count-2', 'late', 'sign-fire']);
    for (let i = 0; i < 7; i += 1) game.state.tasks.push(makeTask({ id: `e${i}`, kind: 'email', buildingId: 'b0', dueTick: 0 }));
    game.settle();
    expect(game.names()).toContain('count-9');
    game.issue('stuckDoor');
    game.settle();
    expect(game.names()).toContain('count-9+');
  });

  it('keep their size on screen and stand above the roof', () => {
    const game = town();
    game.issue('fire');
    game.reduce(true);
    const width = (zoom: number): number => {
      game.settle({ zoom });
      const { sprite } = game.images().find(({ name }) => name === 'sign-fire')!;
      const root = sprite.parent!.parent!;
      expect(root.y).toBeLessThan(game.sites.get('b0')!.thing.y - 4 * 0.34 * 156);
      return sprite.width * root.scale.x * zoom;
    };
    expect(width(1)).toBeCloseTo(width(0.45), 5);
    expect(width(FAR)).toBeGreaterThan(width(1) * 0.6);
  });

  it('stay large from far away when they cannot wait: a severe problem and a called meeting', () => {
    const game = town(3);
    game.issue('deadLight', 'b0');
    game.issue('fire', 'b1');
    game.state.tasks.push(makeTask({ id: 'm', kind: 'meeting', buildingId: 'b2', dueTick: game.state.tick + 100 }));
    game.settle({ zoom: FAR });
    const sizeOfSign = (name: string): number => game.images().find((image) => image.name === name)!.sprite.parent!.parent!.scale.x * FAR;
    expect(sizeOfSign('sign-fire')).toBeCloseTo(0.8, 5);
    expect(sizeOfSign('sign-meeting')).toBeCloseTo(0.8, 5);
    expect(sizeOfSign('sign-deadLight')).toBeCloseTo(0.56, 5);
  });

  it('answer to the pointer, the worst in front', () => {
    const game = town(2);
    game.issue('deadLight', 'b0');
    game.reduce(true);
    game.settle();
    const root = (name: string): Container => game.images().find((image) => image.name === name)!.sprite.parent!.parent!;
    const { x, y } = root('sign-deadLight');
    // The middle of a sign is 30 view pixels above its tip.
    expect(game.map.signAt({ x, y: y - 30 / STREET }, STREET)).toBe('b0');
    expect(game.map.signAt({ x: x + 24 / STREET, y: y - 30 / STREET }, STREET)).toBe('b0');
    expect(game.map.signAt({ x: x + 40 / STREET, y: y - 30 / STREET }, STREET)).toBeNull();
    expect(game.map.signAt({ x, y: y + 20 / STREET }, STREET)).toBeNull();
    // A worse one right behind it takes the place and the click.
    game.sites.get('b1')!.thing.position.set(x, game.sites.get('b0')!.thing.y - 20);
    game.issue('fire', 'b1');
    game.settle({ fresh: true });
    expect(game.names()).not.toContain('sign-deadLight');
    expect(game.map.signAt({ x, y: y - 30 / STREET }, STREET)).toBe('b1');
    game.state.tasks = [];
    game.settle();
    expect(game.map.signAt({ x, y: y - 30 / STREET }, STREET)).toBeNull();
  });

  it('answer to the pointer as they are drawn: the worse one where two meet, and not one that is hidden', () => {
    const game = town(2);
    game.issue('deadLight', 'b0');
    game.issue('fire', 'b1');
    game.reduce(true);
    game.settle();
    const root = (name: string): Container => game.images().find((image) => image.name === name)!.sprite.parent!.parent!;
    const bad = root('sign-fire');
    const y = bad.y - 30 / STREET;
    /** Moves the building of the lesser sign, so that this is so many view pixels to the right of the worse one. */
    const beside = (pixels: number): void => {
      game.sites.set('b0', { thing: new Container(), front: 'l' });
      game.settle({ fresh: true, zoom: 1 });
      const lesser = root('sign-deadLight');
      game.sites.set('b0', { thing: new Container({ x: bad.x + pixels / STREET, y: bad.y - lesser.y }), front: 'l' });
      game.settle({ fresh: true });
    };
    beside(38);
    expect(game.names()).toEqual(expect.arrayContaining(['sign-deadLight', 'sign-fire']));
    expect(game.map.signAt({ x: bad.x + 18 / STREET, y }, STREET)).toBe('b1');
    expect(game.map.signAt({ x: bad.x + 20 / STREET, y }, STREET)).toBe('b1');
    expect(game.map.signAt({ x: bad.x + 40 / STREET, y }, STREET)).toBe('b0');
    beside(10);
    expect(game.names()).not.toContain('sign-deadLight');
    expect(game.map.signAt({ x: bad.x + 17 / STREET, y: bad.y - 3 / STREET }, STREET)).toBeNull();
  });

  it('make way for a worse one as the camera moves away, and come back', () => {
    const game = town(2);
    game.issue('deadLight', 'b0');
    game.issue('fire', 'b1');
    const whole = (zoom: number): string[] => {
      game.settle({ zoom });
      return game.names().filter((name) => name.startsWith('sign'));
    };
    // Ten tiles are 1,280 world pixels across: 1,280 at zoom 1, but 19 at .015.
    expect(whole(1)).toEqual(['sign-deadLight', 'sign-fire']);
    expect(whole(0.015)).toEqual(['sign-fire']);
    expect(whole(1)).toEqual(['sign-deadLight', 'sign-fire']);
  });

  it('hop when they cannot wait, and only then', () => {
    for (const [type, hops] of [['fire', true], ['leakingPipe', false], ['deadLight', false]] as const) {
      const game = town();
      game.issue(type);
      const heights = new Set<number>();
      for (let i = 0; i < 60; i += 1) {
        game.frame();
        heights.add(game.images().find(({ name }) => name.startsWith('sign'))!.sprite.parent!.y);
      }
      expect(heights.size > 1).toBe(hops);
      expect(Math.max(...heights)).toBeLessThanOrEqual(0);
    }
  });

  it('never hop with reduced motion, nor as a token', () => {
    const lifts = (game: ReturnType<typeof town>, name: string, zoom: number): Set<number> => {
      const seen = new Set<number>();
      for (let i = 0; i < 60; i += 1) {
        game.frame({ zoom });
        seen.add(game.images().find((image) => image.name === name)!.sprite.parent!.y);
      }
      return seen;
    };
    const calm = town();
    calm.issue('fire');
    calm.reduce(true);
    expect(lifts(calm, 'sign-fire', STREET)).toEqual(new Set([0]));

    const crowded = town(2);
    crowded.sites.set('b1', { thing: new Container({ x: crowded.sites.get('b0')!.thing.x + 32 / STREET, y: crowded.sites.get('b0')!.thing.y }), front: 'l' });
    crowded.issue('fire', 'b0');
    crowded.state.tasks.push(makeTask({ id: 'm', kind: 'meeting', buildingId: 'b1', dueTick: crowded.state.tick + 100 }));
    expect(lifts(crowded, 'token-severe', STREET)).toEqual(new Set([0]));
  });

  it('are gone with the map', () => {
    const game = town();
    game.issue('fire');
    game.settle();
    game.map.destroy();
    expect(game.names()).toEqual([]);
  });
});
