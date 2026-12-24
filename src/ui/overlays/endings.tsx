/** Game over and company sale. */
import { type ReactNode, useEffect, useState } from 'react';
import { formatMoney, t } from '../../copy/index.ts';
import { dayOf } from '../../rules/time.ts';
import { Button, Icon, type IconName, Money } from '../clay/index.ts';
import { useGameAccess, useGameValue } from '../game.tsx';
import { windows } from '../windows/index.ts';
import { Scene } from './Scene.tsx';
import './endings.css';

function Ending({ tone, icon, title, detail, facts, button, onGoOn }: {
  tone: 'over' | 'sold'; icon: IconName; title: string; detail: string;
  facts: readonly (readonly [string, ReactNode])[]; button: string; onGoOn(): void;
}) {
  return (
    <Scene className={`ending ${tone}`} label="ending-title" describedBy="ending-text">
      <div className="ending-card">
        <Icon name={icon} size={104} />
        <h2 id="ending-title">{title}</h2>
        <div id="ending-text">
          <p>{detail}</p>
          <dl>{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        </div>
        <Button tone="primary" onClick={onGoOn}>{button}</Button>
      </div>
    </Scene>
  );
}

function GameOver() {
  const { store, onNewGame } = useGameAccess();
  const closeWindows = useCloseWindows();
  // The clock has stopped for good, so reading once is enough.
  const { tick, cashCents, reputation } = store.getState();
  return (
    <Ending
      tone="over" icon="buildings" title={t('ui.ending.over')} detail={t('ui.ending.over.detail')}
      facts={[
        [t('ui.ending.over.lasted'), t('common.day', { day: dayOf(tick) + 1 })],
        [t('ui.cash'), <Money cents={cashCents} />],
        [t('ui.reputation'), Math.floor(reputation)],
      ]}
      button={t('ui.ending.over.newGame')}
      onGoOn={() => {
        closeWindows();
        onNewGame();
      }}
    />
  );
}

/** What is open is about the company that has just ended. */
function useCloseWindows() {
  const { closeWindow } = useGameAccess();
  return () => windows.forEach(({ id }) => closeWindow(id));
}

/** `held` while another full screen is still being read. */
export function Endings({ held }: { held: boolean }) {
  const { store } = useGameAccess();
  const closeWindows = useCloseWindows();
  const [sale, setSale] = useState<{ valueCents: number; carriedCents: number } | null>(null);
  const over = useGameValue((state) => state.phase === 'gameOver');

  useEffect(() => store.onEvents((events) => {
    for (const event of events) {
      if (event.type !== 'companySold') continue;
      // The state is already the new company, and all its cash is what was carried over.
      setSale({ valueCents: event.valueCents, carriedCents: store.getState().cashCents });
    }
  }), [store]);

  function goOn() {
    closeWindows();
    setSale(null);
  }

  if (held) return null;
  if (over) return <GameOver />;
  return sale && (
    <Ending
      tone="sold" icon="coin" title={t('ui.ending.sold')} detail={t('ui.ending.sold.detail')}
      facts={[
        [t('ui.ending.sold.value'), <Money cents={sale.valueCents} />],
        [t('ui.ending.sold.carried'), <Money cents={sale.carriedCents} />],
      ]}
      button={t('ui.ending.sold.goOn')} onGoOn={goOn}
    />
  );
}
