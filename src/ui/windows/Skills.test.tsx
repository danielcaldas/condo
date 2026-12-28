import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { readHelp } from '../testing/help.ts';
import { renderUi } from '../testing/render.tsx';

it('explains the stars beside the head of the team list, and Escape then closes the window', async () => {
  const road = straightRoad();
  road.worker(0);
  const game = renderUi({ start: road.state });
  const team = await game.open('ui.workers.title');
  await readHelp(game.user, team, t('help.stars.about'), t('help.stars'));
  // Beside the names of the departments, which screen readers are not told, and not inside.
  const button = within(team).getByRole('button', { name: t('help.about', { about: t('help.stars.about') }) });
  expect(button.closest('[aria-hidden]')).toBeNull();
  expect(button.nextElementSibling).toHaveClass('skills-head');
  await game.user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});
