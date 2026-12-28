/** What leaving a company does to what the player has learnt, said before it is done. */
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { renderUi } from '../testing/render.tsx';

it('tells before starting again that the skills go', async () => {
  const ui = renderUi();
  await ui.open('ui.finances.title');
  await ui.user.click(screen.getByRole('button', { name: t('ui.startAgain') }));
  expect(screen.getByRole('alertdialog')).toHaveTextContent('nem o que aprendeste');
});

it('tells before selling that the skills stay', async () => {
  const ui = renderUi({ start: 'busy' });
  await ui.open('ui.finances.title');
  await ui.user.click(screen.getByRole('button', { name: t('ui.finances.sell') }));
  expect(screen.getByRole('alertdialog')).toHaveTextContent('O que aprendeste fica contigo.');
});
