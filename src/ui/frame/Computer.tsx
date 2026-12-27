import { useId, useRef } from 'react';
import { t } from '../../copy/index.ts';
import { Icon, useKeptFocus } from '../clay/index.ts';
import { useGameAccess, useGameValue } from '../game.tsx';
import { windows } from '../windows/index.ts';
import type { WindowDef, WindowId } from '../windows/types.ts';
import { COMPUTER_BUTTON } from './useDesk.ts';
import './Computer.css';

const NONE = () => 0;

function Program({ def, open, front }: { def: WindowDef; open: boolean; front: boolean }) {
  const { openWindow } = useGameAccess();
  const count = useGameValue(def.count ?? NONE);
  const id = useId();
  return (
    <li className={front ? 'front' : undefined}>
      <button
        type="button" className={open ? 'program open' : 'program'} data-program={def.id}
        aria-pressed={open} aria-describedby={count ? id : undefined} onClick={() => openWindow(def.id)}
        aria-current={front || undefined}
      >
        <Icon name={def.icon} size={38} />
        <span>{def.Title ? <def.Title /> : t(def.title)}</span>
      </button>
      {count > 0 && <span id={id} className="program-count">{count > 999 ? '999+' : count}</span>}
    </li>
  );
}

/**
 * The building and the player have no program of their own: each is here while its window is open, at the end
 * and in the order of opening, so that the others stay in their place.
 */
const WHILE_OPEN: readonly WindowId[] = ['building', 'player'];
const programs = windows.filter(({ id }) => !WHILE_OPEN.includes(id));

/** The computer on the desk, and its programs once it is switched on, with what is open and what is in front. */
export function Computer({ on, onToggle, open, front }: {
  on: boolean; onToggle(): void; open: readonly WindowId[]; front: WindowId | undefined;
}) {
  const box = useRef<HTMLElement>(null);
  const kept = useKeptFocus(box, () => document.getElementById(COMPUTER_BUTTON));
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
        <nav ref={box} id="programs" className="programs" aria-label={t('ui.programs')} {...kept}>
          <ul>
            {[...programs, ...open.filter((id) => WHILE_OPEN.includes(id)).map((id) => windows.find((def) => def.id === id)!)].map((def) => (
              <Program key={def.id} def={def} open={open.includes(def.id)} front={def.id === front} />
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
