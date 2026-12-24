import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { formatMoney, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { renderUi } from '../testing/render.tsx';

it('shows who asked, the total and whether it was sent', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.proposals = state.proposals.slice(0, 1);
    Object.assign(state.proposals[0]!, {
      clientNameIndex: 2, status: 'open', lines: { management: 5_000, cleaning: 3_000, maintenance: 2_000, others: 1_500 },
    });
  });
  const row = within(await game.open('ui.proposals.title')).getByRole('listitem');
  expect(row).toHaveTextContent(peopleNames[2]!);
  expect(row.textContent).toContain(formatMoney(11_500));
  expect(row).toHaveTextContent(t('ui.proposals.open'));
  game.change((state) => { state.proposals[0]!.status = 'sent'; });
  expect(row).toHaveTextContent(t('ui.proposals.sent'));
});
