import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { SHOPS, VEHICLES } from '../../config/balance.ts';
import type { Id } from '../../contracts/types.ts';
import { formatMoney, nameAt, t } from '../../copy/index.ts';
import { districtNames } from '../../copy/names.ts';
import { nextShopCents } from '../../rules/money.ts';
import { Button, ConfirmDialog, EmptyState, List, ListRow } from '../clay/index.ts';
import { formatNumber } from '../clay/number.ts';
import { canAct, useGame, useGameAccess } from '../game.tsx';
import { type Choice, shopChoices } from './shops.choices.ts';
import { placedLots } from './shops.town.ts';
import type { WindowDef } from './types.ts';
import './shops.css';

function ChoiceRow({ choice, number, now, cost, short, possible, onBuy }: {
  choice: Choice; number: number; now: number; cost: number; short: number; possible: boolean; onBuy(): void;
}) {
  const { focusOn } = useGameAccess();
  const name = t('ui.shops.lot', { number, district: nameAt(districtNames, choice.district) });
  const id = useId();
  const whyId = useId();
  const why = !possible ? t('ui.cannotActNow') : short > 0 ? t('ui.shops.short', { amount: formatMoney(short) }) : null;
  const { closer, seconds, tile } = choice;
  return (
    <li className="shops-choice" aria-labelledby={id} onPointerEnter={() => focusOn(tile)}>
      <div>
        <strong id={id}>{name}</strong>
        <span>{t('ui.shops.walk', { now: formatNumber(now, 1), next: formatNumber(seconds, 1) })}</span>
        <span>
          {closer === 0 ? t('ui.shops.noCloser')
            : closer === 1 ? t('ui.shops.closerOne') : t('ui.shops.closer', { count: closer })}
        </span>
        {why && <span id={whyId} className="shops-short">{why}</span>}
      </div>
      <div className="shops-choice-buttons" onFocus={() => focusOn(tile)}>
        <Button small icon="pin" label={t('ui.proposals.show', { name })} onClick={() => focusOn(tile)}>
          {t('ui.building.show')}
        </Button>
        <Button
          small tone="primary" disabled={!possible || short > 0} label={t('ui.shops.openLot', { number })}
          describedBy={why ? whyId : undefined} onClick={onBuy}
        >
          {t('ui.shops.open')}
        </Button>
      </div>
    </li>
  );
}

