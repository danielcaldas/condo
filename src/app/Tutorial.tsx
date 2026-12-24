/**
 * The first building, explained by someone who lives in it. The guide looks at the game and at the page,
 * says the one thing to do next and points at it. It never stops the game, takes the focus or sends a command.
 */
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { TIME } from '../config/balance.ts';
import type { GameEvent } from '../contracts/api.ts';
import type { GameState } from '../contracts/types.ts';
import type { GameStore } from '../contracts/view.ts';
import { t } from '../copy/index.ts';
import { lotById } from '../engine/helpers.ts';
import { Button, ClayRoot, ConfirmDialog } from '../ui/clay/index.ts';
import { OwnerPortrait } from '../ui/pictures/index.ts';
import { freeMap } from './screen.ts';
import type { TownMapHolder } from './townMap.ts';
import { type Advice, adviceFor, PAUSE_SPOT } from './TutorialAdvice.ts';
import { type Learnt, type Lesson, LESSONS, type TutorialMemory } from './TutorialMemory.ts';
import { arrowGoesBelow, find, firstSeen, obstacles, placeFor } from './TutorialPlace.ts';
import './Tutorial.css';

type Map = Pick<TownMapHolder, 'frame' | 'boxOf'>;

/** A saved company that is past its first steps, from before there was anything to remember. */
const knowsTheJob = ({ buildings, workers, tick }: GameState): boolean =>
  buildings.length > 1 || workers.length > 0 || tick >= TIME.daysPerWeek * TIME.ticksPerDay;

const lessonIn = (event: GameEvent): Lesson | undefined =>
  (event.type === 'taskCompleted' ? LESSONS.find((lesson) => lesson === event.kind) : undefined);

export function Tutorial({ store, map, memory }: { store: GameStore; map: Map; memory: TutorialMemory }) {
  const [learnt, setLearnt] = useState<Learnt>(() => memory.load() ?? { done: [], over: knowsTheJob(store.getState()) });
  const { over } = learnt;

  const learn = useEffectEvent((lessons: readonly Lesson[], end = false) => {
    const done = LESSONS.filter((lesson) => learnt.done.includes(lesson) || lessons.includes(lesson));
    if (done.length === learnt.done.length && !end) return;
    const next = { done, over: end };
    memory.save(next);
    setLearnt(next);
  });

  useEffect(() => {
    if (over) return undefined;
    const follow = () => { if (store.getState().phase === 'running') learn(['shop']); };
    follow();
    const stops = [store.subscribe(follow), store.onEvents((events) => {
      const lessons = events.flatMap((event) => lessonIn(event) ?? []);
      // Whoever sold a company needs no lessons for the next one.
      const sold = events.some(({ type }) => type === 'companySold');
      if (lessons.length > 0 || sold) learn(lessons, sold);
    })];
    return () => stops.forEach((stop) => stop());
  }, [store, over]);

  if (over) return null;
  return <Guide {...{ store, map, learnt }} onEnd={() => learn([], true)} />;
}

function Guide({ store, map, learnt, onEnd }: { store: GameStore; map: Map; learnt: Learnt; onEnd(): void }) {
  useSyncExternalStore(store.subscribe, store.getVersion);
  const state = store.getState();
  const advice = adviceFor(state, learnt);
  if (!advice) return null;
  return <Card {...{ store, map, advice, onEnd }} paused={state.paused} done={learnt.done} />;
}

const LOOK_MS = 100;
/** The map takes at most this long to go somewhere. */
const GLIDE_MS = 1000;

/** Starts the animation of a new card again. */
function appear(card: HTMLElement): void {
  card.classList.remove('settling');
  // Reading a size makes the browser notice that the class was gone.
  void card.offsetWidth;
  card.classList.add('settling');
}

