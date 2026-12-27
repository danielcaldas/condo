import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { REPUTATION, TIME } from '../../config/balance.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { FAST_TIMES, whyNotFast } from '../../engine/forward.ts';
import { dayOf, isWeekend, weekdayOf } from '../../rules/time.ts';
import { Button, Help, Icon, Money, ProgressBar } from '../clay/index.ts';
import { weekdayLetter, weekdayName } from '../format.ts';
import { useGameAccess, useGameValue } from '../game.tsx';

/** The day bar moves once a real second. */
const DAY_STEPS = TIME.secondsPerDay;
/** The first letter of the button. */
const FAST_KEY = 'a';

function Cash() {
  const cents = useGameValue((state) => state.cashCents);
  // `change` adds up what happened until its label has faded; `count` restarts the label.
  const [shown, setShown] = useState({ cents, change: 0, count: 0 });
  if (shown.cents !== cents) {
    setShown({ cents, change: shown.change + cents - shown.cents, count: shown.count + 1 });
  }
  const { change, count } = shown;
  return (
    <section className="plaque cash" aria-label={t('ui.cash')}>
      <Icon name="coin" size={40} />
      <Money cents={cents} />
      {change !== 0 && (
        <span
          key={count} className={change > 0 ? 'cash-change up' : 'cash-change down'}
          onAnimationEnd={() => setShown((now) => ({ ...now, change: 0 }))}
        >
          {change > 0 && '+'}{formatMoney(change)}
        </span>
      )}
    </section>
  );
}

function Calendar() {
  const day = useGameValue((state) => dayOf(state.tick));
  const step = useGameValue((state) =>
    Math.floor((state.tick % TIME.ticksPerDay) * DAY_STEPS / TIME.ticksPerDay));
  const today = weekdayOf(day);
  return (
    <section className="plaque calendar" aria-label={t('ui.calendar')}>
      <div className="calendar-text">
        <strong>{t('common.day', { day: day + 1 })}</strong>
        <span>{weekdayName(day)}, {t('ui.week', { week: Math.floor(day / TIME.daysPerWeek) + 1 })}</span>
      </div>
      <div className="calendar-days">
        <div className="beads" aria-hidden="true">
          {Array.from({ length: TIME.daysPerWeek }, (_, i) => (
            <span
              key={i}
              className={`bead${i < today ? ' past' : ''}${i === today ? ' today' : ''}${isWeekend(i) ? ' weekend' : ''}`}
            >
              {weekdayLetter(i)}
            </span>
          ))}
        </div>
        <ProgressBar label={t('ui.dayProgress')} value={step} max={DAY_STEPS} tone="warning" />
      </div>
    </section>
  );
}

function Reputation() {
  const reputation = useGameValue((state) => Math.floor(state.reputation));
  return (
    <section className="plaque reputation" aria-label={t('ui.reputation')}>
      <Icon name="medal" size={40} />
      <div>
        <span>
          {t('ui.reputation')} <Help about={t('ui.reputation')} text={t('help.reputation', { loss: REPUTATION.lossPerLostBuilding })} />
          <strong>{reputation}</strong>
        </span>
        <ProgressBar label={t('ui.reputation')} value={reputation} />
      </div>
    </section>
  );
}

function PauseButton() {
  const { send } = useGameAccess();
  const paused = useGameValue((state) => state.paused);
  const possible = useGameValue((state) => state.phase === 'running' && (state.paused || !state.meeting));
  return (
    <Button
      icon={paused ? 'play' : 'pause'} tone={paused ? 'primary' : 'normal'} disabled={!possible}
      onClick={() => send({ type: 'setPaused', paused: !paused })}
    >
      {paused ? t('ui.resume') : t('ui.pause')}
    </Button>
  );
}

/** Always says in words how things are: how fast it goes, or what the player has to see to first. */
function FastButton() {
  const { store, subscribe } = useGameAccess();
  const fast = useSyncExternalStore(subscribe, store.isFast);
  const why = useGameValue(whyNotFast);
  const toggle = () => store.setFast(!store.isFast());

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key.toLowerCase() !== FAST_KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLInputElement || document.querySelector('[aria-modal=true]')) return;
    toggle();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  return (
    <Button
      icon="fast" tone={fast ? 'primary' : 'normal'} pressed={fast} disabled={why !== null}
      label={t('ui.fast')} describedBy="fast-detail" shortcut={FAST_KEY.toUpperCase()} onClick={toggle}
    >
      <span className="fast-words">
        {t('ui.fast')}
        <small id="fast-detail">{why ? t(`ui.fast.${why}`) : t(fast ? 'ui.fast.on' : 'ui.fast.ready', { times: FAST_TIMES })}</small>
      </span>
      <kbd>{FAST_KEY.toUpperCase()}</kbd>
    </Button>
  );
}

/** Next to the button that ends the pause, where no window starts. */
function PauseSign() {
  const { store, subscribe } = useGameAccess();
  const paused = useGameValue((state) => state.paused);
  const fast = useSyncExternalStore(subscribe, store.isFast);
  return (
    <div role="status" className="pause-status">
      {paused && (
        <div className="pause-sign">
          <strong>{t('ui.paused')}</strong>
          <span>{t('ui.pausedDetail')}</span>
        </div>
      )}
      {fast && <span className="fast-said">{t('ui.fast.on')}</span>}
    </div>
  );
}

export function TopBar() {
  const paused = useGameValue((state) => state.paused);
  const seed = useGameValue((state) => state.seed);
  return (
    <header className="top-bar">
      <div><Cash key={seed} /><Reputation /></div>
      <Calendar />
      <div className="pace">
        {/* While paused the sign needs its place, and says why nothing goes any faster. */}
        {!paused && <FastButton />}
        <div className="pause"><PauseSign /><PauseButton /></div>
      </div>
    </header>
  );
}

/** Drains the colour from the town. Clicks go through to the map. */
export function PauseDim() {
  return useGameValue((state) => state.paused) && <div className="pause-dim" />;
}
