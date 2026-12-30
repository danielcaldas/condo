import { type FC, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { Id } from '../contracts/types.ts';
import type { GameUiProps } from '../contracts/view.ts';
import { ClayRoot, HideLayer } from './clay/index.ts';
import { Computer } from './frame/Computer.tsx';
import { clampPlace, maxHeight } from './frame/desk.ts';
import { FirstShop } from './frame/FirstShop.tsx';
import { PlayerStatus } from './frame/PlayerStatus.tsx';
import { TeamStatus } from './frame/TeamStatus.tsx';
import { PauseDim, TopBar } from './frame/TopBar.tsx';
import { COMPUTER_BUTTON, useDesk } from './frame/useDesk.ts';
import { WindowFrame } from './frame/WindowFrame.tsx';
import { type GameAccess, GameProvider, useGameAccess, useGameValue } from './game.tsx';
import { overlays } from './overlays/index.ts';
import { windows } from './windows/index.ts';
import type { WindowId } from './windows/types.ts';
import './frame/frame.css';

/** Everything drawn over the map. Empty areas let clicks through to it. */
export const GameUi: FC<GameUiProps> = ({
  store, focusOn, progress, highlightLots, selectedBuildingId, onSelectBuilding, onNewGame, pausesAway, setPausesAway, held = false, notice,
}) => {
  const desktop = useDesk(Boolean(notice));
  const { openWindow, closeWindow: closeOnDesk } = desktop;
  const [selectedWorkerId, selectWorker] = useState<Id | null>(null);
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);

  const closeWindow = useCallback((id: WindowId) => {
    closeOnDesk(id);
    if (id === 'building') onSelectBuilding(null);
    if (id === 'workers') selectWorker(null);
  }, [closeOnDesk, onSelectBuilding]);

  const access = useMemo<GameAccess>(() => ({
    store,
    subscribe,
    send: (command) => store.send(command),
    focusOn,
    progress,
    highlightLots,
    selectedBuildingId,
    selectedWorkerId,
    selectWorker,
    openBuilding: (id) => (id === selectedBuildingId ? openWindow('building') : onSelectBuilding(id)),
    openWindow,
    closeWindow,
    onNewGame,
    pausesAway,
    setPausesAway,
    held,
  }), [
    store, subscribe, focusOn, progress, highlightLots, selectedBuildingId, selectedWorkerId, onSelectBuilding, openWindow, closeWindow,
    onNewGame, pausesAway, setPausesAway, held,
  ]);

  // The app owns the selection; the building window follows it.
  useEffect(() => {
    if (selectedBuildingId) openWindow('building');
    else closeOnDesk('building');
  }, [selectedBuildingId, openWindow, closeOnDesk]);

  return (
    <GameProvider value={access}>
      <ClayRoot>
        <PauseDim />
        <TopBar />
        <Desktop {...desktop} notice={notice} />
        {overlays.map((Overlay, i) => <Overlay key={i} />)}
      </ClayRoot>
    </GameProvider>
  );
};

function Desktop({ desk, viewport, dispatch, notice }: ReturnType<typeof useDesk> & Pick<GameUiProps, 'notice'>) {
  const { selectedBuildingId, closeWindow } = useGameAccess();
  const [on, setOn] = useState(false);
  const choosing = useGameValue((state) => state.phase === 'choosingShop');
  const inMeeting = useGameValue((state) => state.meeting !== null);
  const lost = useGameValue((state) =>
    selectedBuildingId !== null && !state.buildings.some(({ id }) => id === selectedBuildingId));

  useEffect(() => {
    if (lost) closeWindow('building');
  }, [lost, closeWindow]);

  // Another company starts with an empty desk: what was open is about the one that has just ended.
  const played = useRef(false);
  useEffect(() => {
    if (!choosing) {
      played.current = true;
      return;
    }
    windows.forEach(({ id }) => closeWindow(id));
    // The keyboard was on something that is gone. On a first visit it is left alone.
    if (played.current && document.activeElement === document.body) document.querySelector<HTMLElement>('.first-shop button')?.focus();
  }, [choosing, closeWindow]);

  // Fields and dialogs that use Escape themselves call preventDefault.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || inMeeting) return;
    const front = desk.stack.at(-1);
    if (front) return closeWindow(front);
    if (document.activeElement?.closest('#programs')) document.getElementById(COMPUTER_BUTTON)?.focus();
    setOn(false);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onEscape(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  return (
    // A meeting takes over the screen: nothing under it may be used.
    <HideLayer when={inMeeting}>
      <div inert={inMeeting}>
        {choosing ? <FirstShop /> : <Computer on={on} onToggle={() => setOn(!on)} open={desk.open} front={desk.stack.at(-1)} />}
        {!choosing && <TeamStatus />}
        {!choosing && <PlayerStatus />}
        <div className="windows">
          {/* None from the first moment, so that the map is free when the lots are framed. */}
          {!choosing && desk.open.map((id) => {
            const def = windows.find((other) => other.id === id)!;
            const { x, y } = clampPlace(desk.places[id]!, def, viewport);
            const level = desk.stack.indexOf(id);
            return (
              <WindowFrame
                key={id} def={def} x={x} y={y} level={level} front={level === desk.stack.length - 1}
                maxHeight={maxHeight(def, viewport, y)}
                onRaise={() => dispatch({ type: 'raise', id })}
                onClose={() => closeWindow(id)}
                onMove={(place) => dispatch({ type: 'move', id, place: clampPlace(place, def, viewport) })}
              />
            );
          })}
        </div>
        {notice && <div className={choosing ? 'page-notice high' : 'page-notice'}>{notice}</div>}
      </div>
    </HideLayer>
  );
}
