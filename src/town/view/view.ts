// The town map the game shows: the clay scene, a camera, picking and lot markers.
//
// Order of a frame: size, town, camera, trouble, hover, markers, people, drawing. Nothing is drawn when nothing changed,
// so whatever adds movement to the map must say so by setting `stale`. See layers.ts for things that move.
import { Container, WebGLRenderer, type Sprite } from 'pixi.js';
import type { GameState, Id, Lot, Tile } from '../../contracts/types.ts';
import type { Box, CreateTownView, TownView, TownViewOptions } from '../../contracts/view.ts';
import { t } from '../../copy/index.ts';
import { cameraLimits, cameraShowing, roomIn, STREET_ZOOM, toView, toWorld, visibleBox, type Camera } from './camera.ts';
import { createConstruction } from './construction.ts';
import { listenToMap } from './input.ts';
import { project, type Point } from './iso.ts';
import { createLayers, type Placed } from './layers.ts';
import { createMarkers } from './markers.ts';
import { createMotion, type Motion } from './motion.ts';
import { createPeople } from './people/people.ts';
import { buildingTarget, frontFirst, lotTarget, pickAt, type Target } from './picking.ts';
import { comparePlans, frontOf, landParts, lotParts, type SceneParts } from './scene.ts';
import { createSelection, PIN_ROOM } from './selection.ts';
import { glowOf, loadArt, type Art } from './sprites.ts';
import { createTrouble } from './trouble/trouble.ts';
import { watchTown } from './watch.ts';

/**
 * From this far, people and cars are a few pixels large and the whole town has to be drawn for them, so
 * their steps are drawn only this often a second.
 */
const FAR = { zoom: 0.13, redraws: 20 };
/** The colour of the lawn, for the country beyond the meadow. */
const BACKGROUND = '#b9c570';
/** Seconds without the graphics card after which the map gives up. Browsers bring it back in less, when they do. */
const LONGEST_LOSS = 5;
/** Longest step in seconds, so nothing leaps after the tab was hidden. */
const LONGEST_STEP = 0.05;

const middleOf = ({ x, y }: Tile): Point => project(x + 0.5, y + 0.5);

/** Two maps can live side by side, so a page that closes one while the next still loads may simply do so. */
export const createTownView: CreateTownView = async (host, options) => {
  const renderer = new WebGLRenderer<HTMLCanvasElement>();
  const [art, started] = await Promise.allSettled([loadArt(), renderer.init({
    autoDensity: true,
    background: BACKGROUND,
    // The art has soft edges of its own. Smoothing them again looks the same and takes three times as long.
    antialias: false,
    // PixiJS would add mouse and screen reader handling that competes with ours.
    skipExtensionImports: true,
  })]);
  if (art.status === 'rejected' || started.status === 'rejected') {
    if (art.status === 'fulfilled') art.value.release();
    if (started.status === 'fulfilled') renderer.destroy();
    if (started.status === 'rejected') throw new Error('The town map could not start WebGL', { cause: started.reason });
    throw new Error('The town map could not load its images', { cause: (art as PromiseRejectedResult).reason });
  }
  try {
    return showTown(host, options, renderer, art.value);
  } catch (cause) {
    renderer.destroy({ removeView: true });
    art.value.release();
    throw new Error('The town map could not start', { cause });
  }
};

