import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { districtNames } from '../../copy/names.ts';
import { nextShopCents } from '../../rules/money.ts';
import { EmptyState, List, ListRow } from '../clay/index.ts';
import { useGame, useGameAccess } from '../game.tsx';
import type { WindowDef } from './types.ts';
import './shops.css';

function Content() {
  const { shops: owned, town } = useGame();
  const { focusOn } = useGameAccess();
  if (!owned.length) {
    return <EmptyState icon="shops" title={t('ui.shops.empty')}>{t('ui.shops.emptyDetail')}</EmptyState>;
  }
  const lots = town.districts.flatMap(({ index, lots: inside }) => inside.map((lot) => ({ index, lot })));
  return (
    <>
      <List label={t('ui.shops.title')}>
        {owned.map(({ id, lotId }, i) => {
          const { index, lot } = lots.find((other) => other.lot.id === lotId)!;
          return (
            <ListRow
              key={id} icon="shops" title={t('ui.shops.number', { number: i + 1 })}
              detail={nameAt(districtNames, index)} onSelect={() => focusOn(lot.tile)}
            />
          );
        })}
      </List>
      <p className="clay-note">{t('ui.shops.next', { price: formatMoney(nextShopCents(owned.length)) })}</p>
    </>
  );
}

export const shops: WindowDef = {
  id: 'shops', title: 'ui.shops.title', icon: 'shops', roof: 'terracotta',
  width: 420, height: 520, start: { x: 0.8, y: 0.1 }, Content,
};
