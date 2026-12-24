import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { makeWorker } from '../../testing/make.ts';
import { renderUi } from '../testing/render.tsx';

it('hires only whom the company can pay for a week', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.candidates = state.candidates.slice(0, 1);
    Object.assign(state.candidates[0]!, { id: 'ana', stars: { office: 1, cleaning: 1, maintenance: 0 } });
    // The wage is 60 + 2 x 30 euros.
    state.cashCents = 11_999;
  });
  const hire = within(await game.open('ui.jobs.title')).getByRole('button', { name: /^Contratar/ });
  await game.user.click(hire);
  expect(game.store.sent).toEqual([]);
  game.change((state) => { state.cashCents = 12_000; });
  await game.user.click(hire);
  expect(game.store.sent).toEqual([{ type: 'hire', candidateId: 'ana' }]);
});

it('shows a face that stays the same once hired', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.candidates = state.candidates.slice(0, 1);
    state.candidates[0]!.nameIndex = 17;
    state.workers = [makeWorker({ nameIndex: 17 })];
  });
  // Pictures are decoration with no role, so look for the drawing itself.
  const face = (row: HTMLElement) => row.querySelector('svg')!.outerHTML;
  const candidate = within(await game.open('ui.jobs.title')).getByRole('listitem');
  const worker = within(await game.open('ui.workers.title')).getByRole('listitem');
  expect(face(worker)).toBe(face(candidate));
  game.change((state) => { state.workers[0]!.nameIndex = 18; });
  expect(face(worker)).not.toBe(face(candidate));
});
