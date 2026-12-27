// @vitest-environment jsdom
import { Sprite, Texture, TextureSource, type Container } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Building, GameState } from '../../contracts/types.ts';
import type { TownView } from '../../contracts/view.ts';
import { createBaseState } from '../../engine/helpers.ts';
import { makeIssue } from '../../testing/make.ts';
import { generateDistrict } from '../generator.ts';
import { signHeight } from './trouble/staging.ts';

const fake = vi.hoisted(() => ({
  renderers: [] as { canvas: HTMLCanvasElement; world: Container | null; draws: number; destroyed: number; sizes: number[][] }[],
  released: 0,
  failArt: false,
  failGl: false,
}));

// No WebGL in jsdom: this renderer only keeps account of what it is asked.
vi.mock('pixi.js', async (original) => ({
  ...await original<typeof import('pixi.js')>(),
  WebGLRenderer: class {
    canvas = document.createElement('canvas');
    world: unknown = null;
    draws = 0;
    destroyed = 0;
    sizes: number[][] = [];
    constructor() {
      this.canvas.setPointerCapture = () => {};
      fake.renderers.push(this as never);
    }
    async init() { if (fake.failGl) throw new Error('no WebGL here'); }
    resize(...size: number[]) { this.sizes.push(size); }
    render(stage: { children: unknown[] }) {
      this.draws += 1;
      this.world = stage.children[0];
    }
    destroy() {
      this.destroyed += 1;
      this.canvas.remove();
    }
  },
}));
vi.mock('./sprites.ts', async (original) => ({
  ...await original<typeof import('./sprites.ts')>(),
  loadArt: async () => {
    if (fake.failArt) throw new Error('404');
    const texture = new Texture({ source: new TextureSource({ width: 10, height: 10 }), defaultAnchor: { x: 0.5, y: 0.5 } });
    return { texture: () => texture, release: () => { fake.released += 1; } };
  },
}));
const { createTownView } = await import('./view.ts');
/** Nothing covers the map. */
const WHOLE = { left: 0, top: 0, right: 1_280, bottom: 720 };
const { HEIGHT_UNIT, project } = await import('./iso.ts');

const seed = 7;
const makeState = (from = seed): GameState => {
  const districts = [generateDistrict(from, 0)];
  const lotId = districts[0]!.lots.find(({ kind }) => kind === 'building')!.id;
  const building: Building = { id: 'home', nameIndex: 0, lotId, size: 'M', features: [], weeklyFeeCents: 0, anger: 0, angerLog: [] };
  // Paused, so that nobody in town moves unless a test wants it.
  return { ...createBaseState(from), town: { seed: from, districts }, buildings: [building], shops: [], paused: true };
};

let host: HTMLElement;
let time: number;
let reduced: boolean;
const observers: { host: Element | null; report(): void }[] = [];
const picked: string[] = [];
const options = { onSelectBuilding: (id: string) => picked.push(`building ${id}`), onSelectLot: (id: string) => picked.push(`lot ${id}`) };
const setSize = (width: number, height: number): void => {
  Object.defineProperties(host, { clientWidth: { value: width, configurable: true }, clientHeight: { value: height, configurable: true } });
};
const last = () => fake.renderers.at(-1)!;
/** Some frames of 20 ms. */
const frames = (view: TownView, state: GameState, count = 1): void => {
  for (let i = 0; i < count; i += 1) {
    time += 20;
    view.render(state);
  }
};
/** Where a tile's middle shows. */
const onScreen = (tile: { x: number; y: number }, height = 0): { clientX: number; clientY: number } => {
  const { position, scale } = last().world!;
  const at = project(tile.x + 0.5, tile.y + 0.5, height);
  return { clientX: at.x * scale.x + position.x, clientY: at.y * scale.x + position.y };
};
/** Every image in the town, wherever it is in the layers. */
const images = (from: Container = last().world!): Sprite[] => [...(from instanceof Sprite ? [from] : []), ...from.children.flatMap((child) => images(child))];
/** The images that make what is under the pointer brighter. */
const glowing = (): Sprite[] => images().filter(({ blendMode }) => blendMode === 'add');
const zoomOut = (): void => { last().canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 3000, ctrlKey: true, clientX: 640, clientY: 360 })); };
const send = (type: string, at: object): void => { last().canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, button: 0, ...at })); };
const click = (at: object): void => {
  send('pointerdown', at);
  send('pointerup', at);
};

