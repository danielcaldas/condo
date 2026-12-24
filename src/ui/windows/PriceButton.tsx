import { useRef } from 'react';
import { formatMoney, t } from '../../copy/index.ts';
import { Button } from '../clay/index.ts';
import { canAct, useGameAccess, useGameValue } from '../game.tsx';

/**
 * A button that spends money. Under its text it says the price, how much is missing, or why there is
 * nothing to buy (`closed`). The same button stays in place in all of them, so the focus does too.
 * The game answers a tick later: a second click before that would buy what is not on the screen yet.
 */
export function PriceButton({ text, about, cents, price = formatMoney(cents), closed, onClick }: {
  text: string;
  /** What or whom it is for, for those who only hear the button. */
  about: string;
  cents: number; price?: string; closed?: string | undefined; onClick(): void;
}) {
  const { store } = useGameAccess();
  const clicked = useRef(-1);
  const possible = useGameValue(canAct);
  const missing = useGameValue((state) => Math.max(0, cents - state.cashCents));
  const refusal = closed ?? (missing > 0 ? t('ui.workers.missing', { amount: formatMoney(missing) }) : undefined);
  const detail = refusal ?? price;

  function click() {
    if (clicked.current === store.getVersion()) return;
    clicked.current = store.getVersion();
    onClick();
  }

  return (
    <Button
      small tone="primary" disabled={!possible || refusal !== undefined} label={`${text}, ${about}: ${detail}`}
      title={possible ? refusal : t('ui.cannotActNow')} onClick={click}
    >
      <span className="price-button">{text}<small>{detail}</small></span>
    </Button>
  );
}
