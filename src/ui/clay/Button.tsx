import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';

export interface ButtonProps {
  children: ReactNode;
  onClick(): void;
  tone?: 'normal' | 'primary' | 'danger';
  small?: boolean;
  icon?: IconName;
  disabled?: boolean;
  title?: string | undefined;
  /** Ids of the visible words that explain the button, above all why it cannot be used. */
  describedBy?: string | undefined;
  /** Only when the visible text is not enough on its own. */
  label?: string | undefined;
  /** For a button that stays down: whether it is. */
  pressed?: boolean;
  /** A key that does the same. Listening to it is not done here. */
  shortcut?: string;
}

/** Stays focusable while disabled, so the keyboard keeps its place and can say why. */
export function Button({ children, onClick, tone = 'normal', small, icon, disabled = false, title, label, describedBy, pressed, shortcut }: ButtonProps) {
  return (
    <button
      type="button"
      className={`clay-button ${tone}${small ? ' small' : ''}`}
      aria-disabled={disabled}
      aria-label={label}
      aria-describedby={describedBy}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
      title={title}
      // A key held down is one press, not many.
      onKeyDown={(event) => { if (event.repeat && event.key === 'Enter') event.preventDefault(); }}
      onClick={() => { if (!disabled) onClick(); }}
    >
      {icon && <Icon name={icon} size={small ? 18 : 22} />}
      {children}
    </button>
  );
}
