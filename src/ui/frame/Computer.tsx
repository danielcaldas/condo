import { useId } from 'react';
import { t } from '../../copy/index.ts';
import { Icon } from '../clay/index.ts';
import { useGameAccess, useGameValue } from '../game.tsx';
import { windows } from '../windows/index.ts';
import type { WindowDef, WindowId } from '../windows/types.ts';
import { COMPUTER_BUTTON } from './useDesk.ts';

const NONE = () => 0;

function Program({ def, open }: { def: WindowDef; open: boolean }) {
  const { openWindow } = useGameAccess();
  const count = useGameValue(def.count ?? NONE);
  const id = useId();
  return (
    <li>
      <button
        type="button" className={open ? 'program open' : 'program'} data-program={def.id}
        aria-pressed={open} aria-describedby={count ? id : undefined} onClick={() => openWindow(def.id)}
      >
        <Icon name={def.icon} size={42} />
        {t(def.title)}
      </button>
      {count > 0 && <span id={id} className="program-count">{count > 999 ? '999+' : count}</span>}
    </li>
  );
}

/** The computer on the desk, and its programs once it is switched on. */
export function Computer({ on, onToggle, open }: { on: boolean; onToggle(): void; open: readonly WindowId[] }) {
  return (
    <div className="computer">
      <button
        type="button" id={COMPUTER_BUTTON} className="computer-button"
        aria-expanded={on} aria-controls="programs" onClick={onToggle}
      >
        <Icon name="computer" size={58} />
        {t('ui.computer')}
      </button>
      {on && (
        <nav id="programs" className="programs" aria-label={t('ui.programs')}>
          <ul>
            {windows.filter(({ id }) => id !== 'building').map((def) => (
              <Program key={def.id} def={def} open={open.includes(def.id)} />
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
