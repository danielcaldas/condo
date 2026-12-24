import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { makeWorker } from '../../testing/make.ts';
import { renderUi } from '../testing/render.tsx';

it('says who is on the team, what they can do and who is missing', async () => {
  const game = renderUi();
  const team = await game.open('ui.workers.title');
  expect(team).toHaveTextContent(t('ui.workers.empty'));
  game.change((state) => {
    state.workers.push(makeWorker({ nameIndex: 1, stars: { office: 3, cleaning: 0, maintenance: 1 }, absentToday: true }));
  });
  const row = within(team).getByRole('listitem');
  expect(row).toHaveTextContent(peopleNames[1]!);
  expect(row).toHaveTextContent(t('ui.workers.absent'));
  expect(within(row).getAllByRole('img').map((stars) => stars.getAttribute('aria-label')))
    .toEqual([3, 0, 1].map((value) => t('ui.stars', { value, max: 3 })));
});