/** The next shop: its price, and on request a few lots to put it on, also marked on the map. */
function NextShop({ owned, cash, possible }: { owned: number; cash: number; possible: boolean }) {
  const { store, send, highlightLots } = useGameAccess();
  const [open, setOpen] = useState<ReturnType<typeof shopChoices> | null>(null);
  const [asking, setAsking] = useState<Choice | null>(null);
  const section = useRef<HTMLElement>(null);
  const cost = nextShopCents(owned);
  const short = Math.max(0, cost - cash);
  const ids = useMemo(() => open?.choices.map(({ lotId }) => lotId) ?? [], [open]);

  useEffect(() => {
    if (!ids.length) return undefined;
    highlightLots(ids);
    return () => highlightLots([]);
  }, [ids, highlightLots]);

  // Bought: the choice was for that shop, not the one after.
  useEffect(() => {
    // The lots go away: the keyboard stays here if it was on one of them.
    if (section.current?.contains(document.activeElement)) section.current.focus({ preventScroll: true });
    setOpen(null);
    setAsking(null);
  }, [owned]);

  return (
    <section ref={section} tabIndex={-1} className="shops-next">
      <p>{t('ui.shops.next', { price: formatMoney(cost) })}</p>
      {short > 0 && <p className="shops-short">{t('ui.shops.short', { amount: formatMoney(short) })}</p>}
      <Button
        small icon="shops" onClick={() => setOpen(open ? null : shopChoices(store.getState()))}
      >
        {t(open ? 'ui.shops.stop' : 'ui.shops.choose')}
      </Button>
      {open && (open.choices.length ? (
        <ul aria-label={t('ui.shops.choices')}>
          {open.choices.map((choice, i) => (
            <ChoiceRow
              key={choice.lotId} choice={choice} number={i + 1} now={open.now} cost={cost} short={short}
              possible={possible} onBuy={() => setAsking(choice)}
            />
          ))}
        </ul>
      ) : <p>{t('ui.shops.noLots')}</p>)}
      {asking && (
        <ConfirmDialog
          title={t('ui.shops.question', { district: nameAt(districtNames, asking.district) })}
          confirm={t('ui.shops.confirm')} onCancel={() => setAsking(null)}
          onConfirm={() => { setAsking(null); send({ type: 'buyShop', lotId: asking.lotId }); }}
        >
          <p>{t('ui.shops.questionDetail', { price: formatMoney(cost), rent: formatMoney(SHOPS.weeklyRentCents) })}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

/** Extra speed from the first `level` steps, in percent. */
const bonus = (level: number) =>
  Math.round(VEHICLES.levels.slice(0, level).reduce((sum, step) => sum + step.speedBonus, 0) * 100);

function Vehicles({ level, cash, possible }: { level: number; cash: number; possible: boolean }) {
  const { send } = useGameAccess();
  const [asking, setAsking] = useState(false);
  const step = VEHICLES.levels[level];
  const short = step ? Math.max(0, step.costCents - cash) : 0;
  const topId = useId();
  const shortId = useId();
  const stoppedId = useId();
  const why = [!step && topId, short > 0 && shortId, !possible && stoppedId].filter(Boolean).join(' ') || undefined;
  return (
    <section className="shops-vehicles">
      <h3>{t('ui.shops.vehicles')}</h3>
      <p><strong>{t('ui.shops.level', { level, max: VEHICLES.levels.length })}</strong></p>
      <p>{level ? t('ui.shops.speed', { percent: bonus(level) }) : t('ui.shops.baseSpeed')}</p>
      <p id={step ? undefined : topId}>
        {step ? t('ui.shops.nextSpeed', { percent: bonus(level + 1), price: formatMoney(step.costCents) })
          : t('ui.shops.topLevel')}
      </p>
      {short > 0 && <p id={shortId} className="shops-short">{t('ui.shops.short', { amount: formatMoney(short) })}</p>}
      {/* Stays at the top level too, so that the keyboard keeps its place. */}
      <Button small tone="primary" disabled={!possible || !step || short > 0} describedBy={why} onClick={() => setAsking(true)}>
        {t('ui.shops.upgrade')}
      </Button>
      {!possible && <p id={stoppedId} className="shops-short">{t('ui.cannotActNow')}</p>}
      {asking && step && (
        <ConfirmDialog
          title={t('ui.shops.upgradeQuestion')} confirm={t('ui.shops.upgradeConfirm')} onCancel={() => setAsking(false)}
          onConfirm={() => { setAsking(false); send({ type: 'upgradeVehicles' }); }}
        >
          <p>{t('ui.shops.upgradeDetail', { price: formatMoney(step.costCents), percent: bonus(level + 1) })}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function Content() {
  const state = useGame();
  const { shops: owned, town, seed } = state;
  const { focusOn } = useGameAccess();
  const { districts } = town;
  const lots = useMemo(() => placedLots(town), [districts, districts.length]);
  if (!owned.length) {
    return <EmptyState icon="shops" title={t('ui.shops.empty')}>{t('ui.shops.emptyDetail')}</EmptyState>;
  }
  const possible = canAct(state);
  return (
    <>
      {!possible && <p className="shops-short">{t('ui.cannotActNow')}</p>}
      <List label={t('ui.shops.title')}>
        {owned.map(({ id, lotId }: { id: Id; lotId: Id }, i) => {
          const { lot, district } = lots.get(lotId)!;
          return (
            <ListRow
              key={id} icon="shops" title={t('ui.shops.number', { number: i + 1 })}
              detail={nameAt(districtNames, district)} onSelect={() => focusOn(lot.tile)}
            />
          );
        })}
      </List>
      <p className="clay-note">{t('ui.shops.rent', { amount: formatMoney(SHOPS.weeklyRentCents) })}</p>
      {/* A new town, after a sale, starts the choice again. */}
      <NextShop key={seed} owned={owned.length} cash={state.cashCents} possible={possible} />
      <Vehicles level={state.vehicleLevel} cash={state.cashCents} possible={possible} />
    </>
  );
}

export const shops: WindowDef = {
  id: 'shops', title: 'ui.shops.title', icon: 'shops', roof: 'terracotta',
  width: 440, height: 600, start: { x: 0.8, y: 0.1 }, Content,
};
