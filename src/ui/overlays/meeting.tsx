/** The owners' meeting, full screen from the moment it opens until its result is read. */
import { useEffect, useEffectEvent, useRef } from 'react';
import { MEETING, REPUTATION } from '../../config/balance.ts';
import type { Complaint, MeetingResponse, OwnerId } from '../../contracts/types.ts';
import { type CopyKey, t } from '../../copy/index.ts';
import { ownerNames } from '../../copy/names.ts';
import { Badge, Button } from '../clay/index.ts';
import { useGameAccess } from '../game.tsx';
import { type Mood, OwnerPortrait } from '../pictures/index.ts';
import { Hall } from './Hall.tsx';
import { Scene } from './Scene.tsx';
import { useCountdown } from './useCountdown.ts';
import { type Ended, type MeetingView, neededFor, type Reply, type Room as RoomState } from './useMeeting.ts';
import './meeting.css';

/** In the order of the number keys. */
const ANSWERS: readonly MeetingResponse[] = ['apologise', 'evidence', 'promise', 'blame'];
const LANDED_SECONDS = 3;
/** The clock of the game runs behind the result, so it cannot stay for long. */
const RESULT_SECONDS = 8;
const HURRY_AT = 4;
/** Whoever was typing a price when the meeting opened has not answered yet. */
const TYPING_MS = 1500;

function moodAfter(points: number): Mood {
  if (points === 0) return 'calm';
  return points > 0 ? 'pleased' : 'cross';
}

/** With a real minus sign. */
const signed = (points: number): string => (points < 0 ? `\u2212${-points}` : String(points));

function pointsText(points: number): string {
  return t(Math.abs(points) === 1 ? 'ui.meeting.point' : 'ui.meeting.points', { points: points > 0 ? `+${points}` : signed(points) });
}

function complaintText({ owner, kind, issue }: Complaint): string {
  // Neither of the two ever makes anyone angry.
  if (kind === 'proposal' || kind === 'meeting') return '';
  return t(`ui.meeting.${owner}.${kind === 'issue' ? issue ?? 'brokenGlass' : kind}`);
}

const reactionText = (owner: OwnerId, reply: Reply): string => t(`ui.meeting.${owner}.${reply}`);

function statusKey({ kind, resolved }: Complaint): CopyKey {
  // Its task goes away when it is missed, which does not mean that anyone came.
  if (kind === 'inspection') return 'ui.meeting.missedInspection';
  return resolved ? 'ui.meeting.resolved' : 'ui.meeting.open';
}

function Clock({ running, onEnd }: { running: boolean; onEnd(): void }) {
  const { held } = useGameAccess();
  const left = useCountdown(MEETING.answerSeconds, running && !held, onEnd);
  return (
    <div className={left <= HURRY_AT ? 'meeting-clock hurry' : 'meeting-clock'}>
      {/* A timer is not read out by itself, only when asked for. */}
      <p role="timer"><strong>{left}</strong> {t(left === 1 ? 'ui.meeting.second' : 'ui.meeting.seconds')}</p>
      <div className="meeting-beads" aria-hidden="true">
        {Array.from({ length: MEETING.answerSeconds }, (_, i) => <span key={i} className={i < left ? '' : 'gone'} />)}
      </div>
      <b>{left <= HURRY_AT && t('ui.meeting.hurry')}</b>
    </div>
  );
}

/** Only waits. */
function Wait({ seconds, onEnd }: { seconds: number; onEnd(): void }) {
  const { held } = useGameAccess();
  useCountdown(seconds, !held, onEnd);
  return null;
}

