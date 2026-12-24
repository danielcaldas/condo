import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { PROPOSALS } from '../../config/balance.ts';
import type { GameState, Id, Proposal, ProposalLines, Size } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { districtNames, peopleNames } from '../../copy/names.ts';
import { totalOf, winChance } from '../../rules/money.ts';
import { dayOf, isOverdue } from '../../rules/time.ts';
import { Badge, Button, EmptyState, Money, NumberField, ProgressBar } from '../clay/index.ts';
import { formatNumber } from '../clay/number.ts';
import { dueText } from '../format.ts';
import { canAct, CommandButton, useGame, useGameAccess } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { differs, type Draft, draftsOf, LINES, typedLines } from './proposals.drafts.ts';
import { type PlacedLot, placedLots } from './shops.town.ts';
import type { WindowDef } from './types.ts';
import './proposals.css';

/** Words for a chance, from the best: the first whose floor it reaches. */
const WORDS = [
  [85, 'ui.proposals.chance.sure'], [60, 'ui.proposals.chance.likely'], [40, 'ui.proposals.chance.toss'],
  [15, 'ui.proposals.chance.unlikely'], [0, 'ui.proposals.chance.hopeless'],
] as const;

/** Props are plain, so prices travel as text: the four lines in order. */
const pack = (lines: ProposalLines) => LINES.map((line) => lines[line]).join();
function unpack(packed: string): ProposalLines {
  const [management, cleaning, maintenance, others] = packed.split(',').map(Number) as [number, number, number, number];
  return { management, cleaning, maintenance, others };
}

function Chance({ ratio, reputation }: { ratio: number; reputation: number }) {
  // Neither 0 nor 100: the client can always surprise.
  const percent = Math.max(1, Math.min(99, Math.round(winChance(ratio, reputation) * 100)));
  // Words and bar follow the number shown, so that two equal numbers never read differently.
  const words = t(WORDS.find(([floor]) => percent >= floor)![1]);
  return (
    <>
      <span aria-live="polite">{t('ui.proposals.chance', { percent, words })}</span>
      <ProgressBar label={words} value={percent} tone={percent >= 60 ? 'good' : percent >= 40 ? 'warning' : 'bad'} />
    </>
  );
}

interface Request {
  draftKey: string; id: Id; clientNameIndex: number; size: Size; features: string; district: number; x: number; y: number;
  due: string; late: boolean;
}

const RequestHead = memo(({ clientNameIndex, size, features, district, x, y, due, late, nameId }: Omit<Request, 'draftKey' | 'id'> & { nameId: string }) => {
  const { focusOn } = useGameAccess();
  const name = nameAt(peopleNames, clientNameIndex);
  const extras = features
    ? t('ui.proposals.features', { features: features.split(',').map((f) => t(`ui.proposals.feature.${f}` as 'ui.proposals.feature.pump')).join(', ') })
    : t('ui.proposals.noFeatures');
  return (
    <div className="proposals-head">
      <Portrait nameIndex={clientNameIndex} size={56} />
      <div>
        <strong id={nameId}>{name}</strong>
        <span>{t(`ui.size.${size}`)}. {extras}.</span>
        <span>{nameAt(districtNames, district)}</span>
      </div>
      <div className="proposals-where">
        {due && <Badge tone={late ? 'bad' : 'neutral'}>{due}</Badge>}
        <Button small icon="pin" label={t('ui.proposals.show', { name })} onClick={() => focusOn({ x, y })}>
          {t('ui.building.show')}
        </Button>
      </div>
    </div>
  );
});

