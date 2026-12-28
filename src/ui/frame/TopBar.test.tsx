import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { REPUTATION } from '../../config/balance.ts';
import { t } from '../../copy/index.ts';
import { readHelp } from '../testing/help.ts';
import { renderUi } from '../testing/render.tsx';

const loss = REPUTATION as { lossPerLostBuilding: number };

it('explains next to the reputation what it is for, with the loss that balance.ts has', async () => {
  const before = loss.lossPerLostBuilding;
  loss.lossPerLostBuilding = 22;
  const game = renderUi();
  const plaque = screen.getByRole('region', { name: t('ui.reputation') });
  await readHelp(game.user, plaque, t('ui.reputation'), t('help.reputation', { loss: 22 }));
  loss.lossPerLostBuilding = before;
  expect(t('help.reputation', { loss: 22 })).toContain('22');
});