function Seats({ room }: { room: RoomState }) {
  return (
    <ol className="meeting-seats">
      {room.complaints.map(({ owner }, i) => {
        const points = room.points[i] ?? null;
        const speaking = i === room.shown;
        const mood = points === null ? (speaking ? 'grumpy' : 'calm') : moodAfter(points);
        return (
          <li key={owner} className={speaking ? 'speaking' : ''}>
            <OwnerPortrait owner={owner} size={speaking ? 250 : 116} mood={mood} />
            <div className="meeting-plate">
              <strong>{ownerNames[owner]}</strong>
              <span>{points === null ? t(speaking ? 'ui.meeting.speaking' : 'ui.meeting.waiting') : pointsText(points)}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Room({ room, answer, next }: { room: RoomState } & Pick<MeetingView, 'answer' | 'next'>) {
  const { store, held } = useGameAccess();
  const speech = useRef<HTMLDivElement>(null);
  const { shown, landed, reply } = room;
  const complaint = room.complaints[shown]!;
  const { owner, resolved, taskId } = complaint;
  const count = room.complaints.length;
  const locked = reply !== null || landed;

  const days = MEETING.promiseDueDays;
  const anger = MEETING.brokenPromiseAnger;
  const promisedBefore = store.getState().promises.some((promise) => promise.taskId === taskId);
  const details: Record<MeetingResponse, string> = {
    apologise: t('ui.meeting.apologise.detail'),
    evidence: t(resolved ? 'ui.meeting.evidence.detail' : 'ui.meeting.evidence.unavailable'),
    promise: resolved ? t('ui.meeting.promise.inspect', { days, anger })
      : promisedBefore && !landed && reply === null ? t('ui.meeting.promise.again')
        : t('ui.meeting.promise.fix', { days, anger }),
    blame: t('ui.meeting.blame.detail'),
  };
  /** It could only cost a point, and nobody would press it on purpose. */
  const unavailable = (response: MeetingResponse) => response === 'evidence' && !resolved;

  // Reads each complaint out. Pressing Enter once more by mistake does nothing there.
  useEffect(() => speech.current?.focus(), [shown]);

  const openedAt = useRef<number | null>(null);
  useEffect(() => { openedAt.current ??= performance.now(); }, []);
  const stillTyping = () => room.opener instanceof HTMLInputElement && performance.now() - openedAt.current! < TYPING_MS;

  const onKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || held || stillTyping()) return;
    const response = /^[1-4]$/.test(event.key) ? ANSWERS[Number(event.key) - 1]! : null;
    if (response && !unavailable(response)) answer(response);
  });
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => onKey(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  return (
    <Scene className="meeting" label="meeting-title" opener={room.opener}>
      <header className="meeting-head">
        <div>
          <h2 id="meeting-title">{t('ui.meeting.title')}</h2>
          <p>{room.building}</p>
        </div>
        <p className="meeting-tally">
          <strong>{t('ui.meeting.complaint', { number: shown + 1, count })}</strong>
          <span>{t('ui.meeting.tally', { score: signed(room.score), needed: neededFor(count) })}</span>
        </p>
      </header>

      <div className="meeting-hall">
        <Hall />
        <Seats room={room} />
        <div className="meeting-talk">
          <div ref={speech} className="meeting-speech" tabIndex={-1} role="group" aria-labelledby="meeting-who meeting-hint meeting-words meeting-status">
            <strong id="meeting-who">{ownerNames[owner]}</strong>
            <span id="meeting-hint">{t(`ui.meeting.hint.${owner}`)}</span>
            <p id="meeting-words">{complaintText(complaint)}</p>
            <div id="meeting-status"><Badge tone={resolved ? 'neutral' : 'warning'}>{t(statusKey(complaint))}</Badge></div>
          </div>
          <div role="status" className="meeting-reaction">
            {landed && reply && (
              <p className={moodAfter(room.points[shown]!)}>{reactionText(owner, reply)} <strong>{pointsText(room.points[shown]!)}</strong></p>
            )}
          </div>
        </div>
      </div>

      <div className="meeting-table">
        {/* Each takes the place of the other, so the next complaint gets a new clock. */}
        {landed
          ? <Wait seconds={LANDED_SECONDS} onEnd={next} />
          : <Clock running={!locked} onEnd={() => answer('timeout')} />}
        <ul aria-label={t('ui.meeting.answers')}>
          {ANSWERS.map((response, i) => (
            <li key={response}>
              <button
                type="button" className={reply === response ? 'meeting-answer chosen' : 'meeting-answer'}
                aria-disabled={locked || unavailable(response)} aria-labelledby={`meeting-${response}-name`} aria-describedby={`meeting-${response}`}
                onClick={() => { if (!unavailable(response)) answer(response); }}
              >
                <kbd aria-hidden="true">{i + 1}</kbd>
                <strong id={`meeting-${response}-name`}>{t(`ui.meeting.${response}`)}</strong>
                <span id={`meeting-${response}`}>{details[response]}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Scene>
  );
}

function Result({ ended, onClose }: { ended: Ended; onClose(): void }) {
  const { won, score, building, complaints, promised, last } = ended;
  const { held } = useGameAccess();
  const seconds = useCountdown(RESULT_SECONDS, !held, onClose);
  return (
    <Scene className="meeting-result" label="meeting-result-title" describedBy="meeting-result-text" onEscape={onClose}>
      <div className={won ? 'meeting-card won' : 'meeting-card lost'}>
        <div id="meeting-result-text">
          {last && (
            <div className="meeting-last">
              <OwnerPortrait owner={last.owner} size={120} mood={moodAfter(last.points)} />
              <p>
                <strong>{ownerNames[last.owner]}</strong> {reactionText(last.owner, last.reply)}{' '}
                <strong>{pointsText(last.points)}</strong>
              </p>
            </div>
          )}
          <h2 id="meeting-result-title">{t(won ? 'ui.meeting.won' : 'ui.meeting.lost')}</h2>
          <p className="meeting-score">
            {complaints === 0 ? t('ui.meeting.noComplaints') : t('ui.meeting.score', { score: signed(score), needed: neededFor(complaints) })}
          </p>
          <p>
            {won ? t('ui.meeting.won.detail', { building, anger: MEETING.angerAfterWin })
              : t('ui.meeting.lost.detail', { building, reputation: REPUTATION.lossPerLostBuilding })}
          </p>
          {won && promised && <p>{t('ui.meeting.promised', { days: MEETING.promiseDueDays })}</p>}
        </div>
        <Button tone="primary" onClick={onClose}>{t('ui.meeting.goOn')}</Button>
        <p className="meeting-closing">{t('ui.meeting.clockRuns', { seconds })}</p>
      </div>
    </Scene>
  );
}

export function Meeting({ room, ended, answer, next, close }: MeetingView) {
  if (room) return <Room key={room.key} room={room} answer={answer} next={next} />;
  return ended && <Result ended={ended} onClose={close} />;
}