const OpenProposal = memo(({ draftKey, id, lines, suggested, reputation, taskId, who, going, possible, ...head }: Request & {
  lines: string; suggested: string; reputation: number; taskId: Id | null; who: string | null; going: boolean;
  possible: boolean;
}) => {
  const { store, send } = useGameAccess();
  const nameId = useId();
  const card = useRef<HTMLLIElement>(null);
  const drafts = draftsOf(store);
  const [texts, setTexts] = useState<Draft['texts']>(() => drafts.get(draftKey)?.texts ?? {});
  const saved = unpack(lines);
  const base = unpack(suggested);
  const typed = typedLines(saved, texts);
  const dirty = differs(saved, texts);
  const name = nameAt(peopleNames, head.clientNameIndex);
  const label = (text: string) => `${text}: ${name}`;

  function keep(next: Draft['texts'], against = saved) {
    setTexts(next);
    if (Object.keys(next).length) {
      drafts.set(draftKey, { clientNameIndex: head.clientNameIndex, saved: against, texts: next });
    } else drafts.delete(draftKey);
  }

  // The game answers a tick later: once it has the price, the fields follow the game again.
  useEffect(() => {
    if (Object.keys(texts).length && !differs(unpack(lines), texts)) keep({});
  }, [lines]);

  const save = (prices: ProposalLines) => send({ type: 'setProposalPrice', proposalId: id, lines: prices });

  /** For a button that goes away once used: the keyboard stays on this request. */
  const stay = () => card.current?.focus();

  function saveTyped() {
    if (!typed) return;
    // Saving what the game already has would change nothing, and the draft would never clear.
    if (!dirty) return keep({});
    if (!possible) return;
    save(typed);
    // Noted as saved, so that it is not reported as lost if the proposal leaves before the next render.
    drafts.set(draftKey, { clientNameIndex: head.clientNameIndex, saved: typed, texts });
  }

  return (
    <li ref={card} tabIndex={-1} className="proposals-card" aria-labelledby={nameId}>
      <RequestHead {...head} nameId={nameId} />
      <div className="proposals-lines">
        {LINES.map((line) => (
          <label key={line} className="clay-field">
            <span>{t(`ui.proposals.line.${line}`)}</span>
            <span className="clay-field-box">
              <input
                inputMode="decimal" autoComplete="off" value={texts[line] ?? formatNumber(saved[line] / 100, 2)}
                aria-invalid={!typed}
                onChange={(event) => keep({ ...texts, [line]: event.target.value })}
                onBlur={() => { if (!differs(saved, texts)) keep({}); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveTyped();
                  if (event.key !== 'Escape' || !Object.keys(texts).length) return;
                  // The first Escape only drops the draft; the window stays.
                  event.preventDefault();
                  keep({});
                }}
              />
              <span className="clay-unit" aria-hidden="true">&euro;</span>
            </span>
          </label>
        ))}
      </div>
      {!typed && <p className="proposals-error" role="alert">{t('ui.proposals.invalid')}</p>}
      <div className="proposals-total">
        <span>{t('ui.proposals.total')}</span>
        <strong>{typed ? <Money cents={totalOf(typed)} /> : <>&ndash;</>}</strong>
        <span>{t('ui.proposals.suggested', { amount: formatMoney(totalOf(base)) })}</span>
        <Button
          small disabled={!possible || (!dirty && pack(base) === lines)} label={label(t('ui.proposals.useSuggested'))}
          onClick={() => { keep({}); save(base); }}
        >
          {t('ui.proposals.useSuggested')}
        </Button>
      </div>
      <div className="proposals-chance">
        {typed && <Chance ratio={totalOf(typed) / totalOf(base)} reputation={reputation} />}
      </div>
      {dirty && (
        <div className="proposals-draft">
          <Badge tone="warning">{t('ui.proposals.unsaved')}</Badge>
          <Button small tone="primary" disabled={!possible || !typed} label={label(t('ui.proposals.save'))} onClick={() => { saveTyped(); stay(); }}>
            {t('ui.proposals.save')}
          </Button>
          <Button small label={label(t('ui.proposals.discard'))} onClick={() => { keep({}); stay(); }}>{t('ui.proposals.discard')}</Button>
        </div>
      )}
      <div className="proposals-task">
        {who !== null ? (
          <strong>{t(going ? 'ui.proposals.going' : 'ui.proposals.preparing', { name: who })}</strong>
        ) : taskId !== null && (
          <span onClick={() => { if (!dirty && possible) stay(); }}>
            <CommandButton
              small tone="primary" icon="proposals" disabled={dirty} label={label(t('ui.proposals.prepare'))}
              command={{ type: 'startTask', taskId }}
            >
              {t('ui.proposals.prepare')}
            </CommandButton>
          </span>
        )}
        <span>
          {!dirty ? t('ui.proposals.canChange')
            : who === null ? t('ui.proposals.prepareFirst')
              : t('ui.proposals.sendsSaved', { amount: formatMoney(totalOf(saved)) })}
        </span>
      </div>
    </li>
  );
});

const SentProposal = memo(({ draftKey, lines, answer, onDismiss, unsent, ...head }: Request & {
  lines: string; answer: string; unsent: boolean; onDismiss(key: string): void;
}) => {
  const nameId = useId();
  const total = formatMoney(totalOf(unpack(lines)));
  return (
    <li className="proposals-card" aria-labelledby={nameId}>
      <RequestHead {...head} nameId={nameId} />
      <div className="proposals-total">
        <span>{t('ui.proposals.total')}</span>
        <strong><Money cents={totalOf(unpack(lines))} /></strong>
        <Badge>{answer}</Badge>
      </div>
      {unsent && (
        <div className="proposals-draft" role="alert">
          <p>{t('ui.proposals.sentWithout', { sent: total })}</p>
          <Button small onClick={() => onDismiss(draftKey)}>{t('ui.proposals.ok')}</Button>
        </div>
      )}
    </li>
  );
});

/** The percentage new proposals start at. */
function StartingPrice({ percent, possible }: { percent: number; possible: boolean }) {
  const { send } = useGameAccess();
  const { min, max } = PROPOSALS.autoPricePercent;
  return (
    <section className="proposals-auto">
      <h3>{t('ui.proposals.auto')}</h3>
      <NumberField
        label={t('ui.proposals.autoField')} value={percent} min={min} max={max} step={5} unit="%" disabled={!possible}
        onChange={(next) => send({ type: 'setAutoPrice', percent: next })}
      />
      <p className="clay-note">{t('ui.proposals.autoDetail')} {t('ui.proposals.autoLimits', { min, max })}</p>
    </section>
  );
}

