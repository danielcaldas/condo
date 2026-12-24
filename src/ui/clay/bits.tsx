/** The small pieces: badge, progress bar, stars, list, list row and empty state. */
import type { ReactNode } from 'react';
import { t } from '../../copy/index.ts';
import { Icon, type IconName } from './Icon.tsx';

export type Tone = 'neutral' | 'good' | 'warning' | 'bad';

/** Say what is wrong in the text as well: colour alone is not enough. */
export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return <span className={`clay-badge ${tone}`}>{children}</span>;
}

export function ProgressBar({ label, value, max = 100, tone = 'good' }: {
  label: string; value: number; max?: number; tone?: Tone;
}) {
  const share = Math.max(0, Math.min(1, value / max));
  return (
    <span
      className={`clay-progress ${tone}`} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}
    >
      <span style={{ transform: `translateX(${(share - 1) * 100}%)` }} />
    </span>
  );
}

export function Stars({ value, max = 3 }: { value: number; max?: number }) {
  return (
    <span className="clay-stars" role="img" aria-label={t('ui.stars', { value, max })}>
      {Array.from({ length: max }, (_, i) => <Icon key={i} name={i < value ? 'star' : 'starEmpty'} size={18} />)}
    </span>
  );
}

export function List({ label, children }: { label?: string; children: ReactNode }) {
  return <ul className="clay-list" aria-label={label}>{children}</ul>;
}

/** With `onSelect` the whole row is one button; what is in `end` stays separate. */
export function ListRow({ icon, picture, title, detail, end, onSelect }: {
  icon?: IconName;
  /** Instead of an icon: a portrait or a building. */
  picture?: ReactNode;
  title: string; detail?: ReactNode; end?: ReactNode; onSelect?: () => void;
}) {
  return (
    <li className={onSelect ? 'clay-row pickable' : 'clay-row'}>
      {picture ?? (icon && <Icon name={icon} size={34} />)}
      <div className="clay-row-text">
        {onSelect ? <button type="button" onClick={onSelect}>{title}</button> : <strong>{title}</strong>}
        {detail && <div className="clay-row-detail">{detail}</div>}
      </div>
      {end && <div className="clay-row-end">{end}</div>}
    </li>
  );
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="clay-empty">
      <Icon name={icon} size={72} />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