function showTown(host: HTMLElement, options: TownViewOptions, renderer: WebGLRenderer<HTMLCanvasElement>, art: Art): TownView {
  const { canvas } = renderer;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', t('town.map'));
  // The outline of keyboard focus goes inside, where the host cannot cut it off.
  Object.assign(canvas.style, { display: 'block', touchAction: 'none', outlineOffset: '-4px', cursor: 'grab' });

  const layers = createLayers(art);
  const markers = createMarkers(layers);
  const trouble = createTrouble(layers, art);
  const people = createPeople(art, layers);
  const selection = createSelection(layers.over, layers.signs);
  const stage = new Container({ children: [layers.world] });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const townChange = watchTown();

  /** Something changed since the last drawing. */
  let stale = true;
  let destroyed = false;
  let lastTime: number | null = null;
  let size = { width: host.clientWidth, height: host.clientHeight };
  let resized = true;
  let pixelRatio = 0;

  const land = createConstruction(layers);
  const onLots = new Map<string, { signature: string; placed: Placed }>();
  let lots = new Map<Id, Lot>();
  let buildingTargets: Target[] = [];
  let targets: Target[] = [];
  let highlighted: Id[] = [];
  let selected: Id | null = null;
  /** Pointed at since the last frame. */
  let pointed: Tile | null = null;
  /** Over the roof of the first building, while the shop for it is chosen. */
  let home: Point | null = null;

  let motion: Motion | null = null;
  let stopListening = (): void => {};
  /**
   * Asked for since the last frame. It waits for the next one, which may bring the town it is in. With `framing`,
   * all of the places show at once; otherwise the camera goes to the one place, into the middle of `room`.
   */
  let asked: { tiles: readonly Tile[]; room: Box | null; framing: boolean } | null = null;
  /** Where places were framed. Until the player moves on, only this part has to stay within the town. */
  let room: Box | null = null;

  /** Somebody walked or drove, or a pin moved, since the last picture, and when that may be drawn from far away, in seconds. */
  let crowdMoved = false;
  let crowdDue = 0;

  let pointer: Point | null = null;
  let hovered: Target | null = null;
  let glow: { over: Container; copies: Container } | null = null;

  const measure = (): void => {
    const { clientWidth: width, clientHeight: height } = host;
    if (width === size.width && height === size.height) return;
    size = { width, height };
    resized = true;
  };
  const resizes = new ResizeObserver(measure);

  /** Since when the graphics card is gone, as seen by the player: from the first frame without it. */
  let lost: { since: number | null } | null = null;
  const onLost = (): void => { lost = { since: null }; };
  const onRestored = (): void => {
    lost = null;
    stale = true;
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const update = (drawn: typeof onLots, wanted: SceneParts): void => {
    const { remove, build } = comparePlans(new Map([...drawn].map(([key, { signature }]) => [key, signature])), wanted);
    for (const key of remove) {
      layers.remove(drawn.get(key)!.placed);
      drawn.delete(key);
    }
    for (const key of build) {
      const part = wanted.get(key)!;
      drawn.set(key, { signature: part.signature, placed: layers.add(part.build()) });
    }
  };

  const retarget = (): void => {
    const open = highlighted.flatMap((id) => lots.get(id) ?? []);
    markers.mark(open);
    const all = frontFirst([...buildingTargets, ...open.map(lotTarget)]);
    // The selected building shows through whatever stands in front, so it is also what a click there picks.
    targets = [...all.filter(({ id }) => id === selected), ...all.filter(({ id }) => id !== selected)];
    stale = true;
  };

  const pick = (point: Point): Target | null => {
    if (!motion) return null;
    const { zoom } = motion.camera;
    const at = toWorld(motion.camera, size, point);
    return pickAt(at, zoom, targets, trouble.signAt(at, zoom));
  };

  const buildingAt = ({ x, y }: Tile): Target | undefined => buildingTargets.find(({ lotId }) => {
    const { tile } = lots.get(lotId)!;
    return tile.x === x && tile.y === y;
  });

  const brighten = (target: Target | null): void => {
    // The selected building is seen as its copy.
    const copy = target?.id === selected ? selection.body : null;
    const over = copy ?? (target && onLots.get(target.lotId)?.placed.thing) ?? null;
    if (over === (glow?.over ?? null)) return;
    if (glow && !glow.copies.destroyed) glow.copies.destroy({ children: true });
    glow = null;
    stale = true;
    if (!over) return;
    const copies = new Container({ children: (over.children as Sprite[]).map(glowOf) });
    over.addChild(copies);
    glow = { over, copies };
  };

  const watchPointer = (): void => {
    const under = pointer && pick(pointer);
    if (under?.id !== hovered?.id || under?.kind !== hovered?.kind) stale = true;
    hovered = under;
    brighten(under);
    canvas.style.cursor = under ? 'pointer' : 'grab';
  };

  /** Back to the usual limits as soon as that moves nothing. */
  const forgetRoom = (state: GameState, { camera }: Motion): void => {
    const usual = cameraLimits(size, pixelRatio, state.town.districts);
    const { x, y, zoom } = usual.settle(camera);
    if (Math.abs(x - camera.x) + Math.abs(y - camera.y) > 1e-6 || zoom !== camera.zoom) return;
    room = null;
    motion!.setLimits(usual);
  };

  /** Close on the street of the first building. */
  const firstCamera = (state: GameState): Camera => {
    const home = lots.get(state.buildings[0]?.lotId ?? '') ?? [...lots.values()][0];
    return { ...middleOf(home?.access ?? { x: 0, y: 0 }), zoom: STREET_ZOOM };
  };

  const start = (state: GameState): Motion => {
    const made = createMotion(firstCamera(state), cameraLimits(size, pixelRatio, state.town.districts, room ?? undefined));
    stopListening = listenToMap(canvas, made, {
      click(point) {
        const target = pick(point);
        if (target?.kind === 'building') options.onSelectBuilding(target.id);
        if (target?.kind === 'lot') options.onSelectLot(target.id);
      },
      hover(point) { pointer = point; },
      dragging(active) { canvas.style.cursor = active ? 'grabbing' : 'grab'; },
    });
    return made;
  };

  host.append(canvas);
  resizes.observe(host);

  return {
    render(state) {
      if (destroyed || size.width === 0 || size.height === 0) return;
      const now = performance.now() / 1000;
      const passed = Math.min(now - (lastTime ?? now), LONGEST_STEP);
      lastTime = now;
      if (lost && now - (lost.since ??= now) > LONGEST_LOSS) throw new Error('The town map lost WebGL for good');

      const newSize = resized || pixelRatio !== window.devicePixelRatio;
      if (newSize) {
        resized = false;
        pixelRatio = window.devicePixelRatio;
        renderer.resize(size.width, size.height, pixelRatio);
        stale = true;
      }

      const change = townChange(state);
      if (change.land) {
        land.plan(landParts({ seed: state.town.seed, districts: state.town.districts }));
        lots = new Map(state.town.districts.flatMap((district) => district.lots.map((lot) => [lot.id, lot])));
      }
      if (change.lots) {
        update(onLots, lotParts({ districts: state.town.districts, buildings: state.buildings, shops: state.shops }));
        buildingTargets = state.buildings.flatMap((building) => {
          const lot = lots.get(building.lotId);
          return lot ? [buildingTarget(building, lot)] : [];
        });
        home = (state.phase === 'choosingShop' && buildingTargets[0]?.outline[0]) || null;
        markers.showHome(home);
        people.settle(state, lots);
        retarget();
      }

      if (asked?.framing) room = asked.room;
      if (motion && (newSize || change.land || asked?.framing)) {
        motion.setLimits(cameraLimits(size, pixelRatio, state.town.districts, room ?? undefined));
      }
      motion ??= start(state);
      motion.setStill(reducedMotion.matches);
      // Going to a place beside a window bends the limits until the player moves on.
      if (asked && !asked.framing && asked.room) {
        room = null;
        motion.borrow(
          cameraLimits(size, pixelRatio, state.town.districts, asked.room), cameraLimits(size, pixelRatio, state.town.districts),
        );
      }
      const places = asked?.tiles.map(middleOf) ?? [];
      const framed = asked?.framing ? cameraShowing(home ? [...places, home] : places, size, asked.room!) : null;
      /** From the middle of the view to the middle of the part asked for, in view pixels. */
      const off = asked?.room
        ? { x: (asked.room.left + asked.room.right - size.width) / 2, y: (asked.room.top + asked.room.bottom - size.height) / 2 }
        : { x: 0, y: 0 };
      // The selected building is what has to show, from the tip of its pin down, not the ground it stands on.
      const own = asked && !asked.framing ? buildingAt(asked.tiles[0]!) : undefined;
      if (own && own.id === selected) {
        places[0] = { x: places[0]!.x, y: (own.outline[0]!.y + own.outline[3]!.y) / 2 };
        off.y += PIN_ROOM / 2;
      }
      // A new town, also that of a new company, is shown at once: there is nothing to glide over.
      if (change.town) {
        const near = places[0] && { x: places[0].x - off.x / STREET_ZOOM, y: places[0].y - off.y / STREET_ZOOM, zoom: STREET_ZOOM };
        motion.jump(framed ?? near ?? firstCamera(state));
      } else if (framed) motion.show(framed);
      else if (places[0]) motion.focus(places[0], off);
      asked = null;
      const moved = motion.step(passed);
      if (room && !moved) forgetRoom(state, motion);
      const { camera } = motion;
      const view = visibleBox(camera, size);
      const grew = land.work(view);
      if (moved || newSize || change.lots || grew) {
        const { world } = layers;
        world.scale.set(camera.zoom);
        // Whole screen pixels keep the art sharp.
        const snap = (value: number): number => Math.round(value * pixelRatio) / pixelRatio;
        world.position.set(snap(size.width / 2 - camera.x * camera.zoom), snap(size.height / 2 - camera.y * camera.zoom));
        layers.show(view);
        stale = true;
      }

      trouble.read(state, now, change.lots, ({ lotId }) => {
        const lot = lots.get(lotId);
        const thing = onLots.get(lotId)?.placed.thing;
        return lot && thing ? { thing, front: frontOf(lot) } : null;
      });
      const acted = trouble.update(now, camera.zoom, view, reducedMotion.matches);
      if (acted) stale = true;

      const chosen = buildingTargets.find(({ id }) => id === selected);
      selection.show((chosen && onLots.get(chosen.lotId)?.placed.thing) ?? null, chosen?.outline[0]!.y ?? 0);
      if (pointed) {
        const at = middleOf(pointed);
        selection.point(at, buildingAt(pointed)?.outline[0]!.y ?? at.y);
        pointed = null;
      }
      const marks = selection.update({
        now, zoom: camera.zoom, view, still: reducedMotion.matches, acted,
        effects: chosen ? trouble.effectsOf(chosen.id) : null, signTop: chosen ? trouble.signTop(chosen.id, camera.zoom) : null,
      });
      if (marks.changed) stale = true;
      if (marks.moving) crowdMoved = true;

      if (canvas.style.cursor !== 'grabbing') watchPointer();
      markers.update(now, camera.zoom, reducedMotion.matches, hovered?.kind === 'lot' ? hovered.id : null);
      if (markers.any && !reducedMotion.matches) stale = true;
      if (people.update(state, now, camera, size, reducedMotion.matches)) crowdMoved = true;
      if (!stale && !(crowdMoved && (camera.zoom >= FAR.zoom || now >= crowdDue))) return;
      stale = false;
      crowdMoved = false;
      crowdDue = now + 1 / FAR.redraws;
      renderer.render(stage);
    },
    highlightLots(ids) {
      if (destroyed) return;
      const wanted = [...new Set(ids)];
      if (wanted.length === highlighted.length && wanted.every((id, i) => highlighted[i] === id)) return;
      highlighted = wanted;
      retarget();
    },
    select(buildingId) {
      if (destroyed || buildingId === selected) return;
      selected = buildingId;
      retarget();
    },
    point(tile) {
      if (!destroyed) pointed = tile;
    },
    focusOn(tile, free) {
      // `free` is about the window as it is now, and the observer reports a new size only after the next frame.
      measure();
      const some = free.right > free.left && free.bottom > free.top;
      asked = { tiles: [tile], room: some ? free : null, framing: false };
    },
    frame(tiles, free) {
      if (tiles.length === 0) return;
      measure();
      asked = { tiles, room: roomIn(free), framing: true };
    },
    boxOf(buildingId) {
      const outline = motion && buildingTargets.find(({ id }) => id === buildingId)?.outline;
      if (!outline) return null;
      const { camera } = motion!;
      const points = outline.map((point) => toView(camera, size, point));
      const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
      return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      resizes.disconnect();
      stopListening();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      selection.destroy();
      markers.destroy();
      trouble.destroy();
      people.destroy();
      stage.destroy({ children: true });
      renderer.destroy({ removeView: true });
      art.release();
    },
  };
}
