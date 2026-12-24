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
  /** Only when the visible text is not enough on its own. */
  label?: string | undefined;
}

/** Stays focusable while disabled, so the keyboard keeps its place and the title can say why. */
export function Button({ children, onClick, tone = 'normal', small, icon, disabled = false, title, label }: ButtonProps) {
  return (
    <button
      type="button"
      className={`clay-button ${tone}${small ? ' small' : ''}`}
      aria-disabled={disabled}
      aria-label={label}
      title={title}
      onClick={() => { if (!disabled) onClick(); }}
    >
      {icon && <Icon name={icon} size={small ? 18 : 22} />}
      {children}
    </button>
  );
}
