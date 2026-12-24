/**
 * Puts the game together: the town behind, the windows in front, and between them which building is
 * selected. `Playing` starts what runs with no component (loop, saves, road searches) and stops it.
 */
import { Component, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { GameState, Id } from '../contracts/types.ts';
import type { CreateTownView } from '../contracts/view.ts';
import { t } from '../copy/index.ts';
import { lotById } from '../engine/helpers.ts';
import { Button, ClayRoot } from '../ui/clay/index.ts';
import { GameUi } from '../ui/index.ts';
import { startAutosave, type Autosave } from './autosave.ts';
import { startLoop } from './loop.ts';
import { BrokenSave, Crashed, Notice } from './Messages.tsx';
import type { Saves } from './saves.ts';
import { createGameStore, newCompany } from './store.ts';
import { holdTownMap, type MapStatus } from './townMap.ts';
import { Tutorial } from './Tutorial.tsx';
import { createRoadWarmer } from './warmRoads.ts';
import './app.css';

/** The clock waits for the town to appear, but not for ever. */
const LONGEST_WAIT_MS = 10_000;

export interface AppProps {
  saves: Saves;
  /** A game to play instead of the saved one, which stays as it is: nothing of this one is saved. */
  sample?: GameState | undefined;
  /** For every new company. */
  newSeed(): number;
  createTownView: CreateTownView;
}

interface Start { state: GameState; isSaved: boolean }

export function App({ saves, sample, newSeed, createTownView }: AppProps) {
  const [loaded] = useState(() => (sample ? null : saves.load()));
  const [start, setStart] = useState<Start | null>(() => {
    if (loaded?.status === 'broken') return null;
    if (loaded?.status === 'ok') return { state: loaded.state, isSaved: true };
    return { state: sample ?? newCompany(newSeed()), isSaved: false };
  });

  if (!start) {
    const problem = loaded?.status === 'broken' ? loaded.problem : 'corrupt';
    return <BrokenSave problem={problem} onNewGame={() => setStart({ state: newCompany(newSeed()), isSaved: false })} />;
  }
  return <CrashGuard><Playing {...{ start, newSeed, createTownView }} saves={sample ? null : saves} /></CrashGuard>;
}

/** After a crash everything stops, so that the last good save stays as it is. */
class CrashGuard extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  override render() {
    return this.state.crashed ? <Crashed /> : this.props.children;
  }
}

function Playing({ saves, start, newSeed, createTownView }: Omit<AppProps, 'saves' | 'sample'> & {
  saves: Saves | null; start: Start;
}) {
  const [store] = useState(() => createGameStore(start.state));
  const [selected, setSelected] = useState<Id | null>(null);
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const [map] = useState(() => holdTownMap(createTownView, {
    onSelectBuilding: setSelected,
    // Buying another shop costs money and is confirmed in its window. The first is free.
    onSelectLot(lotId) {
      if (store.getState().phase === 'choosingShop') store.send({ type: 'chooseFirstShop', lotId });
    },
  }, setMapStatus));
  const [unsaved, setUnsaved] = useState<'no' | 'shown' | 'read'>('no');
  const [mapGivenUp, setMapGivenUp] = useState(false);
  const autosave = useRef<Autosave>(null);
  const host = useRef<HTMLDivElement>(null);
  const clockWaits = useRef(true);

  const crash = useSyncExternalStore(store.subscribe, store.getCrash);
  if (crash) throw crash.error;

  useEffect(() => {
    if (!saves) return undefined;
    const started = startAutosave(store, saves, start.isSaved, () => setUnsaved((now) => (now === 'no' ? 'shown' : now)));
    autosave.current = started;
    return started.stop;
  }, [store, saves, start]);

  useEffect(() => {
    map.open(host.current!);
    return map.close;
  }, [map]);

  useEffect(() => {
    if (mapStatus !== 'loading') clockWaits.current = false;
  }, [mapStatus]);

  useEffect(() => {
    const patience = setTimeout(() => { clockWaits.current = false; }, LONGEST_WAIT_MS);
    const warmRoads = createRoadWarmer();
    const stop = startLoop({
      tick: () => { if (!clockWaits.current) store.tick(); },
      draw() {
        warmRoads(store.getState());
        map.render(store.getState());
      },
    });
    return () => {
      clearTimeout(patience);
      stop();
    };
  }, [store, map]);

  // Another company, after a sale or a game over, is in another town and uses the same ids again.
  useEffect(() => {
    let { town } = store.getState();
    return store.subscribe(() => {
      const state = store.getState();
      if (state.town === town) return;
      town = state.town;
      setSelected(null);
      const [first] = state.buildings;
      if (first) map.focusOn(lotById(state, first.lotId).tile);
    });
  }, [store, map]);

  const onNewGame = useCallback(() => {
    store.replace(newCompany(newSeed()));
    autosave.current?.save();
  }, [store, newSeed]);

  // Together, because `onNewGame` becomes one of GameUiProps only with the end screens (task 6.6).
  const ui = {
    store, focusOn: map.focusOn, highlightLots: map.highlightLots, selectedBuildingId: selected,
    onSelectBuilding: setSelected, onNewGame,
  };
  return (
    <>
      <div ref={host} className="app-map" />
      <GameUi {...ui} />
      <Tutorial store={store} focusOn={map.focusOn} />
      <ClayRoot>
        <div className="app-notices">
          {mapStatus === 'loading' && <p className="app-loading" role="status">{t('app.loading')}</p>}
          {mapStatus === 'failed' && !mapGivenUp && (
            <Notice title={t('app.map.failed')} detail={t('app.map.detail')}>
              <Button small onClick={() => setMapGivenUp(true)}>{t('app.map.goOn')}</Button>
              <Button small tone="primary" onClick={() => map.open(host.current!)}>{t('app.map.retry')}</Button>
            </Notice>
          )}
          {unsaved === 'shown' && (
            <Notice title={t('app.unsaved.title')} detail={t('app.unsaved.detail')}>
              <Button small tone="primary" onClick={() => setUnsaved('read')}>{t('app.unsaved.close')}</Button>
            </Notice>
          )}
        </div>
      </ClayRoot>
    </>
  );
}
