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
import { lotById } from '../engine/helpers.ts';
import { Button } from '../ui/clay/index.ts';
import { COMPUTER_BUTTON } from '../ui/frame/useDesk.ts';
import { GameUi } from '../ui/index.ts';
import { type Autosave, type SaveTrouble, startAutosave } from './autosave.ts';
import { type AwayMemory, watchAway } from './away.ts';
import { FirstLots, frameLots } from './FirstLots.tsx';
import { startLoop } from './loop.ts';
import { BrokenSave, Crashed, Notice, Opening, WelcomeBack } from './Messages.tsx';
import { createProgressFiles } from './progressFiles.ts';
import type { Saves } from './saves.ts';
import { freeMap, isInSight } from './screen.ts';
import { createGameStore, newCompany } from './store.ts';
import { holdTownMap, type MapStatus } from './townMap.ts';
import { Tutorial } from './Tutorial.tsx';
import { LESSONS, type TutorialMemory } from './TutorialMemory.ts';
import { createRoadWarmer } from './warmRoads.ts';
import './app.css';

/** Calls `then` as soon as something matching is on the page, at once if it already is. Returns how to give up. */
function whenOnPage(css: string, then: () => void): () => void {
  if (document.querySelector(css)) {
    then();
    return () => {};
  }
  const watcher = new MutationObserver(() => {
    if (!document.querySelector(css)) return;
    watcher.disconnect();
    then();
  });
  watcher.observe(document.body, { childList: true, subtree: true });
  return () => watcher.disconnect();
}

/** Where the building of this id stands, if the company has it. */
function tileOfBuilding(state: GameState, id: Id): Tile | null {
  const building = state.buildings.find((other) => other.id === id);
  return building ? lotById(state, building.lotId).tile : null;
}
const sameTile = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;

/** Puts the keyboard where a game starts: on the computer, or on the first shop to choose. */
function focusStart(): void {
  (document.getElementById(COMPUTER_BUTTON) ?? document.querySelector<HTMLElement>('.first-shop button'))?.focus();
}

/** The game waits for the town to appear, but not for ever. */
const LONGEST_WAIT_MS = 10_000;

export interface AppProps {
  saves: Saves;
  /** A game to play instead of the saved one, which stays as it is: nothing of this one is saved. */
  sample?: GameState | undefined;
  /** Without it, or in a sample game, nobody explains anything. */
  tutorial?: TutorialMemory | undefined;
  /** What the player wants while they are away. */
  away: AwayMemory;
  /** For every new company. */
  newSeed(): number;
  createTownView: CreateTownView;
}

interface Start { state: GameState; isSaved: boolean }

