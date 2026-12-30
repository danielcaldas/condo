/**
 * Tests for the interface: `const game = renderUi({ start: 'busy' })`, then act as the player with
 * `game.user` and look at the screen by role and visible name.
 * After a click that sends a command, check `game.store.sent`, or call `game.tick()` to let the engine run it.
 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { vi } from 'vitest';
import type { GameEvent } from '../../contracts/api.ts';
import type { GameState, Id, Tile } from '../../contracts/types.ts';
import type { ProgressFiles } from '../../contracts/view.ts';
import { type CopyKey, t } from '../../copy/index.ts';
import { GameUi } from '../index.ts';
import { createFakeStore, type Start } from './fakeStore.ts';

/** Files that nothing has been written to or read from. */
export const fakeProgress = () => ({
  exportGame: vi.fn<ProgressFiles['exportGame']>(),
  read: vi.fn<ProgressFiles['read']>(async () => ({ status: 'broken', problem: 'corrupt' })),
  open: vi.fn<ProgressFiles['open']>(() => false),
  whyNotOpen: vi.fn<ProgressFiles['whyNotOpen']>(() => null),
  previous: vi.fn<ProgressFiles['previous']>(() => null),
});

export function renderUi({ start = 'early', selected = null, pausesAway = true }: {
  start?: Start | GameState; selected?: Id | null; pausesAway?: boolean;
} = {}) {
  const store = createFakeStore(start);
  const user = userEvent.setup();
  const focusOn = vi.fn<(tile: Tile, mark?: boolean) => void>();
  const progress = fakeProgress();
  const highlightLots = vi.fn<(ids: Id[]) => void>();
  const onNewGame = vi.fn<() => void>();
  const setPausesAway = vi.fn<(pauses: boolean) => void>();
  let hold: (held: boolean) => void = () => {};
  let selectFromMap: (id: Id | null) => void = () => {};

  /** Keeps the selection, as the app does. */
  function Host() {
    const [selectedId, setSelected] = useState(selected);
    const [pauses, setPauses] = useState(pausesAway);
    const [held, setHeld] = useState(false);
    selectFromMap = setSelected;
    hold = setHeld;
    setPausesAway.mockImplementation(setPauses);
    return (
      <GameUi
        store={store} focusOn={focusOn} progress={progress} highlightLots={highlightLots}
        selectedBuildingId={selectedId} onSelectBuilding={setSelected} onNewGame={onNewGame}
        pausesAway={pauses} setPausesAway={setPausesAway} held={held}
      />
    );
  }
  render(<Host />);

  return {
    store,
    user,
    focusOn,
    progress,
    highlightLots,
    onNewGame,
    setPausesAway,
    tick: (count?: number) => act(() => store.tick(count)),
    /** Changes the state in place and tells the interface. */
    change: (edit: (state: GameState) => void) => act(() => store.change(edit)),
    /** Announces events by hand, for what the engine rarely does. */
    emit: (...events: GameEvent[]) => act(() => store.emit(...events)),
    /** What the app does while it asks the player something over the game. */
    hold: (held: boolean) => act(() => hold(held)),
    /** What a click on a building of the map does. */
    clickOnMap: (id: Id) => act(() => selectFromMap(id)),
    /** Opens a window the way a player does, and returns it. Give the title key of the window. */
    async open(title: CopyKey): Promise<HTMLElement> {
      const computer = screen.getByRole('button', { name: t('ui.computer') });
      if (computer.getAttribute('aria-expanded') === 'false') await user.click(computer);
      await user.click(screen.getByRole('button', { name: t(title) }));
      return screen.getByRole('dialog', { name: t(title) });
    },
  };
}
