import { within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { t } from '../../copy/index.ts';
import { renderUi } from '../testing/render.tsx';

it('sorts bills by deadline and starts the one that is picked', async () => {
  const game = renderUi({ start: 'busy' });
  game.change((state) => {
    state.tasks = state.tasks.filter(({ kind }) => kind === 'bill').slice(0, 2);
    Object.assign(state.tasks[0]!, { id: 'later', assignee: null, blockedBy: null, dueTick: state.tick + 900 });
    Object.assign(state.tasks[1]!, { id: 'sooner', assignee: null, blockedBy: null, dueTick: state.tick - 1 });
  });
  const inbox = await game.open('ui.inbox.title');
  const [first] = within(inbox).getAllByRole('listitem');
  expect(first).toHaveTextContent(t('ui.due.late'));
  await game.user.click(within(first!).getByRole('button'));
  expect(game.store.sent).toEqual([{ type: 'startTask', taskId: 'sooner' }]);
  await game.user.click(within(inbox).getByRole('tab', { name: /Emails/ }));
  expect(inbox).toHaveTextContent(t('ui.inbox.empty'));
});
