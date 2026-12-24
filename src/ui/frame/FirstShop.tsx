import { useEffect, useMemo } from 'react';
import { SHOPS, TOWN, TRAVEL } from '../../config/balance.ts';
import type { District, GameState, Lot, Tile } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { roadDistance } from '../../town/roads.ts';
import { Icon } from '../clay/index.ts';
import { formatNumber } from '../clay/number.ts';
import { useGameAccess, useGameValue } from '../game.tsx';

interface Choice { lot: Lot; toFirst: number; toOthers: number }

/** How long the walks from each lot take. Nothing changes until the choice is made, so once is enough. */
function choicesOf(state: GameState): Choice[] {
  const { town, buildings } = state;
  const lots = town.districts[0]!.lots;
  const homes = lots.filter(({ kind }) => kind === 'building');
  const first = homes.find(({ id }) => id === buildings[0]?.lotId);
  const seconds = (from: Lot, to: Lot) => roadDistance(town, from.access, to.access) / TRAVEL.tilesPerSecond;
  return lots.filter(({ kind }) => kind === 'shop').slice(0, SHOPS.firstShopChoices).map((lot) => ({
    lot,
    toFirst: first ? seconds(lot, first) : 0,
    toOthers: homes.reduce((sum, home) => sum + seconds(lot, home), 0) / homes.length,
  }));
}

/** The district seen from the same corner as the big map. */
function Sketch({ district, lot, first }: { district: District; lot: Lot; first: Lot | undefined }) {
  const at = ({ x, y }: Tile) => ({ x: x - district.origin.x, y: y - district.origin.y });
  const size = TOWN.districtTiles;
  const flat = (tile: Tile) => ({ x: at(tile).x - at(tile).y + size, y: (at(tile).x + at(tile).y + 1) / 2 });
  const pin = flat(lot.tile);
  const home = first && flat(first.tile);
  return (
    // With room for a pin in the furthest corners.
    <svg className="sketch" viewBox={`-5 -15 ${2 * size + 10} ${size + 17}`} aria-hidden="true">
      <g transform={`matrix(1 .5 -1 .5 ${size} 0)`}>
        <rect className="sketch-side" x="1" y="1" width={size} height={size} rx="2" />
        <rect className="sketch-lawn" width={size} height={size} rx="2" />
        {district.roads.map((road) => (
          <rect key={`${road.x},${road.y}`} className="sketch-road" {...at(road)} width="1.05" height="1.05" />
        ))}
      </g>
      {home && <circle className="sketch-first" cx={home.x} cy={home.y} r="2.4" />}
      <path className="sketch-pin" d={`M${pin.x} ${pin.y}q-5.5-6-5.5-10a5.5 5.5 0 0 1 11 0q0 4-5.5 10z`} />
      <circle className="sketch-eye" cx={pin.x} cy={pin.y - 10} r="2" />
    </svg>
  );
}

function Prompt() {
  const { store, send, focusOn, highlightLots } = useGameAccess();
  const { town: { districts: [district] }, buildings } = store.getState();
  const first = district!.lots.find(({ id }) => id === buildings[0]?.lotId);
  const choices = useMemo(() => choicesOf(store.getState()), [store]);

  useEffect(() => {
    highlightLots(choices.map(({ lot }) => lot.id));
    return () => highlightLots([]);
    // Again when highlightLots changes: the map loads after the interface.
  }, [choices, highlightLots]);

  return (
    <section className="first-shop" aria-labelledby="first-shop-title">
      <div className="first-shop-text">
        <h2 id="first-shop-title">{t('ui.firstShop.title')}</h2>
        <p>{t('ui.firstShop.intro')}</p>
      </div>
      <ul>
        {choices.map(({ lot, toFirst, toOthers }, i) => (
          <li key={lot.id}>
            <button
              type="button" className="lot" aria-labelledby={`${lot.id}-name`} aria-describedby={`${lot.id}-times`}
              onPointerEnter={() => focusOn(lot.tile)} onFocus={() => focusOn(lot.tile)}
              onClick={() => send({ type: 'chooseFirstShop', lotId: lot.id })}
            >
              <Sketch district={district!} lot={lot} first={first} />
              <strong id={`${lot.id}-name`}>{t('ui.firstShop.lot', { number: i + 1 })}</strong>
              <span id={`${lot.id}-times`} className="lot-times">
                <span>{t('ui.firstShop.toFirst')} <b>{t('ui.firstShop.seconds', { seconds: formatNumber(toFirst, 1) })}</b></span>
                <span>{t('ui.firstShop.toOthers')} <b>{t('ui.firstShop.seconds', { seconds: formatNumber(toOthers, 1) })}</b></span>
              </span>
              <span className="lot-choose"><Icon name="shops" size={22} />{t('ui.firstShop.choose')}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FirstShop() {
  // A new town, after selling the company, needs a new set of choices.
  const seed = useGameValue((state) => state.seed);
  return <Prompt key={seed} />;
}