export function App({ saves, sample, tutorial, away, newSeed, createTownView }: AppProps) {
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
      <Playing {...{ start, away, newSeed, createTownView }} saves={kept} tutorial={sample ? undefined : tutorial} />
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

function Playing({ saves, start, tutorial, away, newSeed, createTownView }: Omit<AppProps, 'saves' | 'sample'> & {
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

  /** A place that wants a mark, once it is known what is selected. A new object each time. */
  const [pointed, setPointed] = useState<{ tile: Tile } | null>(null);
  /** The place asked for in the turn that is going on. */
  const asked = useRef<Tile>(null);

  /** Goes up when another game is opened: the windows and the tutorial start from what that one brings. */
  const [opened, setOpened] = useState(0);
  /** The word that it was: `due` waits for the row of notices, `shown` has it until dismissed or overtaken. */
  const [openedWord, setOpenedWord] = useState<'due' | 'shown' | null>(null);
  const [progress] = useState(() => {
    function load({ state, learnt }: OtherGame) {
      store.replace(state);
      // After the store: the tutorial of the old game hears of the new one and writes down what it thinks.
      tutorial?.save(learnt && { done: LESSONS.filter((lesson) => learnt.done.includes(lesson)), over: learnt.over });
      setOpened((count) => count + 1);
      setOpenedWord('due');
      setSelected(null);
      autosave.current?.save();
    }
    return createProgressFiles({ store, saves, tutorial: tutorial ?? null, load });
  });

  const crash = useSyncExternalStore(store.subscribe, store.getCrash);
  if (crash) throw crash.error;

  useEffect(() => {
    if (!saves) return undefined;
    const started = startAutosave(store, saves, start.isSaved, setTrouble);
    autosave.current = started;
    return started.stop;
  }, [store, saves, start]);

  const [pausesAway, setPauses] = useState(away.load);
  const setPausesAway = useCallback((pauses: boolean) => {
    setPauses(pauses);
    away.save(pauses);
  }, [away]);
  /** The game was paused because the player was away, and they have not answered yet. */
  const [wasAway, setWasAway] = useState(false);
  /** At once and saved: a hidden tab has no next step, and the browser may drop the page. */
  function setPaused(paused: boolean) {
    store.send({ type: 'setPaused', paused });
    store.flush();
    autosave.current?.save();
  }
  const onAway = useEffectEvent(() => {
    const { phase, paused, meeting } = store.getState();
    if (!pausesAway || phase !== 'running' || paused) return;
    setWasAway(true);
    // The clock stands still in a meeting, and the engine refuses a pause there: it waits by `held`.
    if (!meeting) setPaused(true);
  });
  useEffect(() => watchAway(() => onAway()), []);
  function comeBack(pauses: boolean) {
    setPausesAway(pauses);
    setWasAway(false);
    if (store.getState().paused) setPaused(false);
  }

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
  const goesOn = useEffectEvent(() => !pausesAway);
  useEffect(() => {
    const warmRoads = createRoadWarmer();
    return startLoop({
      tick: () => tick(),
      draw() {
        warmRoads(store.getState());
        map.render(store.getState());
      },
      times: () => (store.isFast() ? FAST_TIMES : 1),
      goesOn: () => goesOn(),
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
      setOpenedWord(null);
    });
  }, [store]);

  const onNewGame = useCallback(() => {
    store.replace(newCompany(newSeed()));
    autosave.current?.save();
  }, [store, newSeed]);

  const focusOn = useCallback((tile: Tile, mark = true) => {
    const state = store.getState();
    // All the lots are in view: going to one would lose the others.
    if (state.phase === 'choosingShop') return frameLots(state, map);
    asked.current = tile;
    map.focusOn(tile, freeMap());
    if (mark) setPointed({ tile });
  }, [store, map]);

  useEffect(() => map.select(selected), [map, selected]);

  // The selected building stands out already.
  const point = useEffectEvent((tile: Tile) => {
    const own = selected && tileOfBuilding(store.getState(), selected);
    if (!own || !sameTile(own, tile)) map.point(tile);
  });
  useEffect(() => { if (pointed) point(pointed.tile); }, [pointed]);

  // The window of the selected building may cover it. Only the page knows, once the window is on it.
  useEffect(() => {
    const tile = selected && tileOfBuilding(store.getState(), selected);
    if (!tile) return undefined;
    // Asked to go there in the same turn, before there was a window to keep clear of.
    const going = asked.current !== null && sameTile(asked.current, tile);
    return whenOnPage('.window.building-window', () => {
      const box = map.boxOf(selected);
      if (going || (box && !isInSight(box))) map.focusOn(tile, freeMap());
    });
  }, [store, map, selected]);

  // After the effects above, which read it.
  useEffect(() => { asked.current = null; });

  // What had the focus is gone with the windows of the other game. After their effects, which put it nowhere.
  useEffect(() => { if (opened) focusStart(); }, [opened]);

  // What has had the row and lost it to a notice about saving or the map is over: it must not come back.
  const busy = trouble !== null || mapStatus === 'loading' || (mapStatus !== 'ready' && !mapGivenUp);
  if (openedWord === 'due' && !busy) setOpenedWord('shown');
  if (openedWord === 'shown' && busy) setOpenedWord(null);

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
  } else if (openedWord) {
    // Not an alert, and no live region: it is heard from the one below.
    notice = (
      <section key="opened" className="app-notice">
        <p><strong>{t('player.progress.opened')}</strong></p>
        <div className="app-notice-buttons">
          <Button small onClick={() => { focusStart(); setOpenedWord(null); }}>{t('app.unsaved.close')}</Button>
        </div>
      </section>
    );
  }

  return (
    <>
      <div ref={host} className="app-map" />
      {opening ? <Opening /> : (
        <>
          {/* There before any game is opened: a screen reader tells what changes in it. New each time, to be told again. */}
          <p className="app-said" role="status">{openedWord && <span key={opened}>{t('player.progress.opened')}</span>}</p>
          <GameUi
            key={`game ${opened}`} store={store} focusOn={focusOn} progress={progress} highlightLots={map.highlightLots}
            selectedBuildingId={selected} onSelectBuilding={setSelected} onNewGame={onNewGame}
            pausesAway={pausesAway} setPausesAway={setPausesAway} held={wasAway} notice={notice}
          />
          {tutorial && <Tutorial key={`tutorial ${opened}`} store={store} map={map} memory={tutorial} />}
          {/* Again for a map that is opened anew, and when a notice comes or goes: there is another free part then. */}
          <FirstLots key={`${mapStatus} ${trouble} ${openedWord !== null}`} store={store} map={map} />
        </>
      )}
      {wasAway && <WelcomeBack onAnswer={comeBack} />}
    </>
  );
}
