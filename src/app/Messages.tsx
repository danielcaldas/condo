/** What the page itself has to say, in the same clay as the windows. */
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { t } from '../copy/index.ts';
import { Button, ClayRoot } from '../ui/clay/index.ts';
import type { SaveProblem } from './saves.ts';

/** Instead of the game. It takes the focus, so a screen reader reads it. */
function FullPage({ title, detail, button, onClick }: {
  title: string; detail: string; button: string; onClick(): void;
}) {
  const id = useId();
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <ClayRoot>
      <main ref={box} className="app-page" tabIndex={-1} aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
        <h1 id={`${id}-title`}>{title}</h1>
        <p id={`${id}-text`}>{detail}</p>
        <Button tone="primary" onClick={onClick}>{button}</Button>
      </main>
    </ClayRoot>
  );
}

export function BrokenSave({ problem, onNewGame }: { problem: SaveProblem; onNewGame(): void }) {
  return (
    <FullPage
      title={t('app.broken.title')} detail={t(`app.broken.${problem}`)}
      button={t('app.broken.newGame')} onClick={onNewGame}
    />
  );
}

export function Crashed() {
  return (
    <FullPage
      title={t('app.crash.title')} detail={t('app.crash.detail')}
      button={t('app.crash.reload')} onClick={() => window.location.reload()}
    />
  );
}

/** Over the game, under the top bar. It stays until it is answered and never takes the focus. */
export function Notice({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <section className="app-notice" role="alert">
      <div>
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      <div className="app-notice-buttons">{children}</div>
    </section>
  );
}
