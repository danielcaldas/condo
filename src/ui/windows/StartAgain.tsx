import { useState } from 'react';
import { t } from '../../copy/index.ts';
import { Button, ConfirmDialog, Money } from '../clay/index.ts';
import { useGameAccess, useGameValue } from '../game.tsx';
import './StartAgain.css';

/** What the player has now, and will not have any more. */
function Losses() {
  const counts = [
    ['ui.buildings.title', useGameValue((state) => state.buildings.length)],
    ['ui.workers.title', useGameValue((state) => state.workers.length)],
    ['ui.shops.title', useGameValue((state) => state.shops.length)],
    ['ui.reputation', useGameValue((state) => Math.floor(state.reputation))],
  ] as const;
  const cash = useGameValue((state) => state.cashCents);
  return (
    <div className="clay-facts start-again-losses">
      {counts.map(([name, count]) => [<span key={name}>{t(name)}</span>, <strong key={`${name} count`}>{count}</strong>])}
      <span>{t('ui.cash')}</span><Money cents={cash} />
    </div>
  );
}

/** Leaves this company for a new one, whatever state it is in. It is the app that does it, so the clock may stand still. */
export function StartAgain({ tone }: { tone: 'danger' | 'primary' }) {
  const { onNewGame } = useGameAccess();
  const running = useGameValue((state) => state.phase === 'running');
  const [asking, setAsking] = useState(false);
  // The end of the company has a screen of its own.
  if (asking && !running) setAsking(false);
  return (
    <>
      <Button small tone={tone} onClick={() => setAsking(true)}>{t('ui.startAgain')}</Button>
      {asking && (
        <ConfirmDialog
          danger title={t('ui.startAgain.question')} confirm={t('ui.startAgain.confirm')}
          onCancel={() => setAsking(false)}
          onConfirm={() => { setAsking(false); onNewGame(); }}
        >
          <p>{t('ui.startAgain.lose')}</p>
          <Losses />
          <p>{t('ui.startAgain.forGood')}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
