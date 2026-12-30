import { Fragment, useId, useState } from 'react';
import { SELLING } from '../../config/balance.ts';
import type { GameState } from '../../contracts/types.ts';
import { formatMoney, t } from '../../copy/index.ts';
import { saleOf } from '../../engine/business/ending.ts';
import { Button, ConfirmDialog, Money } from '../clay/index.ts';
import { canAct, useGame, useGameAccess } from '../game.tsx';
import { weekAhead, weekOf } from './finances.week.ts';
import { ProgressFile } from './ProgressFile.tsx';
import { StartAgain } from './StartAgain.tsx';
import type { WindowDef } from './types.ts';
import { WhenAway } from './WhenAway.tsx';
import './finances.css';

/** Bars from a zero line, with every amount written out: a handful of weeks needs no axis. */
function History({ profits }: { profits: readonly number[] }) {
  if (!profits.length) return <p className="clay-note">{t('ui.finances.noHistory')}</p>;
  const most = Math.max(1, ...profits.map(Math.abs));
  const losses = profits.some((profit) => profit < 0);
  const height = (cents: number) => ({ height: `${Math.max(0, cents) / most * 100}%` });
  return (
    <ul className="finances-chart" aria-label={t('ui.finances.history')}>
      {profits.map((profit, i) => {
        const ago = profits.length - i;
        return (
          <li key={ago}>
            <strong><Money cents={profit} /></strong>
            <span className="finances-gain" aria-hidden="true"><span style={height(profit)} /></span>
            {losses && <span className="finances-loss" aria-hidden="true"><span style={height(-profit)} /></span>}
            <span>{ago === 1 ? t('ui.finances.lastWeek') : t('ui.finances.weeksAgo', { count: ago })}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Sale({ state }: { state: GameState }) {
  const { send } = useGameAccess();
  const [asking, setAsking] = useState(false);
  const missing = Math.max(0, SELLING.minBuildings - state.buildings.length);
  const { valueCents, carriedCents } = saleOf(state);
  const missingId = useId();
  const stoppedId = useId();
  const possible = canAct(state);
  const why = [missing > 0 && missingId, !possible && stoppedId].filter(Boolean).join(' ') || undefined;
  // Something permanent is only asked when the player asks for it: the question never comes back by itself.
  if (asking && (missing > 0 || !possible)) setAsking(false);
  const numbers = (
    <div className="clay-facts">
      <span>{t('ui.finances.value')}</span><Money cents={valueCents} />
      <strong>{t('ui.finances.carried')}</strong><strong><Money cents={carriedCents} /></strong>
    </div>
  );
  return (
    <section className="finances-sale">
      <h3>{t('ui.finances.sell')}</h3>
      <p className="clay-note">
        {t('ui.finances.sellRule', { multiple: SELLING.profitMultiple, weeks: SELLING.averageWeeks })}
      </p>
      {missing > 0 ? (
        <p id={missingId}>{t(missing === 1 ? 'ui.finances.sellMissingOne' : 'ui.finances.sellMissing', { min: SELLING.minBuildings, count: missing })}</p>
      ) : numbers}
      <Button tone="danger" small disabled={missing > 0 || !possible} describedBy={why} onClick={() => setAsking(true)}>
        {t('ui.finances.sell')}
      </Button>
      {!possible && <p id={stoppedId} className="finances-stopped">{t('ui.cannotActNow')}</p>}
      {asking && (
        <ConfirmDialog
          danger title={t('ui.finances.sellQuestion')} confirm={t('ui.finances.sellConfirm')}
          onCancel={() => setAsking(false)}
          onConfirm={() => { setAsking(false); send({ type: 'sellCompany' }); }}
        >
          {numbers}
          <p>{t('ui.finances.sellLoses')}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function Content() {
  const state = useGame();
  const { fees, commissions, wages, owed, planned, rent, profit, cashAfter } = weekAhead(state);
  const week = weekOf(state.tick);
  const rows = [
    ['ui.finances.fees', fees], ['ui.finances.commissions', commissions], ['ui.finances.wages', -wages],
    ['ui.finances.weekend', -(owed + planned)], ['ui.finances.rent', -rent],
  ] as const;
  return (
    <>
      {!canAct(state) && <p className="finances-stopped">{t('ui.cannotActNow')}</p>}
      <h3>{t('ui.finances.week', { week })}</h3>
      <div className="clay-facts">
        {rows.map(([key, cents]) => (
          <Fragment key={key}><span>{t(key)}</span><Money cents={cents} /></Fragment>
        ))}
        <hr />
        <strong>{t('ui.finances.result')}</strong><strong><Money cents={profit} /></strong>
        <span>{t('ui.finances.cashNow')}</span><Money cents={state.cashCents} />
        <strong>{t('ui.finances.cashAfter')}</strong><strong><Money cents={cashAfter} /></strong>
      </div>
      {cashAfter < 0 && (
        <p className="finances-danger" role="alert">
          {t(state.workers.length ? 'ui.finances.danger' : 'ui.finances.dangerAlone')}
        </p>
      )}
      {owed + planned > 0 && (
        <p className="clay-note">{t('ui.finances.weekendDetail', { owed: formatMoney(owed), planned: formatMoney(planned) })}</p>
      )}
      <p className="clay-note">{t('ui.finances.estimate')}</p>
      <h3>{t('ui.finances.history')}</h3>
      <History profits={state.weeklyProfitCents} />
      <p className="clay-note">{t('ui.finances.investments')}</p>
      <Sale state={state} />
      <WhenAway />
      <ProgressFile />
      <section className="finances-again">
        <h3>{t('ui.startAgain')}</h3>
        <p className="clay-note">{t('ui.startAgain.rule')}</p>
        <StartAgain tone="danger" />
      </section>
    </>
  );
}

export const finances: WindowDef = {
  id: 'finances', title: 'ui.finances.title', icon: 'finances', roof: 'green',
  width: 440, height: 600, start: { x: 1, y: 0.1 }, Content,
};