/** Who has the office task of each proposal. */
function preparers(state: GameState) {
  const found = new Map<Id, { taskId: Id; who: string | null; going: boolean }>();
  for (const task of state.tasks) {
    if (task.kind !== 'proposal' || !task.proposalId) continue;
    const worker = state.workers.find(({ id }) => id === task.assignee);
    const actor = task.assignee === state.player.id ? state.player : worker;
    const who = worker ? nameAt(peopleNames, worker.nameIndex) : actor ? t('ui.proposals.you') : null;
    found.set(task.proposalId, { taskId: task.id, who, going: actor?.job?.phase === 'travel' });
  }
  return found;
}

function answerText(proposal: Proposal, tick: number): string {
  return t(dayOf(proposal.answerTick!) > dayOf(tick) ? 'ui.proposals.answerTomorrow' : 'ui.proposals.answerToday');
}

function Content() {
  const state = useGame();
  const { store } = useGameAccess();
  const [, setDismissed] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  const { districts } = state.town;
  const lots = useMemo(() => placedLots(state.town), [districts, districts.length]);
  const drafts = draftsOf(store);
  const possible = canAct(state);

  const dismiss = useMemo(() => (key: string) => {
    drafts.delete(key);
    content.current?.focus();
    setDismissed((count) => count + 1);
  }, [drafts]);

  const request = (proposal: Proposal) => {
    const { lot, district } = lots.get(proposal.lotId) as PlacedLot;
    const open = proposal.status === 'open';
    return {
      draftKey: `${state.seed}:${proposal.id}`, id: proposal.id, clientNameIndex: proposal.clientNameIndex,
      size: proposal.size, features: proposal.features.join(), district, x: lot.tile.x, y: lot.tile.y,
      due: open ? dueText({ dueTick: proposal.expiresTick }, state.tick) : '',
      late: open && isOverdue({ dueTick: proposal.expiresTick }, state.tick),
    };
  };

  // Deadlines and answers never move, so rows only leave: newcomers join at the end.
  const open = state.proposals.filter(({ status }) => status === 'open').sort((a, b) => a.expiresTick - b.expiresTick);
  const sent = state.proposals.filter(({ status }) => status === 'sent').sort((a, b) => a.answerTick! - b.answerTick!);
  const here = new Set(state.proposals.map(({ id }) => `${state.seed}:${id}`));
  const gone = [...drafts].filter(([key, draft]) =>
    key.startsWith(`${state.seed}:`) && !here.has(key) && differs(draft.saved, draft.texts));
  const who = preparers(state);

  return (
    <div ref={content} tabIndex={-1}>
      {!possible && <p className="proposals-stopped">{t('ui.cannotActNow')}</p>}
      {gone.map(([key, draft]) => (
        <div key={key} className="proposals-draft" role="alert">
          <p>{t('ui.proposals.gone', { name: nameAt(peopleNames, draft.clientNameIndex) })}</p>
          <Button small onClick={() => dismiss(key)}>{t('ui.proposals.ok')}</Button>
        </div>
      ))}
      {!state.proposals.length && (
        <EmptyState icon="proposals" title={t('ui.proposals.empty')}>{t('ui.proposals.emptyDetail')}</EmptyState>
      )}
      {open.length > 0 && (
        <>
          <h3>{t('ui.proposals.open')}</h3>
          <ul aria-label={t('ui.proposals.open')}>
            {open.map((proposal) => {
              const preparer = who.get(proposal.id);
              const props = request(proposal);
              return (
                <OpenProposal
                  key={props.draftKey} {...props} lines={pack(proposal.lines)} suggested={pack(proposal.suggested)}
                  reputation={state.reputation} taskId={preparer?.taskId ?? null} who={preparer?.who ?? null}
                  going={preparer?.going ?? false} possible={possible}
                />
              );
            })}
          </ul>
        </>
      )}
      {sent.length > 0 && (
        <>
          <h3>{t('ui.proposals.sent')}</h3>
          <ul aria-label={t('ui.proposals.sent')}>
            {sent.map((proposal) => {
              const props = request(proposal);
              const draft = drafts.get(props.draftKey);
              return (
                <SentProposal
                  key={props.draftKey} {...props} lines={pack(proposal.lines)} answer={answerText(proposal, state.tick)}
                  unsent={!!draft && differs(proposal.lines, draft.texts)} onDismiss={dismiss}
                />
              );
            })}
          </ul>
        </>
      )}
      <StartingPrice percent={state.autoPricePercent} possible={possible} />
    </div>
  );
}

export const proposals: WindowDef = {
  id: 'proposals', title: 'ui.proposals.title', icon: 'proposals', roof: 'plum',
  width: 560, height: 600, start: { x: 0.4, y: 0 }, Content,
  count: (state) => state.proposals.reduce((sum, { status }) => sum + Number(status === 'open'), 0),
};
