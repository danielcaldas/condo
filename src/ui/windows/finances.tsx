import { SHOPS } from '../../config/balance.ts';
import { t } from '../../copy/index.ts';
import { weeklyWageCents } from '../../rules/money.ts';
import { Money } from '../clay/index.ts';
import { useGame } from '../game.tsx';
import type { WindowDef } from './types.ts';
import './finances.css';

function Content() {
  const { buildings, workers, shops } = useGame();
  const fees = buildings.reduce((sum, { weeklyFeeCents }) => sum + weeklyFeeCents, 0);
  const wages = workers.reduce((sum, worker) => sum + weeklyWageCents(worker), 0);
  const rent = shops.length * SHOPS.weeklyRentCents;
  return (
    <>
      <div className="clay-facts">
        <span>{t('ui.finances.fees')}</span><Money cents={fees} />
        <span>{t('ui.finances.wages')}</span><Money cents={-wages} />
        <span>{t('ui.finances.rent')}</span><Money cents={-rent} />
        <strong>{t('ui.finances.total')}</strong><strong><Money cents={fees - wages - rent} /></strong>
      </div>
      <p className="clay-note">{t('ui.finances.note')}</p>
    </>
  );
}

export const finances: WindowDef = {
  id: 'finances', title: 'ui.finances.title', icon: 'finances', roof: 'green',
  width: 420, height: 520, start: { x: 0.5, y: 0.1 }, Content,
};
