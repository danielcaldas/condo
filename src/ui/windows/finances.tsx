import { formatMoney, t } from '../../copy/index.ts';
import { dayOf } from '../../rules/time.ts';
import { TIME } from '../../config/balance.ts';
import { Money } from '../clay/index.ts';
import { useGame } from '../game.tsx';
import { weekAhead } from './finances.week.ts';
import type { WindowDef } from './types.ts';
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

function Content() {
  const state = useGame();
  const { fees, commissions, wages, owed, planned, rent, profit, cashAfter } = weekAhead(state);
  const week = Math.floor(dayOf(state.tick) / TIME.daysPerWeek) + 1;
  const rows = [
    ['ui.finances.fees', fees], ['ui.finances.commissions', commissions], ['ui.finances.wages', -wages],
    ['ui.finances.weekend', -(owed + planned)], ['ui.finances.rent', -rent],
  ] as const;
  return (
    <>
      <h3>{t('ui.finances.week', { week })}</h3>
      <dl className="clay-facts">
        {rows.map(([key, cents]) => (
          <div key={key}><dt>{t(key)}</dt><dd><Money cents={cents} /></dd></div>
        ))}
        <div className="finances-sum"><dt>{t('ui.finances.result')}</dt><dd><Money cents={profit} /></dd></div>
        <div><dt>{t('ui.finances.cashNow')}</dt><dd><Money cents={state.cashCents} /></dd></div>
        <div className="finances-sum"><dt>{t('ui.finances.cashAfter')}</dt><dd><Money cents={cashAfter} /></dd></div>
      </dl>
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
    </>
  );
}

export const finances: WindowDef = {
  id: 'finances', title: 'ui.finances.title', icon: 'finances', roof: 'green',
  width: 440, height: 600, start: { x: 0.5, y: 0.1 }, Content,
};
