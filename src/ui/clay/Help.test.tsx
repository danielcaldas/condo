import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { t } from '../../copy/index.ts';
import { ClayRoot, Dialog, Help } from './index.ts';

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

it('follows its button when something scrolls or the screen changes size, and stops listening once closed', async () => {
  const { user, button, tip, done } = show();
  let box = new DOMRect(400, 500, 24, 24);
  vi.spyOn(button, 'getBoundingClientRect').mockImplementation(() => box);
  const added = vi.spyOn(window, 'addEventListener');
  const removed = vi.spyOn(window, 'removeEventListener');
  await user.tab();
  expect(tip()).toHaveStyle({ left: '412px', top: '492px' });
  box = new DOMRect(400, 300, 24, 24);
  // A scroll does not bubble: it must be caught on the way down.
  act(() => { button.parentElement!.dispatchEvent(new Event('scroll')); });
  expect(tip()).toHaveStyle({ top: '292px' });
  box = new DOMRect(300, 300, 24, 24);
  act(() => { window.dispatchEvent(new Event('resize')); });
  expect(tip()).toHaveStyle({ left: '312px' });
  await user.keyboard('{Escape}');
  for (const kind of ['scroll', 'resize']) {
    const [, listener] = added.mock.calls.find(([type]) => type === kind)!;
    expect(removed.mock.calls.some(([type, other]) => type === kind && other === listener)).toBe(true);
  }
  vi.restoreAllMocks();
  done();
});

it('closes alone on Escape in front of a dialog, which the next Escape closes', async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(<ClayRoot><Dialog title="Xis" onClose={onClose}><Help about="Xis" text="Porque sim." /></Dialog></ClayRoot>);
  // A dialog starts on its first button, which opens the bubble.
  expect(screen.getByRole('tooltip')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  await user.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledTimes(1);
});
