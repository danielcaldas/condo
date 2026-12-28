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

  it('brings a place to the middle of the part that is free, and never zooms out for it', async () => {
    reduced = true;
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    const left = { left: 0, top: 90, right: 700, bottom: 600 };
    const fromMiddle = (tile: { x: number; y: number }): number => {
      const { clientX, clientY } = onScreen(tile);
      return Math.hypot(clientX - 350, clientY - 345);
    };
    view.focusOn({ x: 12, y: 12 }, left);
    frames(view, state);
    expect(fromMiddle({ x: 12, y: 12 })).toBeLessThan(2);
    expect(last().world!.scale.x).toBe(0.45);
    // Closer than the street stays as close.
    last().canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -30, ctrlKey: true, clientX: 640, clientY: 360 }));
    frames(view, state);
    const close = last().world!.scale.x;
    expect(close).toBeGreaterThan(0.5);
    view.focusOn({ x: 10, y: 14 }, left);
    frames(view, state);
    expect(fromMiddle({ x: 10, y: 14 })).toBeLessThan(2);
    expect(last().world!.scale.x).toBe(close);
    // From far away it comes in to the street.
    for (let i = 0; i < 20; i += 1) zoomOut();
    frames(view, state);
    view.focusOn({ x: 12, y: 12 }, left);
    frames(view, state);
    expect(fromMiddle({ x: 12, y: 12 })).toBeLessThan(2);
    expect(last().world!.scale.x).toBe(0.45);
  });

  it('brings a place in a new town into the free part at once, and stays put when nothing is free', async () => {
    const view = await createTownView(host, options);
    view.focusOn({ x: 12, y: 12 }, { left: 0, top: 90, right: 700, bottom: 600 });
    const state = makeState();
    frames(view, state);
    expect(onScreen({ x: 12, y: 12 }).clientX).toBeCloseTo(350, 0);
    expect(onScreen({ x: 12, y: 12 }).clientY).toBeCloseTo(345, 0);
    reduced = true;
    view.focusOn({ x: 12, y: 12 }, { left: 0, top: 0, right: 0, bottom: 0 });
    frames(view, state);
    expect(onScreen({ x: 12, y: 12 }).clientX).toBeCloseTo(640, 0);
    expect(onScreen({ x: 12, y: 12 }).clientY).toBeCloseTo(360, 0);
  });

  it('brings a place into the free part of a window just resized, before the browser reports it', async () => {
    reduced = true;
    setSize(1920, 1080);
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    setSize(1280, 720);
    view.focusOn({ x: 12, y: 12 }, { left: 0, top: 90, right: 700, bottom: 600 });
    frames(view, state);
    expect(last().sizes.at(-1)).toEqual([1280, 720, 1]);
    expect(onScreen({ x: 12, y: 12 }).clientX).toBeCloseTo(350, 0);
    expect(onScreen({ x: 12, y: 12 }).clientY).toBeCloseTo(345, 0);
  });

  /** What a window on the right leaves of the map. */
  const BESIDE = { left: 0, top: 88, right: 600, bottom: 600 };
  const apart = (a: { clientX: number; clientY: number }, b: { clientX: number; clientY: number }): number =>
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const middleOfTown = () => onScreen({ x: 11.5, y: 11.5 });

  it('glides from where it is to a place beside a window, also at the edge of the town', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    for (const { tile } of state.town.districts[0]!.lots) {
      reduced = true;
      view.focusOn(tile, WHOLE);
      frames(view, state);
      reduced = false;
      let before = middleOfTown();
      view.focusOn(tile, BESIDE);
      frames(view, state);
      expect(apart(middleOfTown(), before), `first picture, ${tile.x},${tile.y}`).toBeLessThan(5);
      for (let i = 0; i < 60; i += 1) {
        before = middleOfTown();
        frames(view, state);
        expect(apart(middleOfTown(), before), `on the way, ${tile.x},${tile.y}`).toBeLessThan(40);
      }
      expect(apart(onScreen(tile), { clientX: 300, clientY: 344 })).toBeLessThan(2);
    }
  });

  it('keeps to the usual limits again when the player zooms out, wherever a window had taken the map', async () => {
    reduced = true;
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    for (const { tile } of state.town.districts[0]!.lots) {
      view.focusOn(tile, BESIDE);
      frames(view, state);
      for (let i = 0; i < 20; i += 1) zoomOut();
      frames(view, state);
      // The whole town, 6656 wide with what is around it, in the middle.
      expect(last().world!.scale.x, `${tile.x},${tile.y}`).toBeCloseTo(1280 / 6656, 9);
      expect(apart(middleOfTown(), { clientX: 640, clientY: 360 }), `${tile.x},${tile.y}`).toBeLessThan(2);
    }
  });

  it('glides back within the usual limits when the player drags, and not at a click', async () => {
    const view = await createTownView(host, options);
    const state = makeState();
    frames(view, state);
    let glided = 0;
    for (const { tile } of state.town.districts[0]!.lots) {
      reduced = true;
      view.focusOn(tile, BESIDE);
      frames(view, state);
      reduced = false;
      const shown = middleOfTown();
      click({ clientX: 100, clientY: 700 });
      frames(view, state, 60);
      expect(apart(middleOfTown(), shown)).toBe(0);
      send('pointerdown', { clientX: 600, clientY: 400 });
      send('pointermove', { clientX: 590, clientY: 400 });
      send('pointerup', { clientX: 590, clientY: 400 });
      let before = shown;
      for (let i = 0; i < 80; i += 1) {
        frames(view, state);
        expect(apart(middleOfTown(), before), `${tile.x},${tile.y}`).toBeLessThan(i ? 30 : 15);
        before = middleOfTown();
      }
      // Further than the drag alone.
      if (apart(before, shown) > 30) glided += 1;
      // Already within the usual limits: a change of size, which applies them at once, moves next to nothing.
      setSize(1280, 721);
      observers[0]!.report();
      frames(view, state);
      expect(apart(middleOfTown(), before), `${tile.x},${tile.y}`).toBeLessThan(2);
      setSize(1280, 720);
      observers[0]!.report();
      frames(view, state);
    }
    expect(glided).toBeGreaterThan(0);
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

/** The containers of one of the marks, wherever they are in the world. */
const marks = (label: string, from: Container = last().world!): Container[] =>
  [...(from.label === label ? [from] : []), ...from.children.flatMap((child) => marks(label, child))];
const mark = (label: string): Container => {
  const found = marks(label);
  expect(found, label).toHaveLength(1);
  return found[0]!;
};
const absent = (): number[] => ['dim', 'lifted', 'outline', 'effects', 'pin'].map((label) => marks(label).length);
const zoom = (): number => last().world!.scale.x;
/** A town with the usual building and a second one of another size. */
const twoBuildings = (): GameState => {
  const state = makeState();
  const lots = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'building');
  state.buildings.push({ ...state.buildings[0]!, id: 'second', size: 'L', lotId: lots[1]!.id });
  return state;
};
const lotOf = (state: GameState, id: string) =>
  state.town.districts[0]!.lots.find((lot) => lot.id === state.buildings.find((building) => building.id === id)!.lotId)!;
/** The images of the building itself, without what brightens it under the pointer. */
const imagesOn = (state: GameState, id: string): Sprite[] => {
  const at = project(lotOf(state, id).tile.x + 0.5, lotOf(state, id).tile.y + 0.5);
  const things = (from: Container): Container[] => [from, ...from.children.flatMap(things)];
  // Only the town itself, below the layer of the marks.
  const town = last().world!.children.slice(0, 4).flatMap(things);
  const thing = town.find((one) => one.x === at.x && one.y === at.y && one.children.length > 3 && one.label !== 'lifted')!;
  return thing.children.filter((child): child is Sprite => child instanceof Sprite);
};
const drawnAs = (sprites: readonly Sprite[]) => sprites.map(({ texture, x, y, tint }) => ({ texture, x, y, tint }));
/** How far the outline reaches from the building, in view pixels, by colour. */
const outlineReach = (): Map<number, number> => {
  const reach = new Map<number, number>();
  const body = mark('lifted');
  for (const copy of mark('outline').children as Container[]) {
    const tint = (copy.children[0] as Sprite).tint;
    reach.set(tint, Math.max(reach.get(tint) ?? 0, Math.hypot(copy.x - body.x, copy.y - body.y) * zoom()));
  }
  return reach;
};

describe('the selected building', () => {
  const opened = async (state = twoBuildings()) => {
    const view = await createTownView(host, options);
    frames(view, state, 3);
    return { view, state };
  };

  it('has one mark at a time, which goes when nothing is selected', async () => {
    const { view, state } = await opened();
    expect(absent()).toEqual([0, 0, 0, 0, 0]);
    for (const id of ['home', 'second', 'second']) {
      view.select(id);
      frames(view, state);
      const at = project(lotOf(state, id).tile.x + 0.5, lotOf(state, id).tile.y + 0.5);
      expect({ x: mark('lifted').x, y: mark('lifted').y }).toEqual(at);
      expect(drawnAs(mark('lifted').children as Sprite[])).toEqual(drawnAs(imagesOn(state, id)));
      expect(absent()).toEqual([1, 1, 1, 1, 1]);
    }
    view.select(null);
    const before = last().draws;
    frames(view, state);
    expect(absent()).toEqual([0, 0, 0, 0, 0]);
    expect(last().draws).toBe(before + 1);
  });

  it('is marked also when selected before the first picture', async () => {
    const view = await createTownView(host, options);
    view.select('home');
    frames(view, twoBuildings());
    expect(absent()).toEqual([1, 1, 1, 1, 1]);
  });

  it('dims the whole view by about 30 %, under the trouble signs', async () => {
    const { view, state } = await opened();
    state.tasks.push(makeIssue({ id: 'light', issue: 'deadLight', buildingId: 'second', dueTick: state.tick + 100 }));
    view.select('home');
    frames(view, state);
    const dim = mark('dim') as Sprite;
    expect(dim.alpha).toBeCloseTo(0.3, 1);
    const covers = () => {
      const { position } = last().world!;
      return [dim.x * zoom() + position.x, dim.y * zoom() + position.y, dim.width * zoom(), dim.height * zoom()];
    };
    for (const step of [0, 1, 2]) {
      if (step === 1) zoomOut();
      // Then dragged, at the same zoom.
      if (step === 2) {
        send('pointerdown', { clientX: 900, clientY: 500 });
        send('pointermove', { clientX: 500, clientY: 250 });
        send('pointerup', { clientX: 500, clientY: 250 });
      }
      frames(view, state, 30);
      const [left, top, width, height] = covers();
      expect(left).toBeLessThanOrEqual(0.5);
      expect(top).toBeLessThanOrEqual(0.5);
      expect(left! + width!).toBeGreaterThanOrEqual(1279.5);
      expect(top! + height!).toBeGreaterThanOrEqual(719.5);
    }
    // Signs are the last layer of the world, over the marks.
    const signs = last().world!.children.at(-1)!;
    const layer = (child: Container): number => last().world!.children.indexOf(child.parent!);
    expect(layer(dim)).toBeGreaterThan(0);
    expect(layer(dim)).toBeLessThan(last().world!.children.indexOf(signs));
  });

  it('has an outline in cream and terracotta, about 4 screen pixels wide at any zoom', async () => {
    const { view, state } = await opened();
    view.select('home');
    const widths: number[] = [];
    for (const step of [0, 1]) {
      if (step) for (let i = 0; i < 3; i += 1) zoomOut();
      frames(view, state, 60);
      widths.push(zoom());
      const reach = outlineReach();
      expect([...reach.keys()]).toEqual([0xc4492f, 0xfff6e3]);
      expect(reach.get(0xc4492f)).toBeCloseTo(4, 5);
      expect(reach.get(0xfff6e3)).toBeCloseTo(2, 5);
    }
    expect(widths[1]).toBeLessThan(widths[0]! / 1.5);
    // Every copy is a whole building.
    for (const copy of mark('outline').children) expect(copy.children).toHaveLength(mark('lifted').children.length);
  });

  it('has a pin over its roof that keeps its size at any zoom, and rises and sinks', async () => {
    const { view, state } = await opened();
    view.select('home');
    const sizes: number[] = [];
    for (const step of [0, 1]) {
      if (step) for (let i = 0; i < 3; i += 1) zoomOut();
      frames(view, state, 60);
      sizes.push(mark('pin').scale.x * zoom());
      const box = view.boxOf('home')!;
      const { position } = last().world!;
      expect(mark('pin').x * zoom() + position.x).toBeCloseTo((box.left + box.right) / 2, 0);
      expect(mark('pin').y * zoom() + position.y).toBeCloseTo(box.top, 0);
    }
    expect(sizes[0]).toBeCloseTo(sizes[1]!, 9);
    const head = mark('pin').children[0]!;
    const heights = new Set<number>();
    const before = last().draws;
    for (let i = 0; i < 20; i += 1) {
      frames(view, state, 5);
      heights.add(Math.round(head.y));
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThanOrEqual(6);
    expect(last().draws).toBeGreaterThan(before + 20);
  });

  it('keeps still with reduced motion, and then a paused town rests', async () => {
    reduced = true;
    const { view, state } = await opened();
    view.select('home');
    frames(view, state, 2);
    const head = mark('pin').children[0]!;
    const [y, draws] = [head.y, last().draws];
    for (let i = 0; i < 20; i += 1) {
      frames(view, state, 5);
      expect(head.y).toBe(y);
    }
    expect(last().draws).toBe(draws);
  });

  it('puts its pin above the sign of trouble, not on it', async () => {
    const { view, state } = await opened();
    view.select('home');
    frames(view, state, 2);
    const roof = mark('pin').y;
    state.tasks.push(makeIssue({ id: 'light', issue: 'deadLight', buildingId: 'home', dueTick: state.tick + 100 }));
    frames(view, state, 10);
    // All the trouble signs share one container, below the pins of lots.
    const sign = (last().world!.children.at(-1) as Container).children.find(({ zIndex }) => zIndex === -2e8)!.children[0]!;
    // The sign is at least 50 pixels high.
    expect(mark('pin').y * zoom()).toBeLessThanOrEqual((sign.y * zoom()) - 50);
    expect(mark('pin').y).toBeLessThan(roof);
    state.tasks.length = 0;
    frames(view, state, 10);
    expect(mark('pin').y).toBe(roof);
  });

  it('keeps the effects of its trouble in front of the copy, and its darkness', async () => {
    const { view, state } = await opened();
    view.select('home');
    frames(view, state, 2);
    expect(mark('effects').children).toHaveLength(0);
    state.tasks.push(makeIssue({ id: 'fire', issue: 'fire', buildingId: 'home', dueTick: state.tick + 100 }));
    frames(view, state, 10);
    expect(mark('effects').children.length).toBeGreaterThan(0);
    const textures = () => (mark('effects').children as Sprite[]).map(({ y, alpha }) => `${y} ${alpha}`);
    state.paused = false;
    const first = textures();
    frames(view, state, 10);
    expect(textures()).not.toEqual(first);
    state.tasks.length = 0;
    state.tasks.push(makeIssue({ id: 'power', issue: 'powerFailure', buildingId: 'home', dueTick: state.tick + 100 }));
    frames(view, state, 10);
    expect(mark('lifted').tint).toBe(0x5b6082);
    state.tasks.length = 0;
    frames(view, state, 10);
    expect(mark('lifted').tint).toBe(0xffffff);
    expect(mark('effects').children).toHaveLength(0);
    // Copies of effects go with the mark.
    state.tasks.push(makeIssue({ id: 'again', issue: 'fire', buildingId: 'home', dueTick: state.tick + 100 }));
    frames(view, state, 10);
    expect(mark('effects').children.length).toBeGreaterThan(0);
    view.select(null);
    frames(view, state);
    expect(absent()).toEqual([0, 0, 0, 0, 0]);
  });

  it('follows a building that changes its images, and goes with one that is lost', async () => {
    const { view, state } = await opened();
    view.select('home');
    frames(view, state);
    const old = drawnAs(mark('lifted').children as Sprite[]);
    state.buildings[0]!.size = 'L';
    frames(view, state);
    expect(drawnAs(mark('lifted').children as Sprite[])).toEqual(drawnAs(imagesOn(state, 'home')));
    expect(drawnAs(mark('lifted').children as Sprite[])).not.toEqual(old);
    for (const copy of mark('outline').children) expect(copy.children).toHaveLength(mark('lifted').children.length);
    state.buildings.shift();
    frames(view, state);
    expect(absent()).toEqual([0, 0, 0, 0, 0]);
  });

  it('lets clicks, the pointer and the hand through the dimming', async () => {
    reduced = true;
    const { view, state } = await opened();
    view.select('home');
    frames(view, state);
    const other = onScreen(lotOf(state, 'second').tile, 0.5);
    click(other);
    expect(picked).toEqual(['building second']);
    send('pointermove', other);
    frames(view, state);
    expect(last().canvas.style.cursor).toBe('pointer');
    expect(glowing().length).toBeGreaterThan(0);
    const before = last().world!.position.x;
    send('pointerdown', { clientX: 600, clientY: 400 });
    send('pointermove', { clientX: 500, clientY: 400 });
    send('pointerup', { clientX: 500, clientY: 400 });
    frames(view, state);
    expect(last().world!.position.x).not.toBe(before);
  });

  it('glows on its copy under the pointer, where it can be seen', async () => {
    const { view, state } = await opened();
    view.select('home');
    send('pointermove', onScreen(lotOf(state, 'home').tile, 0.5));
    frames(view, state);
    const parents = () => new Set(glowing().map((image) => image.parent!.parent!));
    expect([...parents()]).toEqual([mark('lifted')]);
    expect(glowing()).toHaveLength(mark('lifted').children.length - 1);
    view.select(null);
    frames(view, state);
    expect(glowing().length).toBeGreaterThan(0);
    expect(parents().size).toBe(1);
  });

  it('is what a click picks where it shows through a block in front', async () => {
    const state = makeState();
    const { lots } = state.town.districts[0]!;
    // A low building with a tower on the next tile, nearer the player.
    const [back, front] = lots.flatMap((low) => lots.filter((near) => near.kind === 'building' && low.kind === 'building'
      && near.tile.x - low.tile.x + near.tile.y - low.tile.y === 1 && near.tile.x >= low.tile.x && near.tile.y >= low.tile.y)
      .map((near) => [low, near] as const))[0]!;
    Object.assign(state.buildings[0]!, { lotId: back.id, size: 'S' });
    state.buildings.push({ ...state.buildings[0]!, id: 'tower', size: 'L', lotId: front.id });
    const view = await createTownView(host, options);
    reduced = true;
    view.focusOn(back.tile, WHOLE);
    frames(view, state, 3);
    // Where both are: walls of the low one behind the tower.
    const [low, tower] = [view.boxOf('home')!, view.boxOf('tower')!];
    const at = {
      clientX: (Math.max(low.left, tower.left) + Math.min(low.right, tower.right)) / 2,
      clientY: (Math.max(low.top, tower.top) + Math.min(low.bottom, tower.bottom)) / 2,
    };
    click(at);
    view.select('home');
    frames(view, state);
    click(at);
    expect(picked).toEqual(['building tower', 'building home']);
  });

  it('is brought into the free part whole, with its pin, not just the ground it stands on', async () => {
    reduced = true;
    const { view, state } = await opened();
    // A tall block, and a part of the map that is not much higher than it with its pin.
    const free = { left: 0, top: 90, right: 640, bottom: 450 };
    view.select('second');
    view.focusOn(lotOf(state, 'second').tile, free);
    frames(view, state);
    const box = view.boxOf('second')!;
    // The pin is about 110 pixels high.
    expect(box.top - 110).toBeGreaterThanOrEqual(free.top);
    expect(box.bottom).toBeLessThanOrEqual(free.bottom);
    expect((box.top - 110 + box.bottom) / 2).toBeCloseTo((free.top + free.bottom) / 2, -1);
    expect((box.left + box.right) / 2).toBeCloseTo((free.left + free.right) / 2, 0);
  });

  it('gives back what it made when the view is destroyed', async () => {
    const { view, state } = await opened();
    view.select('home');
    view.point({ x: 3, y: 3 });
    frames(view, state);
    const made = ['outline', 'pin', 'ring', 'pointer'].flatMap((label) => marks(label)).flatMap((one) => images(one).map(({ texture }) => texture));
    expect(made.length).toBeGreaterThan(20);
    view.destroy();
    expect(made.filter((texture) => !texture.destroyed)).toEqual([]);
    expect(Texture.WHITE.destroyed).toBe(false);
    view.select('second');
    view.point({ x: 1, y: 1 });
  });
});

describe('a place pointed at', () => {
  const tile = { x: 12, y: 12 };
  const tipAt = (): { x: number; y: number } => ({ x: mark('pointer').x, y: mark('pointer').y });
  const opened = async () => {
    const view = await createTownView(host, options);
    const state = twoBuildings();
    frames(view, state, 3);
    return { view, state };
  };
  /** Seconds in which the page draws 50 pictures each. */
  const seconds = (view: TownView, state: GameState, count: number): void => frames(view, state, Math.round(count * 50));

  it('has a ring and a pin for 3 seconds, also while paused, and no dimming', async () => {
    const { view, state } = await opened();
    view.point(tile);
    frames(view, state);
    expect(tipAt()).toEqual(project(12.5, 12.5));
    expect({ x: mark('ring').x, y: mark('ring').y }).toEqual(project(12.5, 12.5));
    expect(absent()).toEqual([0, 0, 0, 0, 0]);
    seconds(view, state, 2.9);
    expect(marks('pointer')).toHaveLength(1);
    const draws = last().draws;
    seconds(view, state, 0.2);
    expect([marks('pointer').length, marks('ring').length]).toEqual([0, 0]);
    expect(last().draws).toBeGreaterThan(draws);
  });

  it('counts only while the page draws', async () => {
    const { view, state } = await opened();
    view.point(tile);
    seconds(view, state, 1);
    // The tab was hidden for a minute.
    time += 60_000;
    seconds(view, state, 1);
    expect(marks('pointer')).toHaveLength(1);
  });

  it('moves with a second call, and starts its time again', async () => {
    const { view, state } = await opened();
    view.point(tile);
    seconds(view, state, 2);
    view.point({ x: 3, y: 4 });
    seconds(view, state, 2);
    expect(marks('pointer')).toHaveLength(1);
    expect(tipAt()).toEqual(project(3.5, 4.5));
    seconds(view, state, 1.2);
    expect(marks('pointer')).toHaveLength(0);
  });

  it('has its pin over the roof of a building there, the same size at any zoom', async () => {
    const { view, state } = await opened();
    view.point(lotOf(state, 'home').tile);
    frames(view, state);
    const { position } = last().world!;
    expect(mark('pointer').y * zoom() + position.y).toBeCloseTo(view.boxOf('home')!.top, 0);
    const size = mark('pointer').scale.x * zoom();
    for (let i = 0; i < 3; i += 1) zoomOut();
    seconds(view, state, 1);
    expect(mark('pointer').scale.x * zoom()).toBeCloseTo(size, 9);
  });

  it('has a ring never narrower than 64 view pixels', async () => {
    const { view, state } = await opened();
    view.point(tile);
    frames(view, state);
    // A tile is 256 world pixels wide: 115 view pixels on the street, and 49 from all the way out.
    expect(mark('ring').scale.x).toBe(1);
    for (let i = 0; i < 20; i += 1) zoomOut();
    frames(view, state, 30);
    expect(mark('ring').scale.x * 256 * zoom()).toBeCloseTo(64, 5);
  });

  it('keeps still with reduced motion, and leaves the town at rest', async () => {
    reduced = true;
    const { view, state } = await opened();
    view.point(tile);
    frames(view, state);
    const head = mark('pointer').children[0]!;
    const [y, draws] = [head.y, last().draws];
    seconds(view, state, 2);
    expect(head.y).toBe(y);
    expect(last().draws).toBe(draws);
    seconds(view, state, 1.2);
    expect(marks('pointer')).toHaveLength(0);
    expect(last().draws).toBe(draws + 1);
  });
});
