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
  /** Moves to a place, into the middle of `free`, the part of the map that nothing covers. */
  focusOn(tile: Tile, free: Box): void;
  /** The building that stands out until told otherwise; null for none. */
  select(buildingId: Id | null): void;
  /** Marks a place for a few seconds. */
  point(tile: Tile): void;
  /** Shows all these tiles at once inside `free`, the part of the map that nothing covers. */
  frame(tiles: readonly Tile[], free: Box): void;
  /** Where a building is drawn now; null when it is not on the map. */
  boxOf(buildingId: Id): Box | null;
  destroy(): void;
}
export type CreateTownView = (host: HTMLElement, options: TownViewOptions) => Promise<TownView>;

/** A game that is not the one being played, with what was learnt in it. */
export interface OtherGame { state: GameState; learnt: { done: readonly string[]; over: boolean } | null }
export type ReadGame = { status: 'ok'; game: OtherGame } | { status: 'broken'; problem: 'corrupt' | 'version' };
/** Why no other game can be opened here: it is a sample, or another tab has the game. */
export type NoOpening = 'sample' | 'otherTab';
/** A game that travels: to a file and back. */
export interface ProgressFiles {
  /** Downloads the game as it is now. */
  exportGame(): void;
  read(file: File): Promise<ReadGame>;
  /** Null when `open` can be used. It may change at a `storage` event of the window. */
  whyNotOpen(): NoOpening | null;
  /** Plays the other game. False, with nothing changed, when the current one could not be kept first. */
  open(game: OtherGame): boolean;
  /** The game the last import replaced, or null. */
  previous(): OtherGame | null;
}

export interface GameUiProps {
  store: GameStore;
  /** `mark` is true unless the place is only a rough one, such as a district. */
  focusOn(tile: Tile, mark?: boolean): void;
  progress: ProgressFiles;
  /** Must be the same function on every render, or change only with the map: a new one gets the lots again. */
  highlightLots(ids: Id[]): void;
  selectedBuildingId: Id | null;
  onSelectBuilding(id: Id | null): void;
  /** After a game over: the app puts a new company in the same store. */
  onNewGame(): void;
  /** Whether the game pauses by itself while the player is away. */
  pausesAway: boolean;
  setPausesAway(pauses: boolean): void;
  /** The page asks something over the game: a meeting, which runs on real time, waits for the answer. */
  held?: boolean;
  /** What the page itself has to say, up to two lines high. It gets a row of its own over the computer. */
  notice?: ReactNode;
}
