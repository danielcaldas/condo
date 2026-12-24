import { formatMoney, t } from '../../copy/index.ts';
import { Button } from '../clay/index.ts';
import { canAct, useGameValue } from '../game.tsx';
import { useOneClick } from './useOneClick.ts';

/**
 * A button that spends money. Under its text it says the price, how much is missing, or why there is
 * nothing to buy (`closed`). The same button stays in place in all of them, so the focus does too.
 */
export function PriceButton({ text, about, cents, price = formatMoney(cents), closed, onClick }: {
  text: string;
  /** What or whom it is for, for those who only hear the button. */
  about: string;
  cents: number; price?: string; closed?: string | undefined; onClick(): void;
}) {
  const once = useOneClick();
  const possible = useGameValue(canAct);
  const missing = useGameValue((state) => Math.max(0, cents - state.cashCents));
  const refusal = closed ?? (missing > 0 ? t('ui.workers.missing', { amount: formatMoney(missing) }) : undefined);
  const detail = refusal ?? price;

  return (
    <Button
      small tone="primary" disabled={!possible || refusal !== undefined} label={`${text}, ${about}: ${detail}`}
      title={possible ? refusal : t('ui.cannotActNow')} onClick={() => once(onClick)}
    >
      <span className="price-button">{text}<small>{detail}</small></span>
    </Button>
  );
}
