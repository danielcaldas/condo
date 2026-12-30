/** What the page itself has to say, in the same clay as the windows. */
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { t } from '../copy/index.ts';
import { Button, ClayRoot, ConfirmDialog, Dialog } from '../ui/clay/index.ts';
import { AWAY_MINUTES } from './away.ts';
import type { SaveProblem } from './saves.ts';

/** Instead of the game. It takes the focus, so a screen reader reads it. */
function FullPage({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  const id = useId();
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <ClayRoot>
      <main ref={box} className="app-page" tabIndex={-1} aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
        <h1 id={`${id}-title`}>{title}</h1>
        <p id={`${id}-text`}>{detail}</p>
        <div className="app-page-buttons">{children}</div>
      </main>
    </ClayRoot>
  );
}

export function BrokenSave({ problem, onNewGame }: { problem: SaveProblem; onNewGame(): void }) {
  return (
    <FullPage title={t('app.broken.title')} detail={t(`app.broken.${problem}`)}>
      <Button tone="primary" onClick={onNewGame}>{t('app.broken.newGame')}</Button>
    </FullPage>
  );
}

/** The same game may crash in the same place every time, so reloading cannot be the only way out. */
export function Crashed({ onNewGame }: { onNewGame(): void }) {
  const [asking, setAsking] = useState(false);
  return (
    <FullPage title={t('app.crash.title')} detail={t('app.crash.detail')}>
      <Button onClick={() => setAsking(true)}>{t('app.crash.newGame')}</Button>
      <Button tone="primary" onClick={() => window.location.reload()}>{t('app.crash.reload')}</Button>
      {asking && (
        <ConfirmDialog
          title={t('app.crash.question')} confirm={t('app.crash.confirm')} danger
          onConfirm={onNewGame} onCancel={() => setAsking(false)}
        >
          <p>{t('app.crash.questionDetail')}</p>
        </ConfirmDialog>
      )}
    </FullPage>
  );
}

/** Covers everything until the town is there. */
export function Opening() {
  return (
    <ClayRoot>
      <main className="app-page app-opening">
        <h1>{t('common.title')}</h1>
        <p role="status">{t('app.loading')}</p>
        <div className="app-dots" aria-hidden="true"><i /><i /><i /></div>
      </main>
    </ClayRoot>
  );
}

/** Over everything, for a player who is back. Either answer goes on with the game; Escape changes nothing else. */
export function WelcomeBack({ onAnswer }: { onAnswer(pauses: boolean): void }) {
  const id = useId();
  return (
    <ClayRoot>
      <Dialog role="alertdialog" className="app-away" title={t('app.away.title')} describedBy={id} onClose={() => onAnswer(true)}>
        <p id={id}>{t('app.away.detail', { minutes: AWAY_MINUTES })}</p>
        <div className="clay-actions">
          <Button tone="primary" onClick={() => onAnswer(true)}>{t('app.away.pause')}</Button>
          <Button onClick={() => onAnswer(false)}>{t('app.away.goOn')}</Button>
        </div>
      </Dialog>
    </ClayRoot>
  );
}

/** Goes where the interface keeps a row for it. It stays until it is answered and never takes the focus. */
export function Notice({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <section className="app-notice" role="alert">
      <p><strong>{title}.</strong> {detail}</p>
      <div className="app-notice-buttons">{children}</div>
    </section>
  );
}
