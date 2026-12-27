/**
 * Puts the game together: the town behind, the windows in front, and between them which building is
 * selected. `Playing` starts what runs with no component (loop, saves, road searches) and stops it.
 */
import {
  Component, type ReactNode, useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore,
} from 'react';
import type { GameState, Id, Tile } from '../contracts/types.ts';
import type { CreateTownView, OtherGame } from '../contracts/view.ts';
import { t } from '../copy/index.ts';
import { FAST_TIMES } from '../engine/forward.ts';
import { Button } from '../ui/clay/index.ts';
import { GameUi } from '../ui/index.ts';
import { type Autosave, type SaveTrouble, startAutosave } from './autosave.ts';
import { FirstLots, frameLots } from './FirstLots.tsx';
import { startLoop } from './loop.ts';
import { BrokenSave, Crashed, Notice, Opening } from './Messages.tsx';
import { createProgressFiles } from './progressFiles.ts';
import type { Saves } from './saves.ts';
import { freeMap } from './screen.ts';
import { createGameStore, newCompany } from './store.ts';
import { holdTownMap, type MapStatus } from './townMap.ts';
import { Tutorial } from './Tutorial.tsx';
import { LESSONS, type TutorialMemory } from './TutorialMemory.ts';
import { createRoadWarmer } from './warmRoads.ts';
import './app.css';

/** The game waits for the town to appear, but not for ever. */
const LONGEST_WAIT_MS = 10_000;

export interface AppProps {
  saves: Saves;
  /** A game to play instead of the saved one, which stays as it is: nothing of this one is saved. */
  sample?: GameState | undefined;
  /** Without it, or in a sample game, nobody explains anything. */
  tutorial?: TutorialMemory | undefined;
  /** For every new company. */
  newSeed(): number;
  createTownView: CreateTownView;
}

interface Start { state: GameState; isSaved: boolean }

export function App({ saves, sample, tutorial, newSeed, createTownView }: AppProps) {
  const [loaded] = useState(() => (sample ? null : saves.load()));
  const [start, setStart] = useState<Start | null>(() => {
    if (loaded?.status === 'broken') return null;
    if (loaded?.status === 'ok') return { state: loaded.state, isSaved: true };
    return { state: sample ?? newCompany(newSeed()), isSaved: false };
  });

  const startAgain = () => setStart({ state: newCompany(newSeed()), isSaved: false });
  const kept = sample ? null : saves;

  if (!start) {
    const problem = loaded?.status === 'broken' ? loaded.problem : 'corrupt';
    return <BrokenSave problem={problem} onNewGame={startAgain} />;
  }
  return (
    <CrashGuard onNewGame={() => { kept?.setAside(); startAgain(); }}>
      <Playing {...{ start, newSeed, createTownView }} saves={kept} tutorial={sample ? undefined : tutorial} />
    </CrashGuard>
  );
}

/** After a crash everything stops, so that the last good save stays as it is. A new game starts from nothing. */
class CrashGuard extends Component<{ children: ReactNode; onNewGame(): void }, { crashed: boolean }> {
  override state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  override render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <Crashed
        onNewGame={() => {
          this.props.onNewGame();
          this.setState({ crashed: false });
        }}
      />
    );
  }
}

