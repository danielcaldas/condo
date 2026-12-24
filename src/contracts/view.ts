import type { ReactNode } from 'react';
import type { Command, GameEvent } from './api';
import type { GameState, Id, Tile } from './types';

/** The app owns the state. Readers must never change what getState returns. */
export interface GameStore {
  getState(): GameState;
  /** Goes up whenever the state changed; use it with useSyncExternalStore. */
  getVersion(): number;
  subscribe(listener: () => void): () => void;
  onEvents(listener: (events: GameEvent[]) => void): () => void;
  send(command: Command): void;
  /** Whether an idle moment is going by faster. It ends by itself as soon as something needs the player. */
  isFast(): boolean;
  /** Does nothing while something needs the player: see `whyNotFast` in src/engine/forward.ts. */
  setFast(on: boolean): void;
}

/** Part of the map, in CSS pixels from its top left corner. */
export interface Box { left: number; top: number; right: number; bottom: number }

export interface TownViewOptions {
  onSelectBuilding(id: Id): void;
  onSelectLot(id: Id): void;
}
export interface TownView {
  /** Call once per animation frame. */
  render(state: GameState): void;
  /** Lots the player may pick right now, numbered from 1 in this order; empty for none. */
  highlightLots(ids: Id[]): void;
  focusOn(tile: Tile): void;
  /** Shows all these tiles at once inside `free`, the part of the map that nothing covers. */
  frame(tiles: readonly Tile[], free: Box): void;
  /** Where a building is drawn now; null when it is not on the map. */
  boxOf(buildingId: Id): Box | null;
  destroy(): void;
}
export type CreateTownView = (host: HTMLElement, options: TownViewOptions) => Promise<TownView>;

export interface GameUiProps {
  store: GameStore;
  focusOn(tile: Tile): void;
  /** Must be the same function on every render, or change only with the map: a new one gets the lots again. */
  highlightLots(ids: Id[]): void;
  selectedBuildingId: Id | null;
  onSelectBuilding(id: Id | null): void;
  /** After a game over: the app puts a new company in the same store. */
  onNewGame(): void;
  /** What the page itself has to say, up to two lines high. It gets a row of its own over the computer. */
  notice?: ReactNode;
}
