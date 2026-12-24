/**
 * The meeting as the player follows it, one step behind the engine: an answer takes a tick to land,
 * its effect is shown before the next complaint, and the engine has already closed the meeting when
 * the result is announced.
 */
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { MEETING } from '../../config/balance.ts';
import type { GameEvent } from '../../contracts/api.ts';
import type { Complaint, GameState, Id, MeetingResponse } from '../../contracts/types.ts';
import { buildingName } from '../format.ts';
import { useGameAccess } from '../game.tsx';

export type Reply = MeetingResponse | 'timeout';

export interface Room {
  /** Another one for every meeting. */
  key: string;
  buildingId: Id;
  building: string;
  complaints: Complaint[];
  /** The complaint on screen. */
  shown: number;
  score: number;
  /** What each answer was worth; null before it. */
  points: (number | null)[];
  /** On its way to the engine, or on screen as the answer to the complaint shown. */
  reply: Reply | null;
  landed: boolean;
  promised: boolean;
  /** The engine is done with it: only the result is missing. */
  over: boolean;
  /** What had the focus before. */
  opener: Element | null;
}

export interface Ended {
  won: boolean;
  score: number;
  building: string;
  /** Zero when nobody had anything to complain about. */
  complaints: number;
  promised: boolean;
  last: { owner: Complaint['owner']; reply: Reply; points: number } | null;
}

interface Model { room: Room | null; ended: Ended | null }

type Action =
  | { type: 'opened'; room: Room }
  | { type: 'moved'; current: number; score: number }
  | { type: 'gone' | 'refused' | 'next' | 'closed' }
  | { type: 'replied'; reply: Reply }
  | { type: 'ended'; event: Extract<GameEvent, { type: 'meetingEnded' }>; building: string };

/** The total that wins. */
export const neededFor = (complaints: number): number => complaints + MEETING.passMargin;

/** Counts only once the answer has landed: the engine may refuse it. */
const promisedBy = (room: Room): boolean => room.promised || room.reply === 'promise';

function reduce(model: Model, action: Action): Model {
  if (action.type === 'opened') return { room: action.room, ended: null };
  if (action.type === 'closed') return { ...model, ended: null };
  const { room } = model;
  if (action.type === 'ended') {
    const { won, score, buildingId } = action.event;
    if (room?.buildingId !== buildingId) {
      return { room: null, ended: { won, score, building: action.building, complaints: 0, promised: false, last: null } };
    }
    const { building, complaints, reply } = room;
    const last = reply && { owner: complaints.at(-1)!.owner, reply, points: score - room.score };
    return { room: null, ended: { won, score, building, complaints: complaints.length, promised: promisedBy(room), last } };
  }
  if (!room) return model;
  const change = (next: Partial<Room>): Model => ({ ...model, room: { ...room, ...next } });
  switch (action.type) {
    case 'replied': return change({ reply: action.reply });
    case 'refused': return room.landed ? model : change({ reply: null });
    case 'moved':
      if (action.current === room.shown + (room.landed ? 1 : 0)) return model;
      return change({ score: action.score, points: room.points.with(room.shown, action.score - room.score), landed: true, promised: promisedBy(room) });
    case 'next': return change({ shown: room.shown + 1, landed: false, reply: null });
    // The result comes with the same tick. Without it the game was replaced.
    case 'gone': return room.reply && !room.landed && !room.over ? change({ over: true }) : { ...model, room: null };
  }
}

function roomOf(state: GameState, opener: Element | null): Room | null {
  const { meeting } = state;
  if (!meeting || meeting.complaints.length === 0) return null;
  const { buildingId, complaints, current, score } = meeting;
  const building = state.buildings.find(({ id }) => id === buildingId);
  return {
    key: `${buildingId} ${state.tick} ${state.seed}`,
    buildingId,
    building: building ? buildingName(building) : '',
    complaints: complaints.map((complaint) => ({ ...complaint })),
    shown: current, score, points: complaints.map(() => null), reply: null, landed: false, promised: false, over: false, opener,
  };
}

export interface MeetingView extends Model {
  answer(reply: Reply): void;
  /** Goes from how an answer landed to the next complaint. */
  next(): void;
  close(): void;
}

export function useMeeting(): MeetingView {
  const { store, send } = useGameAccess();
  const [model, dispatch] = useReducer(reduce, null, () => ({ room: roomOf(store.getState(), null), ended: null }));
  /** The complaint already answered. Kept outside React, so a second click in the same instant sees it. */
  const answered = useRef<string | null>(null);

  useEffect(() => {
    let key = roomOf(store.getState(), null)?.key;

    function follow() {
      const state = store.getState();
      // Taken now: the windows become inert, and lose the focus, before React runs any effect here.
      const room = roomOf(state, document.activeElement);
      if (room && room.key !== key) dispatch({ type: 'opened', room });
      else if (room) dispatch({ type: 'moved', current: room.shown, score: room.score });
      else dispatch({ type: 'gone' });
      key = room?.key;
    }
    function hear(events: GameEvent[]) {
      for (const event of events) {
        if (event.type === 'meetingEnded') {
          const building = store.getState().buildings.find(({ id }) => id === event.buildingId);
          dispatch({ type: 'ended', event, building: building ? buildingName(building) : '' });
        } else if (event.type === 'commandRejected' && (event.command === 'answerComplaint' || event.command === 'meetingTimeout')) {
          answered.current = null;
          dispatch({ type: 'refused' });
        }
      }
    }
    const stops = [store.subscribe(follow), store.onEvents(hear)];
    return () => stops.forEach((stop) => stop());
  }, [store]);

  const { room } = model;
  function answer(reply: Reply) {
    if (!room) return;
    const complaint = `${room.key} ${room.shown}`;
    // It goes by what is on screen: the engine may be a step ahead, at a complaint nobody has seen.
    if (answered.current === complaint) return;
    answered.current = complaint;
    dispatch({ type: 'replied', reply });
    send(reply === 'timeout' ? { type: 'meetingTimeout' } : { type: 'answerComplaint', response: reply });
  }

  return {
    ...model,
    answer,
    next: useCallback(() => dispatch({ type: 'next' }), []),
    close: useCallback(() => dispatch({ type: 'closed' }), []),
  };
}