beforeEach(() => {
  fake.renderers.length = 0;
  Object.assign(fake, { released: 0, failArt: false, failGl: false });
  observers.length = 0;
  picked.length = 0;
  time = 1000;
  reduced = false;
  host = document.createElement('div');
  document.body.append(host);
  setSize(1280, 720);
  vi.spyOn(performance, 'now').mockImplementation(() => time);
  vi.stubGlobal('matchMedia', () => ({ get matches() { return reduced; } }));
  vi.stubGlobal('ResizeObserver', class {
    entry: (typeof observers)[number];
    constructor(callback: () => void) {
      observers.push(this.entry = { host: null, report() { if (this.host) callback(); } });
    }
    observe(element: Element) { this.entry.host = element; }
    disconnect() { this.entry.host = null; }
  });
  // Accepts any drawing command: the markers paint themselves on a small canvas.
  const paint: unknown = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => paint) as never);
});
afterEach(() => {
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the town view', () => {
  it('starts on the street of the first building', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    const { access } = state.town.districts[0]!.lots.find(({ id }) => id === state.buildings[0]!.lotId)!;
    const { clientX, clientY } = onScreen(access);
    // The edge of the town may keep it from the exact middle.
    expect(clientX).toBeGreaterThan(0);
    expect(clientX).toBeLessThan(1280);
    expect(clientY).toBeGreaterThan(0);
    expect(clientY).toBeLessThan(720);
    expect(last().world!.scale.x).toBe(0.45);
    expect(last().canvas.getAttribute('aria-label')).toContain('Mapa');
  });

  it('draws only when something changed', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state, 5);
    expect(last().draws).toBe(1);
    state.shops.push({ id: 's', lotId: state.town.districts[0]!.lots[0]!.id });
    frames(view, state, 5);
    expect(last().draws).toBe(2);
    last().canvas.dispatchEvent(new Event('webglcontextrestored'));
    frames(view, state, 5);
    expect(last().draws).toBe(3);
  });

  it('gives up when the graphics stay lost, but not when they come back', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    const seconds = (count: number) => frames(view, state, count * 50);
    last().canvas.dispatchEvent(new Event('webglcontextlost'));
    seconds(3);
    last().canvas.dispatchEvent(new Event('webglcontextrestored'));
    seconds(10);
    last().canvas.dispatchEvent(new Event('webglcontextlost'));
    // The tab was hidden for an hour. Only time in which the player looks at an empty map counts.
    time += 3_600_000;
    seconds(3);
    expect(() => seconds(3)).toThrow('lost');
  });

  it('draws trouble while it lasts, and rests again after', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state, 5);
    const calm = images().length;
    state.tasks.push(makeIssue({ id: 'fire', issue: 'fire', buildingId: 'home', dueTick: state.tick + 100 }));
    frames(view, state, 6);
    expect(images().length).toBeGreaterThan(calm);
    state.tasks.length = 0;
    frames(view, state, 6);
    expect(images().length).toBe(calm);
    const { draws } = last();
    frames(view, state, 60);
    expect(last().draws).toBe(draws);
  });

  it('builds and draws the whole town in the frames after the first, and then rests', async () => {
    const state = makeState();
    const whole = await createTownView(host, options);
    frames(whole, state, 3);
    const all = images().length;
    whole.destroy();

    // Now building takes time: two milliseconds for each look at the clock.
    vi.spyOn(performance, 'now').mockImplementation(() => time += 2);
    const view = await createTownView(host, options);
    frames(view, state);
    expect(images().length).toBeLessThan(all);
    let built = images().length;
    for (let i = 0; i < 2_000 && built < all; i += 1) {
      const [{ draws }, before] = [last(), built];
      frames(view, state);
      built = images().length;
      expect([built > before, last().draws]).toEqual([true, draws + 1]);
    }
    expect(built).toBe(all);
    frames(view, state, 5);
    const { draws } = last();
    frames(view, state, 50);
    expect(last().draws).toBe(draws);
  });

  it('takes the sign away in the very frame in which the building goes', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    state.phase = 'running';
    state.tasks.push(makeIssue({ id: 'light', issue: 'powerFailure', buildingId: 'home', dueTick: state.tick + 100 }));
    const signs = () => (last().world!.children.at(-1) as Container).children.filter(({ zIndex }) => zIndex < 0);
    frames(view, state, 2);
    expect(signs()).toHaveLength(1);
    state.buildings.pop();
    frames(view, state);
    expect(signs()).toEqual([]);
  });

  it('selects a building by the sign above its roof', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    state.tasks.push(makeIssue({ id: 'light', issue: 'deadLight', buildingId: 'home', dueTick: state.tick + 100 }));
    frames(view, state);
    const lot = state.town.districts[0]!.lots.find(({ id }) => id === state.buildings[0]!.lotId)!;
    const roof = onScreen(lot.tile, signHeight(state.buildings[0]!) / HEIGHT_UNIT);
    const sign = { clientX: roof.clientX, clientY: roof.clientY - 44 };
    click(sign);
    expect(picked).toEqual(['building home']);
    state.tasks.length = 0;
    frames(view, state, 6);
    click(sign);
    expect(picked).toEqual(['building home']);
  });

  it('draws every frame while somebody moves, and rests with a paused game', async () => {
    reduced = true;
    const view = await createTownView(host, options);
    const state = makeState();
    const { roads } = state.town.districts[0]!;
    const { x, y } = state.player.pos;
    const beside = roads.find((tile) => Math.abs(tile.x - x) + Math.abs(tile.y - y) === 1)!;
    Object.assign(state, { paused: false, phase: 'running' });
    frames(view, state, 5);
    expect(last().draws).toBe(1);
    const route = { path: [{ x, y }, beside], teleportAfter: null, distance: 1 };
    state.player.movement = { route, elapsedTicks: 0, totalTicks: 20 };
    for (let i = 0; i < 10; i += 1) {
      state.tick += 1;
      state.player.movement.elapsedTicks += 1;
      frames(view, state, 5);
    }
    expect(last().draws).toBeGreaterThan(45);
    state.paused = true;
    frames(view, state, 20);
    const { draws } = last();
    frames(view, state, 20);
    expect(last().draws).toBe(draws);
    view.destroy();
  });

  it('draws the steps of people 20 times a second from far away', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    // All 26 districts, so that the whole town is a long way off.
    for (let i = 1; i < 26; i += 1) state.town.districts.push(generateDistrict(seed, i));
    const { x, y } = state.player.pos;
    const beside = state.town.districts[0]!.roads.find((tile) => Math.abs(tile.x - x) + Math.abs(tile.y - y) === 1)!;
    Object.assign(state, { paused: false, phase: 'running' });
    frames(view, state);
    for (let i = 0; i < 20; i += 1) zoomOut();
    frames(view, state, 100);
    expect(last().world!.scale.x).toBeLessThan(0.13);
    state.player.movement = { route: { path: [{ x, y }, beside], teleportAfter: null, distance: 1 }, elapsedTicks: 0, totalTicks: 20 };
    const before = last().draws;
    // One second.
    for (let i = 0; i < 10; i += 1) {
      state.tick += 1;
      state.player.movement.elapsedTicks += 1;
      frames(view, state, 5);
    }
    expect(last().draws - before).toBeGreaterThan(12);
    expect(last().draws - before).toBeLessThanOrEqual(21);
  });

  it('selects a building or a marked lot on a click, and nothing else', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    const { lots } = state.town.districts[0]!;
    const home = lots.find(({ id }) => id === state.buildings[0]!.lotId)!;
    const other = lots.find(({ id, kind }) => kind === 'building' && id !== home.id)!;
    frames(view, state);
    click(onScreen(home.tile, 0.5));
    click(onScreen(other.tile));
    expect(picked).toEqual(['building home']);
    view.highlightLots([other.id]);
    frames(view, state);
    click(onScreen(other.tile));
    expect(picked).toEqual(['building home', `lot ${other.id}`]);
    view.highlightLots([]);
    frames(view, state);
    click(onScreen(other.tile));
    expect(picked).toHaveLength(2);
    // A building that is lost can no longer be picked.
    state.buildings.pop();
    frames(view, state);
    click(onScreen(home.tile, 0.5));
    expect(picked).toHaveLength(2);
  });

  it('shows a pointer over what can be clicked only', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    const home = state.town.districts[0]!.lots.find(({ id }) => id === state.buildings[0]!.lotId)!;
    frames(view, state);
    send('pointermove', onScreen(home.tile, 0.5));
    frames(view, state);
    expect(last().canvas.style.cursor).toBe('pointer');
    expect(last().draws).toBe(2);
    send('pointermove', onScreen({ x: home.tile.x, y: home.tile.y }, -3));
    frames(view, state);
    expect(last().canvas.style.cursor).toBe('grab');
    expect(last().draws).toBe(3);
  });

  it('pulses markers, but keeps them still with reduced motion and when the same lots are set again', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    const ids = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'shop').map(({ id }) => id);
    view.highlightLots(ids);
    frames(view, state, 5);
    expect(last().draws).toBe(5);
    reduced = true;
    frames(view, state, 5);
    // Once, to take the traffic off the streets.
    expect(last().draws).toBe(6);
    view.highlightLots([...ids]);
    frames(view, state);
    expect(last().draws).toBe(6);
    // Their numbers are different ones now.
    view.highlightLots([...ids].reverse());
    frames(view, state);
    expect(last().draws).toBe(7);
    view.highlightLots(ids.slice(1));
    frames(view, state);
    expect(last().draws).toBe(8);
  });

  it('glides to a tile, and jumps with reduced motion', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    const target = { x: 12, y: 12 };
    const middle = { clientX: 640, clientY: 360 };
    const away = (): number => Math.hypot(onScreen(target).clientX - middle.clientX, onScreen(target).clientY - middle.clientY);
    frames(view, state);
    const before = away();
    expect(before).toBeGreaterThan(50);
    view.focusOn(target, WHOLE);
    frames(view, state, 5);
    expect(away()).toBeGreaterThan(5);
    expect(away()).toBeLessThan(before);
    frames(view, state, 60);
    expect(away()).toBeLessThan(2);
    reduced = true;
    view.focusOn({ x: 8, y: 14 }, WHOLE);
    frames(view, state);
    expect(away()).toBeGreaterThan(50);
    const jumped = last().draws;
    frames(view, state, 3);
    expect(last().draws).toBe(jumped);
  });

  /** What the first shop's panel and the tutorial leave free on a small screen. */
  const free = { left: 420, top: 90, right: 1270, bottom: 520 };
  const inFree = ({ clientX, clientY }: { clientX: number; clientY: number }): boolean =>
    clientX > free.left && clientX < free.right && clientY - 76 > free.top && clientY < free.bottom;

  it('frames the first shop lots of a town, with their pins, in the part that is free', async () => {
    reduced = true;
    for (const from of [2, 3, 4]) {
      const view = await createTownView(host, options);
      const state = makeState(from);
      frames(view, state);
      const lots = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'shop').map(({ tile }) => tile);
      view.frame(lots, free);
      frames(view, state);
      expect(lots.map((tile) => inFree(onScreen(tile))), `seed ${from}`).toEqual([true, true, true]);
      view.destroy();
    }
  });

  it('frames in the size the window has just got, before the browser reports it', async () => {
    reduced = true;
    setSize(1920, 1080);
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    const lots = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'shop').map(({ tile }) => tile);
    // Browsers send `resize` first, then ask for a frame, and only then call the observers.
    setSize(1280, 720);
    view.frame(lots, free);
    frames(view, state);
    expect(last().sizes.at(-1)).toEqual([1280, 720, 1]);
    expect(lots.map((tile) => inFree(onScreen(tile)))).toEqual([true, true, true]);
    observers[0]!.report();
    frames(view, state, 3);
    expect(lots.map((tile) => inFree(onScreen(tile)))).toEqual([true, true, true]);
  });

  it('frames at once in a town it has not shown yet, and glides otherwise', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    const corners = [{ x: 22, y: 22 }, { x: 14, y: 22 }];
    view.frame(corners, free);
    frames(view, state);
    expect(corners.every((tile) => inFree(onScreen(tile)))).toBe(true);
    view.frame([{ x: 2, y: 2 }], free);
    frames(view, state, 3);
    expect(inFree(onScreen({ x: 2, y: 2 }))).toBe(false);
    frames(view, state, 60);
    expect(inFree(onScreen({ x: 2, y: 2 }))).toBe(true);
    expect(last().world!.scale.x).toBe(0.45);
  });

  it('keeps the view after framing until the player is back within the usual limits, which then hold again', async () => {
    reduced = true;
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    const south = { x: 23, y: 23 };
    view.focusOn(south, WHOLE);
    frames(view, state);
    const usual = onScreen(south).clientY;
    view.frame([south], free);
    frames(view, state, 3);
    const framed = onScreen(south).clientY;
    expect(framed).toBeLessThan(usual - 50);
    // Nothing pulls the map back while nobody touches it.
    frames(view, state, 5);
    expect(onScreen(south).clientY).toBe(framed);
    view.focusOn({ x: 12, y: 12 }, WHOLE);
    frames(view, state, 2);
    view.focusOn(south, WHOLE);
    frames(view, state);
    expect(onScreen(south).clientY).toBe(usual);
  });

  it('marks the first building over its roof while the shop is chosen, inside the free part', async () => {
    reduced = true;
    const view = await createTownView(host, options);
    const state = { ...makeState(), phase: 'choosingShop' as const };
    // In the north, and framed with the far south: then every pixel of height counts.
    const { lots } = state.town.districts[0]!;
    const north = lots.reduce((least, lot) => (lot.tile.x + lot.tile.y < least.tile.x + least.tile.y ? lot : least));
    state.buildings[0]!.lotId = north.id;
    view.frame([north.tile, { x: 23, y: 23 }], free);
    frames(view, state, 2);
    const signs = () => (last().world!.children.at(-1) as Container).children.filter((child) => !(child instanceof Sprite) && child.visible);
    expect(signs()).toHaveLength(1);
    const { position, scale } = last().world!;
    const tip = { x: signs()[0]!.x * scale.x + position.x, y: signs()[0]!.y * scale.y + position.y };
    const box = view.boxOf('home')!;
    expect(tip.x).toBeCloseTo((box.left + box.right) / 2, 0);
    expect(tip.y).toBeCloseTo(box.top, 0);
    // The pin is 76 high.
    expect(tip.y - 76).toBeGreaterThanOrEqual(free.top);
    state.shops.push({ id: 's', lotId: state.town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id });
    frames(view, { ...state, phase: 'running' });
    expect(signs()).toHaveLength(0);
  });

  it('knows where a building is drawn', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    expect(view.boxOf('home')).toBeNull();
    frames(view, state);
    expect(view.boxOf('nobody')).toBeNull();
    const { tile } = state.town.districts[0]!.lots.find(({ id }) => id === state.buildings[0]!.lotId)!;
    const box = view.boxOf('home')!;
    const { clientX, clientY } = onScreen(tile);
    expect((box.left + box.right) / 2).toBeCloseTo(clientX, 0);
    expect(box.top).toBeLessThan(clientY - 40);
    expect(box.bottom).toBeGreaterThan(clientY);
    // Its walls and roof answer to the pointer inside the box, and nothing does outside.
    click({ clientX, clientY: box.top + 10 });
    click({ clientX: box.left - 5, clientY });
    expect(picked).toEqual(['building home']);
  });

  it('draws every district that opens, and lets the camera go there and further out', async () => {
    reduced = true;
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    const fullyOut = (): number => {
      for (let i = 0; i < 20; i += 1) zoomOut();
      frames(view, state);
      return last().world!.scale.x;
    };
    // With 256 around it, one district is 6656 wide and two are 9728.
    expect(fullyOut()).toBeCloseTo(1280 / 6656, 9);
    const land = [images().length];
    for (const [index, middle] of [[1, { x: 36, y: 12 }], [2, { x: 36, y: 36 }]] as const) {
      state.town.districts.push(generateDistrict(seed, index));
      // Asked for before the map has seen the district.
      view.focusOn(middle, WHOLE);
      frames(view, state);
      land.push(images().length);
      expect(Math.abs(onScreen(middle).clientX - 640)).toBeLessThan(2);
      expect(Math.abs(onScreen(middle).clientY - 360)).toBeLessThan(2);
      const { lots } = state.town.districts[index]!;
      const free = lots.find(({ kind }) => kind === 'building')!;
      view.highlightLots([free.id]);
      frames(view, state);
      click(onScreen(free.tile));
      expect(picked.pop()).toBe(`lot ${free.id}`);
      if (index === 1) expect(fullyOut()).toBeCloseTo(1280 / 9728, 9);
    }
    // At least the ground of 24 by 24 tiles each time.
    expect(land[1]! - land[0]!).toBeGreaterThan(576);
    expect(land[2]! - land[1]!).toBeGreaterThan(576);
  });

  it('keeps the camera within the town when its host changes size', async () => {
    reduced = true;
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    for (let i = 0; i < 20; i += 1) zoomOut();
    frames(view, state);
    setSize(2560, 1440);
    observers[0]!.report();
    frames(view, state);
    // The whole town, larger, and still in the middle.
    expect(last().world!.scale.x).toBeCloseTo(2560 / 6656, 9);
    expect(Math.abs(onScreen({ x: 11.5, y: 11.5 }).clientX - 1280)).toBeLessThan(2);
    expect(Math.abs(onScreen({ x: 11.5, y: 11.5 }).clientY - 720)).toBeLessThan(2);
  });

  it('starts over on the first street of a new company, however far the camera was', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    for (let i = 0; i < 20; i += 1) zoomOut();
    view.focusOn({ x: 2, y: 2 }, WHOLE);
    frames(view, state, 5);
    const next = makeState(1234);
    // Far enough from the edge of the town to be shown in the very middle.
    const away = ({ access }: { access: { x: number; y: number } }): number => Math.hypot(access.x - 12, access.y - 12);
    const [central] = next.town.districts[0]!.lots.filter(({ kind }) => kind === 'building').sort((a, b) => away(a) - away(b));
    next.buildings[0]!.lotId = central!.id;
    // The engine fills the same object with the new company.
    Object.assign(state, next);
    frames(view, state);
    for (let i = 0; i < 2; i += 1) {
      expect(last().world!.scale.x).toBe(0.45);
      expect(Math.abs(onScreen(central!.access).clientX - 640)).toBeLessThan(2);
      expect(Math.abs(onScreen(central!.access).clientY - 360)).toBeLessThan(2);
      // And there it stays: the way to the old place is forgotten.
      frames(view, state, 60);
    }
  });

  it('forgets the way to a place in the old town, but not one asked for in the new', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    view.focusOn({ x: 2, y: 2 }, WHOLE);
    frames(view, state, 3);
    Object.assign(state, makeState(1234));
    view.focusOn({ x: 12, y: 12 }, WHOLE);
    frames(view, state);
    for (let i = 0; i < 2; i += 1) {
      expect(Math.abs(onScreen({ x: 12, y: 12 }).clientX - 640)).toBeLessThan(2);
      expect(Math.abs(onScreen({ x: 12, y: 12 }).clientY - 360)).toBeLessThan(2);
      frames(view, state, 60);
    }
  });

  it('brightens only the building under the pointer', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    const [home, other] = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'building');
    state.buildings.push({ ...state.buildings[0]!, id: 'second', lotId: other!.id });
    frames(view, state);
    expect(glowing()).toEqual([]);
    const at = (tile: { x: number; y: number }): void => {
      send('pointermove', onScreen(tile, 0.5));
      frames(view, state);
    };
    const places = () => new Set(glowing().map((image) => image.parent!.parent!));
    at(home!.tile);
    const first = places();
    expect(first.size).toBe(1);
    const { x, y } = [...first][0]!;
    expect({ x, y }).toEqual(project(home!.tile.x + 0.5, home!.tile.y + 0.5));
    // The whole building: as many bright copies as it has images.
    const count = glowing().length;
    expect([...first][0]!.children.length - 1).toBe(count);
    at(home!.tile);
    expect(glowing()).toHaveLength(count);
    at(other!.tile);
    expect(places().size).toBe(1);
    expect(places()).not.toEqual(first);
    expect([...first][0]!.children).toHaveLength(count);
    send('pointerleave', {});
    frames(view, state);
    expect(glowing()).toEqual([]);
    // A lost building takes its glow along.
    at(other!.tile);
    state.buildings.pop();
    frames(view, state);
    expect(glowing()).toEqual([]);
  });

  it('marks other lots when they are as many as before', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    const [one, two] = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'shop');
    reduced = true;
    view.highlightLots([one!.id]);
    frames(view, state);
    view.highlightLots([two!.id]);
    frames(view, state);
    expect(last().draws).toBe(2);
    for (const lot of [one!, two!]) {
      view.focusOn(lot.tile, WHOLE);
      frames(view, state);
      click(onScreen(lot.tile));
    }
    expect(picked).toEqual([`lot ${two!.id}`]);
  });

  it('goes where it was told before the first frame', async () => {
    const view = await createTownView(host, options);
    view.focusOn({ x: 12, y: 12 }, WHOLE);
    frames(view, makeState());
    expect(Math.abs(onScreen({ x: 12, y: 12 }).clientX - 640)).toBeLessThan(2);
    expect(Math.abs(onScreen({ x: 12, y: 12 }).clientY - 360)).toBeLessThan(2);
  });

  it('follows the size of its host, and waits while that is nothing', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    setSize(1600, 900);
    observers[0]!.report();
    frames(view, state, 2);
    expect(last().sizes).toEqual([[1280, 720, 1], [1600, 900, 1]]);
    expect(last().draws).toBe(2);
    vi.stubGlobal('devicePixelRatio', 2);
    frames(view, state);
    expect(last().sizes.at(-1)).toEqual([1600, 900, 2]);
    expect(last().draws).toBe(3);
    setSize(0, 0);
    observers[0]!.report();
    frames(view, state, 2);
    expect(last().draws).toBe(3);
  });

  it('gives everything back on destroy, once, and is silent afterwards', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    view.highlightLots([state.town.districts[0]!.lots[0]!.id]);
    frames(view, state);
    const { world, canvas } = last();
    const textures = new Set(images().map(({ texture }) => texture));
    const home = state.town.districts[0]!.lots.find(({ id }) => id === state.buildings[0]!.lotId)!;
    const at = onScreen(home.tile, 0.5);
    expect(observers[0]!.host).toBe(host);
    view.destroy();
    view.destroy();
    expect(host.children).toHaveLength(0);
    expect(world!.destroyed).toBe(true);
    expect(last().destroyed).toBe(1);
    expect(fake.released).toBe(1);
    // The ring, the number and the house of the markers are the map's own; the art goes back in one piece.
    expect([...textures].filter(({ destroyed }) => destroyed)).toHaveLength(3);
    expect(observers[0]!.host).toBeNull();
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, button: 0, ...at }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, button: 0, ...at }));
    expect(picked).toEqual([]);
    frames(view, state);
    view.highlightLots([]);
    view.focusOn({ x: 1, y: 1 }, WHOLE);
    expect(last().draws).toBe(1);
  });

  it('can close while another map is still loading', async () => {
    const first = await createTownView(host, options);
    const loading = createTownView(host, options);
    first.destroy();
    const second = await loading;
    frames(second, makeState());
    expect(host.children).toHaveLength(1);
    expect(fake.renderers.map(({ destroyed }) => destroyed)).toEqual([1, 0]);
    expect(last().draws).toBe(1);
  });

  it('says clearly what failed, and leaves nothing behind', async () => {
    fake.failGl = true;
    await expect(createTownView(host, options)).rejects.toThrow('WebGL');
    expect(fake.released).toBe(1);
    Object.assign(fake, { failGl: false, failArt: true });
    await expect(createTownView(host, options)).rejects.toThrow('images');
    expect(last().destroyed).toBe(1);
    expect(host.children).toHaveLength(0);
  });
});
