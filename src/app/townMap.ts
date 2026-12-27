/**
 * The town view, which takes a while to load and may fail. Everything here can be called at any time:
 * what the view missed while it was away is told to it when it comes. The functions never change.
 */
import type { GameState, Id, Tile } from '../contracts/types.ts';
import type { Box, CreateTownView, TownView, TownViewOptions } from '../contracts/view.ts';

/** `lost` is a map that was there and broke. Ready once the first frame is on the screen: drawing it can take longer than all the others together. */
export type MapStatus = 'loading' | 'ready' | 'failed' | 'lost';

export interface TownMapHolder {
  /** Loads the view into `host`, in the place of any other. */
  open(host: HTMLElement): void;
  close(): void;
  render(state: GameState): void;
  highlightLots(ids: Id[]): void;
  focusOn(tile: Tile, free: Box): void;
  select(buildingId: Id | null): void;
  /** Only on a map that is there: later the moment has passed. */
  point(tile: Tile): void;
  frame(tiles: readonly Tile[], free: Box): void;
  /** Null as well while there is no map. */
  boxOf(buildingId: Id): Box | null;
}

export function holdTownMap(
  create: CreateTownView, options: TownViewOptions, onStatus: (status: MapStatus) => void,
): TownMapHolder {
  let view: TownView | null = null;
  let highlighted: Id[] = [];
  let selected: Id | null = null;
  /** Where the camera was last asked to go. */
  let aim: ((to: TownView) => void) | null = null;
  /** Goes up whenever a view that is still loading is no longer wanted. */
  let attempt = 0;
  let framesDrawn = 0;

  function close(): void {
    attempt += 1;
    const old = view;
    view = null;
    old?.destroy();
  }

  function fail(error: unknown, status: 'failed' | 'lost'): void {
    console.error(error);
    onStatus(status);
  }

  async function load(host: HTMLElement, mine: number): Promise<void> {
    try {
      const made = await create(host, options);
      if (mine !== attempt) return made.destroy();
      view = made;
      made.highlightLots(highlighted);
      made.select(selected);
      aim?.(made);
      aim = null;
      framesDrawn = 0;
    } catch (error) {
      if (mine === attempt) fail(error, 'failed');
    }
  }

  function go(where: (to: TownView) => void): void {
    if (view) where(view);
    else aim = where;
  }

  return {
    open(host) {
      close();
      onStatus('loading');
      void load(host, attempt);
    },
    close,
    render(state) {
      if (!view) return;
      try {
        view.render(state);
      } catch (error) {
        // It would fail again on the next frame, and the game can do without it.
        fail(error, framesDrawn < 2 ? 'failed' : 'lost');
        return close();
      }
      framesDrawn += 1;
      // The browser asks for a second frame when it is done with the first.
      if (framesDrawn === 2) onStatus('ready');
    },
    highlightLots(ids) {
      highlighted = ids;
      view?.highlightLots(ids);
    },
    focusOn: (tile, free) => go((to) => to.focusOn(tile, free)),
    select(buildingId) {
      selected = buildingId;
      view?.select(buildingId);
    },
    point: (tile) => view?.point(tile),
    frame: (tiles, free) => go((to) => to.frame(tiles, free)),
    boxOf: (buildingId) => view?.boxOf(buildingId) ?? null,
  };
}
