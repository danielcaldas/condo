import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { t } from '../../copy/index.ts';
import { ClayRoot, Help } from './index.ts';

function show() {
  const user = userEvent.setup();
  // What the game does with Escape: close whatever is in front, unless somebody used the key.
  const closed = vi.fn();
  const listener = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) closed(); };
  document.addEventListener('keydown', listener);
  const view = render(<ClayRoot><Help about="Xis" text="Porque sim." /><button type="button">Outro</button></ClayRoot>);
  const button = screen.getByRole('button', { name: t('help.about', { about: 'Xis' }) });
  const tip = () => screen.queryByRole('tooltip');
  return { user, button, tip, closed, done: () => { document.removeEventListener('keydown', listener); view.unmount(); } };
}

it('is called after what it explains', () => {
  const { button, tip, done } = show();
  expect(button).toHaveAccessibleName(t('help.about', { about: 'Xis' }));
  expect(tip()).toBeNull();
  done();
});

it('opens on hover and closes when the pointer leaves', async () => {
  const { user, button, tip, done } = show();
  await user.hover(button);
  expect(tip()).toHaveTextContent('Porque sim.');
  expect(button).toHaveAccessibleDescription('Porque sim.');
  await user.unhover(button);
  expect(tip()).toBeNull();
  done();
});

it('opens on focus and closes on leaving it', async () => {
  const { user, button, tip, done } = show();
  await user.tab();
  expect(button).toHaveFocus();
  expect(tip()).toHaveTextContent('Porque sim.');
  await user.tab();
  expect(tip()).toBeNull();
  done();
});

it('stays open with a click right after the hover, also once the pointer has gone', async () => {
  const { user, button, tip, done } = show();
  await user.hover(button);
  await user.click(button);
  expect(tip()).toHaveTextContent('Porque sim.');
  await user.unhover(button);
  expect(tip()).toHaveTextContent('Porque sim.');
  await user.click(screen.getByRole('button', { name: 'Outro' }));
  expect(tip()).toBeNull();
  done();
});

it('keeps the focus open when the pointer only passes over', async () => {
  const { user, button, tip, done } = show();
  await user.tab();
  await user.hover(button);
  await user.unhover(button);
  expect(tip()).not.toBeNull();
  done();
});

it('closes on Escape and keeps the key to itself, only while open', async () => {
  const { user, button, tip, closed, done } = show();
  await user.tab();
  await user.keyboard('{Escape}');
  expect(tip()).toBeNull();
  expect(button).toHaveFocus();
  expect(closed).not.toHaveBeenCalled();
  await user.keyboard('{Escape}');
  expect(closed).toHaveBeenCalledTimes(1);
  // A click brings it back.
  await user.click(button);
  expect(tip()).not.toBeNull();
  done();
});

it('closes on Escape when only the pointer opened it', async () => {
  const { user, button, tip, closed, done } = show();
  await user.hover(button);
  await user.keyboard('{Escape}');
  expect(tip()).toBeNull();
  expect(closed).not.toHaveBeenCalled();
  done();
});