function Card({ store, map, advice, paused, done, onEnd }: {
  store: GameStore; map: Map; advice: Advice; paused: boolean; done: readonly Lesson[]; onEnd(): void;
}) {
  const card = useRef<HTMLElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  /** Which step of which advice can be seen. */
  const [seen, setSeen] = useState<{ id: string; index: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const place = useRef<{ x: number; y: number } | null>(null);
  /** The advice for which the map was already moved, and until when it moves. After that it belongs to the player. */
  const shownOnMap = useRef({ id: '', until: 0 });

  /** Brings the building into view, once, when it is what to click next and it is hidden. Returns the step to talk about. */
  function showBuilding(found: number, time: number): number {
    const at = advice.steps.findIndex(({ spot }) => 'building' in spot);
    if (at < 0 || (found >= 0 && found <= at)) return found;
    if (shownOnMap.current.id !== advice.id) {
      const now = store.getState();
      const { building: wanted } = advice.steps[at]!.spot as { building: string };
      const building = now.buildings.find(({ id }) => id === wanted);
      const drawn = building && map.boxOf(wanted);
      shownOnMap.current = { id: advice.id, until: drawn ? time + GLIDE_MS : 0 };
      if (drawn) map.frame([lotById(now, building.lotId).tile], freeMap());
    }
    return time < shownOnMap.current.until ? at : found;
  }

  const look = useEffectEvent((time: number, last: number): number => {
    const behind = [...document.querySelectorAll('[aria-modal=true]')].some((dialog) => !dialog.closest('.tutorial'));
    card.current!.hidden = behind;
    const first = behind ? null : firstSeen(advice.steps, map);
    const index = behind ? -1 : showBuilding(first?.index ?? -1, time);
    let sight = first?.index === index ? first.sight : null;
    // Nothing can be done until the clock runs again, so that comes first.
    if (sight && paused && advice.steps[index]!.acts) sight = find(PAUSE_SPOT, map);
    pointer.current!.hidden = sight === null;
    if (sight) {
      const { left, top, right, bottom } = sight.box;
      Object.assign(pointer.current!.style, { translate: `${left}px ${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
      pointer.current!.classList.toggle('below', arrowGoesBelow(sight.box));
      pointer.current!.classList.toggle('arrow', sight.arrow);
    }
    if (seen?.id !== advice.id || seen.index !== index) setSeen({ id: advice.id, index });
    else if (time - last < LOOK_MS) return last;
    const { offsetWidth: width, offsetHeight: height } = card.current!;
    const before = place.current;
    const next = placeFor({ width, height }, obstacles(sight), before);
    place.current = next;
    card.current!.style.translate = `${next.x}px ${next.y}px`;
    // It appears in its new place: sliding there it would pass over what it talks about.
    if (!before || Math.abs(next.x - before.x) + Math.abs(next.y - before.y) > 100) appear(card.current!);
    return time;
  });

  useEffect(() => {
    let last = look(performance.now(), -Infinity);
    let request = requestAnimationFrame(function frame(time) {
      last = look(time, last);
      request = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(request);
  }, []);

  const step = seen?.id === advice.id ? advice.steps[seen.index] : undefined;
  const progress = t('tutorial.progress', { done: done.length, total: LESSONS.length });
  return (
    <div className="tutorial">
      <ClayRoot>
        <div ref={pointer} className="tutorial-pointer" aria-hidden="true" hidden>
          <svg viewBox="0 0 48 52" width="48" height="52">
            <path d="M17 6q0-4 4-4h6q4 0 4 4v18h8q6 0 2.500 5L27 47q-3 4-6 0L6.500 29Q3 24 9 24h8z" />
          </svg>
        </div>
        <section ref={card} className="tutorial-card" aria-label={t('tutorial.title')}>
          <OwnerPortrait owner="amelia" mood={advice.mood} size={76} />
          <div className="tutorial-text">
            <strong>{t('tutorial.name')}</strong>
            <div role="status">
              <p>{t(step?.say ?? advice.say, advice.params)}</p>
              {paused && <p className="tutorial-paused">{t('tutorial.paused', advice.params)}</p>}
            </div>
            <div className="tutorial-foot">
              <span className="tutorial-beads" role="img" aria-label={progress} title={progress}>
                {LESSONS.map((lesson) => (
                  <i key={lesson} className={done.includes(lesson) ? 'done' : undefined}>
                    {done.includes(lesson) && <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2 6.5l3 3 5-7" /></svg>}
                  </i>
                ))}
              </span>
              {advice.id === 'end'
                ? <Button small tone="primary" onClick={onEnd}>{t('tutorial.end.close')}</Button>
                : <button type="button" className="tutorial-skip" onClick={() => setAsking(true)}>{t('tutorial.skip')}</button>}
            </div>
          </div>
        </section>
        {asking && (
          <ConfirmDialog
            title={t('tutorial.skip.question')} confirm={t('tutorial.skip.confirm')}
            onConfirm={onEnd} onCancel={() => setAsking(false)}
          >
            <p>{t('tutorial.skip.detail')}</p>
          </ConfirmDialog>
        )}
      </ClayRoot>
    </div>
  );
}
