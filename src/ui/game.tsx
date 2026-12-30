/**
 * How components read the game and act on it.
 *
 * The state object is changed in place, so its identity says nothing. Read it in one of two ways:
 * - `useGameValue(select)` for one number, text or flag: renders only when that value changes.
 * - `useGame()` for a whole list: renders on every change, up to 10 times a second. Keep each row in
 *   a `memo` component whose props are numbers, texts and flags, so that only changed rows render.
 * Never pass the state, or an object from inside it, to a `memo` component.
 */
import { createContext, type ReactNode, use, useSyncExternalStore } from 'react';
import type { Command } from '../contracts/api.ts';
import type { GameState, Id, Tile } from '../contracts/types.ts';
import type { GameStore, ProgressFiles } from '../contracts/view.ts';
import { t } from '../copy/index.ts';
import { isClockRunning } from '../rules/time.ts';
import { Button, type ButtonProps } from './clay/index.ts';
import type { WindowId } from './windows/types.ts';

export interface GameAccess {
  store: GameStore;
  subscribe(listener: () => void): () => void;
  send(command: Command): void;
  /** `mark` is true unless the place is only a rough one, such as a district. */
  focusOn(tile: Tile, mark?: boolean): void;
  progress: ProgressFiles;
  highlightLots(ids: Id[]): void;
  selectedBuildingId: Id | null;
  /** Whose details the workers' window shows; null for the whole team. */
  selectedWorkerId: Id | null;
  selectWorker(id: Id | null): void;
  /** Shows a building's window, bringing it to the front if it is already open. */
  openBuilding(id: Id): void;
  openWindow(id: WindowId): void;
  closeWindow(id: WindowId): void;
  onNewGame(): void;
  pausesAway: boolean;
  setPausesAway(pauses: boolean): void;
  /** Something over the game has to be answered first: countdowns stand still. */
  held: boolean;
}

const GameContext = createContext<GameAccess | null>(null);

export function GameProvider({ value, children }: { value: GameAccess; children: ReactNode }) {
  return <GameContext value={value}>{children}</GameContext>;
}

export function useGameAccess(): GameAccess {
  const access = use(GameContext);
  if (!access) throw new Error('This component must be inside GameUi');
  return access;
}

export function useGame(): GameState {
  const { store, subscribe } = useGameAccess();
  useSyncExternalStore(subscribe, () => store.getVersion());
  return store.getState();
}

export type Plain = string | number | boolean | null | undefined;

/** Only plain values: an object from the state would look unchanged for ever. */
export function useGameValue<T extends Plain>(select: (state: GameState) => T): T {
  const { store, subscribe } = useGameAccess();
  return useSyncExternalStore(subscribe, () => select(store.getState()));
}

/** False while paused, in a meeting, before the first shop and after the end: commands wait for the clock. */
export const canAct = isClockRunning;

/** A button that sends one command, and explains itself while the clock is stopped. */
export function CommandButton({ command, disabled, ...rest }: Omit<ButtonProps, 'onClick'> & { command: Command }) {
  const { send } = useGameAccess();
  const possible = useGameValue(canAct);
  return (
    <Button
      {...rest}
      disabled={disabled || !possible}
      title={possible ? rest.title : t('ui.cannotActNow')}
      onClick={() => send(command)}
    />
  );
}
