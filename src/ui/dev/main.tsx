/**
 * The interface on its own: run `npm run dev` and open /src/ui/dev/index.html. Options in the address:
 * ?start=new|early|busy|huge, &speed=0|1|4|20, &bare hides the buttons, &sheet shows every component, &pictures the faces and buildings, &background=<image address>.
 */
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Id } from '../../contracts/types.ts';
import { GameUi } from '../index.ts';
import { createFakeStore, type FakeStore, type Start } from '../testing/fakeStore.ts';
import { Pictures, Sheet } from './Sheet.tsx';

const options = new URLSearchParams(location.search);
const store = createFakeStore((options.get('start') ?? 'early') as Start);
const background = options.get('background');
if (background) document.body.style.backgroundImage = `url(${JSON.stringify(background)})`;

declare global { interface Window { store: FakeStore } }
/** For trying things from the console. */
window.store = store;

const focusOn = (tile: unknown) => console.info('focusOn', tile);
const highlightLots = (ids: Id[]) => console.info('highlightLots', ids);

function Workshop() {
  const [selected, setSelected] = useState<Id | null>(null);
  const [speed, setSpeed] = useState(Number(options.get('speed') ?? 1));

  useEffect(() => {
    // At speed 0 nothing runs, commands included.
    const timer = setInterval(() => store.tick(speed), 100);
    return () => clearInterval(timer);
  }, [speed]);

  if (options.has('sheet')) return <Sheet />;
  if (options.has('pictures')) return <Pictures />;
  return (
    <>
      <GameUi store={store} focusOn={focusOn} highlightLots={highlightLots} selectedBuildingId={selected} onSelectBuilding={setSelected} />
      {!options.has('bare') && (
        <div className="dev">
          {(['new', 'early', 'busy', 'huge'] as const).map((start) => (
            <button key={start} type="button" onClick={() => { setSelected(null); store.load(start); }}>{start}</button>
          ))}
          <select aria-label="Speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            {[0, 1, 4, 20].map((times) => <option key={times} value={times}>{times}x</option>)}
          </select>
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Workshop /></StrictMode>);
