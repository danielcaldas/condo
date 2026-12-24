/**
 * Notices in a lower corner, that jump to the place. They come and go by themselves, never
 * take the focus, and there are never more than three.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { TOWN } from '../../config/balance.ts';
import type { GameEvent, RejectReason } from '../../contracts/api.ts';
import { t } from '../../copy/index.ts';
import { lotById } from '../../engine/helpers.ts';
import { Icon } from '../clay/index.ts';
import { COMPUTER_BUTTON } from '../frame/useDesk.ts';
import { useGame, useGameAccess } from '../game.tsx';
import {
  afterVisit, type Card, cardsOf, ICONS, isCurrent, type Item, lastRejection, learnNames, meetingCard, MOST_CARDS, type Names,
  newsFrom, SHOWN_TICKS, sinceSale, URGENT, visibleCards,
} from './notices.ts';
import { useCountdown } from './useCountdown.ts';
import './alerts.css';

const REJECTION_SECONDS = 5;

interface Model {
  items: readonly Item[];
  /** `count` starts its time again when the same one is repeated. */
  rejection: { reason: RejectReason; count: number } | null;
  /** For screen readers: only what is new. */
  said: string;
}
const NOTHING: Model = { items: [], rejection: null, said: '' };

type Action =
  | { type: 'news'; items: readonly Item[]; said: string }
  | { type: 'keep'; items: readonly Item[] }
  | { type: 'rejected'; reason: RejectReason }
  | { type: 'read' | 'said' | 'reset' };

function reduce(model: Model, action: Action): Model {
  switch (action.type) {
    case 'news': return { ...model, items: action.items, said: action.said };
    case 'keep': return { ...model, items: action.items };
    case 'rejected': return { ...model, rejection: { reason: action.reason, count: (model.rejection?.count ?? 0) + 1 } };
    case 'read': return { ...model, rejection: null };
    case 'said': return { ...model, said: '' };
    case 'reset': return NOTHING;
  }
}

function Rejection({ reason, onEnd }: { reason: RejectReason; onEnd(): void }) {
  useCountdown(REJECTION_SECONDS, true, onEnd);
  return <li className="alert rejection">{t(`ui.reject.${reason}`)}</li>;
}

const Notice = memo(({ kind, text, onGo }: { kind: Card['kind']; text: string; onGo: ((kind: Card['kind']) => void) | null }) => {
  const content = <><Icon name={ICONS[kind]} size={26} /><span>{text}</span></>;
  return (
    <li>
      {onGo ? <button type="button" className={URGENT.has(kind) ? 'alert urgent' : 'alert'} onClick={() => onGo(kind)}>{content}</button>
        : <div className="alert">{content}</div>}
    </li>
  );
});

/**
 * Under the pointer or the focus nothing goes away or moves. Following a notice lets go of them, or
 * they would stay in front of the window it has just opened.
 */
function useHold() {
  const list = useRef<HTMLUListElement>(null);
  const followed = useRef(false);
  return useMemo(() => ({
    list,
    isHeld: () => (list.current !== null && !followed.current && list.current.matches(':hover')) || list.current?.contains(document.activeElement) === true,
    letGo: () => { followed.current = true; },
    onPointerEnter: () => { followed.current = false; },
  }), []);
}

/** The room a notice takes from a side of the screen. */
const SIDE_WIDTH = 420;

/** The right corner, unless the window in front is there and the left one is free of it. */
function useFreeSide(isHeld: () => boolean, active: boolean): 'left' | 'right' {
  const [side, setSide] = useState<'left' | 'right'>('right');
  // After every render: windows move without telling anyone.
  useLayoutEffect(() => {
    if (!active || isHeld()) return;
    const front = document.querySelector('.window.front')?.getBoundingClientRect();
    const taken = front && front.right > window.innerWidth - SIDE_WIDTH && front.left >= SIDE_WIDTH;
    setSide(taken ? 'left' : 'right');
  });
  return side;
}

