/** For the tests of the "?" buttons. */
import { act, screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { expect } from 'vitest';
import { t } from '../../copy/index.ts';

/** Reaches the "?" about `about` with the keyboard, reads it, and checks that Escape closes it and nothing else. */
export async function readHelp(
  user: ReturnType<typeof userEvent.setup>, inside: HTMLElement, about: string, text: string,
): Promise<void> {
  const button = within(inside).getByRole('button', { name: t('help.about', { about }) });
  act(() => button.focus());
  expect(screen.getByRole('tooltip')).toHaveTextContent(text);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(button).toBeInTheDocument();
  expect(button).toHaveFocus();
}
