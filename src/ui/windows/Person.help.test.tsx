import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { game as straightRoad } from '../../engine/core/fixture.ts';
import { readHelp } from '../testing/help.ts';
import { renderUi } from '../testing/render.tsx';

it('explains accuracy in a person\u2019s details', async () => {
  const road = straightRoad();
  road.worker(0, { nameIndex: 3 });
  const game = renderUi({ start: road.state });
  const team = await game.open('ui.workers.title');
  await game.user.click(within(team).getByRole('button', { name: new RegExp(nameAt(peopleNames, 3)) }));
  await readHelp(game.user, team, t('ui.workers.accuracy'), t('help.accuracy'));
  // Speed needs no explaining.
  expect(within(team).getAllByRole('button', { name: new RegExp(`^${t('help.about', { about: '' })}`) })).toHaveLength(1);
});