export function Alerts() {
  const state = useGame();
  const { store, focusOn, openBuilding, openWindow } = useGameAccess();
  const [model, dispatch] = useReducer(reduce, NOTHING);
  /** The latest items, for the listeners. */
  const items = useRef<readonly Item[]>([]);
  const { list, isHeld, letGo, onPointerEnter } = useHold();

  useEffect(() => {
    const names: Names = new Map();
    let { seed, tick, buildings: known } = store.getState();
    let saidUntil = 0;
    learnNames(names, store.getState());

    /** Another company: nothing here is about it, and it uses the same ids again. */
    function reset() {
      const now = store.getState();
      ({ seed, tick, buildings: known } = now);
      items.current = [];
      names.clear();
      learnNames(names, now);
      dispatch({ type: 'reset' });
    }
    function follow() {
      const now = store.getState();
      if (now.seed !== seed || now.tick < tick) return reset();
      if (now.buildings !== known) learnNames(names, now);
      ({ tick, buildings: known } = now);
      if (saidUntil > 0 && tick >= saidUntil) {
        saidUntil = 0;
        dispatch({ type: 'said' });
      }
      if (items.current.every((item) => isCurrent(item, now)) || isHeld()) return;
      items.current = items.current.filter((item) => isCurrent(item, now));
      dispatch({ type: 'keep', items: items.current });
    }

    function hear(all: GameEvent[]) {
      const now = store.getState();
      const events = sinceSale(all);
      if (events.length < all.length) reset();
      else learnNames(names, now);
      const reason = lastRejection(events);
      if (reason) dispatch({ type: 'rejected', reason });

      const news = newsFrom(events, now, names);
      const called = events.some(({ type }) => type === 'meetingCalled') ? meetingCard(now) : null;
      if (news.length === 0 && !called) return;
      items.current = [...items.current, ...news];
      const cards = [...(called ? [called] : []), ...cardsOf(news)].slice(0, MOST_CARDS);
      saidUntil = now.tick + SHOWN_TICKS;
      dispatch({ type: 'news', items: items.current, said: cards.map(({ text }) => text).join(' ') });
    }

    const stops = [store.subscribe(follow), store.onEvents(hear)];
    return () => stops.forEach((stop) => stop());
  }, [store, isHeld]);

  const go = useCallback((kind: Card['kind']) => {
    const now = store.getState();
    const place = visibleCards(now, items.current, Infinity).find((card) => card.kind === kind)?.place;
    items.current = afterVisit(items.current, kind);
    letGo();
    dispatch({ type: 'keep', items: items.current });
    if (!place) return;
    if ('window' in place) return openWindow(place.window);
    if ('building' in place) {
      const building = now.buildings.find(({ id }) => id === place.building);
      if (!building) return;
      focusOn(lotById(now, building.lotId).tile);
      return openBuilding(building.id);
    }
    const { origin } = now.town.districts[place.district]!;
    focusOn({ x: origin.x + TOWN.districtTiles / 2, y: origin.y + TOWN.districtTiles / 2 });
    // The map takes no focus, and this notice is about to go.
    document.getElementById(COMPUTER_BUTTON)?.focus();
  }, [store, focusOn, openBuilding, openWindow, letGo]);

  const { rejection } = model;
  const quiet = state.phase !== 'running' || state.meeting !== null;
  const cards = quiet ? [] : visibleCards(state, model.items, rejection ? MOST_CARDS - 1 : MOST_CARDS);
  const side = useFreeSide(isHeld, cards.length > 0 || rejection !== null);
  return (
    <>
      <ul ref={list} onPointerEnter={onPointerEnter} className={`alerts ${side}${state.phase === 'choosingShop' ? ' high' : ''}`} aria-label={t('ui.alert.label')}>
        {rejection && <Rejection key={rejection.count} reason={rejection.reason} onEnd={() => dispatch({ type: 'read' })} />}
        {cards.map(({ kind, text, place }) => <Notice key={kind} kind={kind} text={text} onGo={place && go} />)}
      </ul>
      <div className="alerts-said" aria-live="polite">
        <p>{!quiet && model.said}</p>
        <p>{rejection && t(`ui.reject.${rejection.reason}`)}</p>
      </div>
    </>
  );
}
