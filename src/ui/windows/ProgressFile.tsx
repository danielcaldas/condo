/** The game in a file, to carry to another device, and the way back to the one it took the place of. */
import { type ChangeEvent, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { AppProgressFiles } from '../../app/progressFiles.ts';
import type { GameState } from '../../contracts/types.ts';
import type { OtherGame } from '../../contracts/view.ts';
import { type CopyKey, formatMoney, t } from '../../copy/index.ts';
import { Button, ConfirmDialog } from '../clay/index.ts';
import { useGame, useGameAccess } from '../game.tsx';
import { weekOf } from './finances.week.ts';
import './ProgressFile.css';

/** Another tab is heard of this way, also while the game stands still. The app heard it first. */
function onStorage(changed: () => void): () => void {
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
}

const ROWS: readonly [CopyKey, (state: GameState) => string | number][] = [
  ['player.progress.week', (state) => weekOf(state.tick)],
  ['ui.buildings.title', (state) => state.buildings.length],
  ['ui.workers.title', (state) => state.workers.length],
  ['ui.cash', (state) => formatMoney(state.cashCents)],
];

/** The game being played and the one that would take its place. */
function Compare({ other, name }: { other: GameState; name: CopyKey }) {
  const now = useGame();
  return (
    <table className="progress-compare">
      <thead>
        <tr><td /><th scope="col">{t('player.progress.now')}</th><th scope="col">{t(name)}</th></tr>
      </thead>
      <tbody>
        {ROWS.map(([key, value]) => (
          <tr key={key}><th scope="row">{t(key)}</th><td>{value(now)}</td><td>{value(other)}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export function ProgressFile() {
  const { progress } = useGameAccess();
  // More than the contract says: the app's files also know why nothing can be opened.
  const why = useSyncExternalStore(onStorage, () => (progress as Partial<AppProgressFiles>).whyNotOpen?.() ?? null);
  /** Read once and after opening: it is a whole game to parse, and this window draws with every step. */
  const [hasPrevious, setHasPrevious] = useState(() => progress.previous() !== null);
  const [asked, setAsked] = useState<{ game: OtherGame; back: boolean } | null>(null);
  const [said, setSaid] = useState<CopyKey | null>(null);
  const [reading, setReading] = useState(false);
  /** Counts what the player did here: a file that is read after something else was done asks nothing. */
  const latest = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const whyId = useId();
  if (asked && why) setAsked(null);

  /** Forgets the file being read, if any. Returns the number of what is being done now. */
  function moveOn(): number {
    setReading(false);
    latest.current += 1;
    return latest.current;
  }
  async function choose({ target }: ChangeEvent<HTMLInputElement>) {
    const file = target.files?.[0];
    // So that choosing the same file again is a change too.
    target.value = '';
    if (!file) return;
    const mine = moveOn();
    setSaid(null);
    setReading(true);
    const read = await progress.read(file);
    if (mine !== latest.current) return;
    setReading(false);
    if (read.status === 'broken') setSaid(`player.progress.${read.problem}`);
    // Never on top of another question: Enter would answer this one instead of the one being read.
    else if (!document.querySelector('[aria-modal=true]')) setAsked({ game: read.game, back: false });
  }
  function goBack() {
    moveOn();
    setSaid(null);
    const game = progress.previous();
    if (game) setAsked({ game, back: true });
    else setHasPrevious(false);
  }
  function open(game: OtherGame) {
    setAsked(null);
    setSaid(progress.open(game) ? 'player.progress.opened' : 'player.progress.failed');
    setHasPrevious(progress.previous() !== null);
  }

  const off = { disabled: why !== null, describedBy: why ? whyId : undefined };
  return (
    <section className="finances-progress">
      <h3>{t('player.progress.title')}</h3>
      <p className="clay-note">{t('player.progress.rule')}</p>
      <div className="progress-buttons">
        <Button small onClick={() => { moveOn(); progress.exportGame(); }}>{t('player.progress.export')}</Button>
        <Button small {...off} onClick={() => { moveOn(); input.current!.click(); }}>{t('player.progress.open')}</Button>
        {hasPrevious && <Button small {...off} onClick={goBack}>{t('player.progress.back')}</Button>}
      </div>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={choose} />
      {why && <p id={whyId} className="clay-note">{t(why === 'sample' ? 'player.progress.offSample' : 'player.progress.offOtherTab')}</p>}
      {reading && <p role="status">{t('player.progress.reading')}</p>}
      {said && (said === 'player.progress.opened'
        ? <p role="status">{t(said)}</p>
        : <p className="progress-problem" role="alert">{t(said)}</p>)}
      {asked && (
        <ConfirmDialog
          title={t(asked.back ? 'player.progress.askBack' : 'player.progress.askFile')}
          confirm={t(asked.back ? 'player.progress.confirmBack' : 'player.progress.confirmFile')}
          onCancel={() => setAsked(null)} onConfirm={() => open(asked.game)}
        >
          <Compare other={asked.game.state} name={asked.back ? 'player.progress.previous' : 'player.progress.file'} />
          <p>{t('player.progress.kept')}</p>
          {!asked.back && hasPrevious && <p>{t('player.progress.replaces')}</p>}
        </ConfirmDialog>
      )}
    </section>
  );
}
