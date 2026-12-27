/**
 * Notices that jump to the place, in a row of their own over the computer, where no window goes (see desk.ts).
 * They come and go by themselves, never take the focus, and there are never more than three.
 */
import { memo, useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { TOWN } from '../../config/balance.ts';
import type { GameEvent, RejectReason } from '../../contracts/api.ts';
import { t } from '../../copy/index.ts';
import { lotById } from '../../engine/helpers.ts';
import { Icon } from '../clay/index.ts';
import { COMPUTER_BUTTON } from '../frame/useDesk.ts';
import { useGame, useGameAccess } from '../game.tsx';
import {
  afterVisit, type Card, cardsOf, ICONS, isCurrent, type Item, lastRejection, learnNames, meetingCard, MOST_CARDS, type Names,
  newsFrom, SHOWN_TICKS, sinceSale, slotsFor, URGENT, visibleCards,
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

function Rejection({ reason, slot, onEnd }: { reason: RejectReason; slot: number; onEnd(): void }) {
  useCountdown(REJECTION_SECONDS, true, onEnd);
  return <li style={{ gridColumn: slot }}><div className="alert rejection">{t(`ui.reject.${reason}`)}</div></li>;
}

const Notice = memo(({ kind, text, slot, onGo }: {
  kind: Card['kind']; text: string; slot: number; onGo: ((kind: Card['kind']) => void) | null;
}) => {
  const content = <><Icon name={ICONS[kind]} size={26} /><span>{text}</span></>;
  return (
    <li data-kind={kind} style={{ gridColumn: slot }}>
      {onGo ? <button type="button" className={URGENT.has(kind) ? 'alert urgent' : 'alert'} onClick={() => onGo(kind)}>{content}</button>
        : <div className="alert">{content}</div>}
    </li>
  );
});

/**
 * The notice under the pointer or the focus does not move, and nothing goes away. Following it lets go of
 * them, or they would stay after the player has gone.
 */
function useHold() {
  const list = useRef<HTMLUListElement>(null);
  const followed = useRef(false);
  return useMemo(() => {
    const held = () => {
      const on = [...list.current?.children ?? []].find((card) =>
        (!followed.current && card.matches(':hover')) || card.contains(document.activeElement)) as HTMLElement | undefined;
      return on ? { kind: on.dataset.kind!, slot: Number(on.style.gridColumn) } : null;
    };
    return {
      list,
      held,
      isHeld: () => held() !== null,
      letGo: () => { followed.current = true; },
      onPointerEnter: () => { followed.current = false; },
    };
  }, []);
}

export function Alerts() {
  const state = useGame();
  const { store, focusOn, openBuilding, openWindow, selectWorker } = useGameAccess();
  const [model, dispatch] = useReducer(reduce, NOTHING);
  /** The latest items, for the listeners. */
  const items = useRef<readonly Item[]>([]);
  const { list, held, isHeld, letGo, onPointerEnter } = useHold();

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
    if ('worker' in place) {
      selectWorker(place.worker);
      return openWindow('workers');
    }
    if ('building' in place) {
      const building = now.buildings.find(({ id }) => id === place.building);
      if (!building) return;
      focusOn(lotById(now, building.lotId).tile);
      return openBuilding(building.id);
    }
    const { origin } = now.town.districts[place.district]!;
    focusOn({ x: origin.x + TOWN.districtTiles / 2, y: origin.y + TOWN.districtTiles / 2 }, false);
    // The map takes no focus, and this notice is about to go.
    document.getElementById(COMPUTER_BUTTON)?.focus();
  }, [store, focusOn, openBuilding, openWindow, selectWorker, letGo]);

  const { rejection } = model;
  const quiet = state.phase !== 'running' || state.meeting !== null;
  // Read from the page each time: a card that appears or goes away under a still pointer sends no event.
  const on = held();
  const cards = quiet ? [] : visibleCards(state, model.items, rejection ? MOST_CARDS - 1 : MOST_CARDS, on?.kind);
  // The cards stay in the order of importance here, so that React never moves the one that has the focus.
  const slots = slotsFor([...(rejection ? ['rejection'] : []), ...cards.map(({ kind }) => kind)], on);
  const slotOf = new Map(cards.map(({ kind }, i) => [kind, slots.at(i - cards.length)!]));
  return (
    <>
      <ul ref={list} onPointerEnter={onPointerEnter} className={state.phase === 'choosingShop' ? 'alerts high' : 'alerts'} aria-label={t('ui.alert.label')}>
        {rejection && <Rejection key={rejection.count} reason={rejection.reason} slot={slots[0]!} onEnd={() => dispatch({ type: 'read' })} />}
        {cards.map(({ kind, text, place }) => <Notice key={kind} kind={kind} text={text} slot={slotOf.get(kind)!} onGo={place && go} />)}
      </ul>
      <div className="alerts-said" aria-live="polite">
        <p>{!quiet && model.said}</p>
        <p>{rejection && t(`ui.reject.${rejection.reason}`)}</p>
      </div>
    </>
  );
}