function Playing({ saves, start, tutorial, newSeed, createTownView }: Omit<AppProps, 'saves' | 'sample'> & {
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
  /** Until the town is there, or cannot be, or takes too long. The clock and the windows wait for it. */
  const [opening, setOpening] = useState(true);
  const [trouble, setTrouble] = useState<SaveTrouble | null>(null);
  const [mapGivenUp, setMapGivenUp] = useState(false);
  const autosave = useRef<Autosave>(null);
  const host = useRef<HTMLDivElement>(null);

  /** Goes up when another game is opened, for a tutorial that starts from what that one brings. */
  const [opened, setOpened] = useState(0);
  const [progress] = useState(() => {
    const save = () => autosave.current?.save();
    function load({ state, learnt }: OtherGame) {
      store.replace(state);
      // After the store: the tutorial of the old game hears of the new one and writes down what it thinks.
      tutorial?.save(learnt && { done: LESSONS.filter((lesson) => learnt.done.includes(lesson)), over: learnt.over });
      setOpened((count) => count + 1);
      setSelected(null);
      save();
    }
    return createProgressFiles({ store, saves, tutorial: tutorial ?? null, save, load });
  });

  const crash = useSyncExternalStore(store.subscribe, store.getCrash);
  if (crash) throw crash.error;

  useEffect(() => {
    if (!saves) return undefined;
    const started = startAutosave(store, saves, start.isSaved, setTrouble);
    autosave.current = started;
    return started.stop;
  }, [store, saves, start]);

  useEffect(() => {
    map.open(host.current!);
    return map.close;
  }, [map]);

  if (opening && mapStatus !== 'loading') setOpening(false);
  useEffect(() => {
    const patience = setTimeout(() => setOpening(false), LONGEST_WAIT_MS);
    return () => clearTimeout(patience);
  }, []);

  const tick = useEffectEvent(() => { if (!opening) store.tick(); });
  useEffect(() => {
    const warmRoads = createRoadWarmer();
    return startLoop({
      tick: () => tick(),
      draw() {
        warmRoads(store.getState());
        map.render(store.getState());
      },
      times: () => (store.isFast() ? FAST_TIMES : 1),
    });
  }, [store, map]);

  // Whoever comes back to the tab should not find the game in a hurry.
  useEffect(() => {
    const slowDown = () => { if (document.hidden) store.setFast(false); };
    document.addEventListener('visibilitychange', slowDown);
    return () => document.removeEventListener('visibilitychange', slowDown);
  }, [store]);

  // Another company, after a sale or a game over, is in another town and uses the same ids again.
  useEffect(() => {
    let { town } = store.getState();
    return store.subscribe(() => {
      const now = store.getState().town;
      if (now === town) return;
      town = now;
      setSelected(null);
    });
  }, [store]);

  const onNewGame = useCallback(() => {
    store.replace(newCompany(newSeed()));
    autosave.current?.save();
  }, [store, newSeed]);

  const focusOn = useCallback((tile: Tile) => {
    const state = store.getState();
    // All the lots are in view: going to one would lose the others.
    if (state.phase === 'choosingShop') frameLots(state, map);
    else map.focusOn(tile, freeMap());
  }, [store, map]);

  // One at a time: there is one row for them. The game itself matters more than its picture.
  let notice: ReactNode = null;
  if (trouble) {
    notice = (
      <Notice key={trouble} title={t(`app.${trouble}.title`)} detail={t(`app.${trouble}.detail`)}>
        <Button small onClick={() => setTrouble(null)}>{t('app.unsaved.close')}</Button>
        {trouble === 'otherTab' && (
          <Button small tone="primary" onClick={() => window.location.reload()}>{t('app.otherTab.reload')}</Button>
        )}
      </Notice>
    );
  } else if (mapStatus === 'loading') {
    notice = <p key="loading" className="app-loading" role="status">{t('app.loading')}</p>;
  } else if (mapStatus !== 'ready' && !mapGivenUp) {
    notice = (
      <Notice key={mapStatus} title={t(`app.map.${mapStatus}`)} detail={t('app.map.detail')}>
        <Button small onClick={() => setMapGivenUp(true)}>{t('app.map.goOn')}</Button>
        <Button small tone="primary" onClick={() => map.open(host.current!)}>{t('app.map.retry')}</Button>
      </Notice>
    );
  }

  return (
    <>
      <div ref={host} className="app-map" />
      {opening ? <Opening /> : (
        <>
          <GameUi
            store={store} focusOn={focusOn} progress={progress} highlightLots={map.highlightLots}
            selectedBuildingId={selected} onSelectBuilding={setSelected} onNewGame={onNewGame}
            notice={notice}
          />
          {tutorial && <Tutorial key={`tutorial ${opened}`} store={store} map={map} memory={tutorial} />}
          {/* Again for a map that is opened anew, and when a notice comes or goes: there is another free part then. */}
          <FirstLots key={`${mapStatus} ${trouble}`} store={store} map={map} />
        </>
      )}
    </>
  );
}
