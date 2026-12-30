/**
 * The interface on its own: run `npm run dev` and open /src/ui/dev/index.html. Options in the address:
 * ?start=new|early|busy|huge|meeting|calledOff|over|sold, &speed=0|1|4|20, &bare hides the buttons, &sheet shows every component, &pictures the faces and buildings, &background=<image address>.
 */
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Id } from '../../contracts/types.ts';
import type { ProgressFiles } from '../../contracts/view.ts';
import { GameUi } from '../index.ts';
import { makeMeeting } from '../../testing/samples.ts';
import { createFakeStore, type FakeStore, type Start } from '../testing/fakeStore.ts';
import { Pictures, Sheet } from './Sheet.tsx';

const options = new URLSearchParams(location.search);
const starts = ['new', 'early', 'busy', 'huge'] as const;
const store = createFakeStore();

const background = options.get('background');
if (background) document.body.style.backgroundImage = `url(${JSON.stringify(background)})`;

/** The moments that take long to reach. `calledOff` is a meeting without a complaint. */
const scenes = {
  meeting: () => store.load(makeMeeting()),
  calledOff() {
    store.load('busy');
    store.emit({ type: 'meetingEnded', buildingId: store.getState().buildings[0]!.id, won: true, score: 0 });
  },
  over() {
    store.load('busy');
    store.change((state) => Object.assign(state, { phase: 'gameOver', buildings: [], tasks: [], cashCents: -12_350, reputation: 20 }));
    store.emit({ type: 'gameOver' });
  },
  /** Through the real engine. */
  sold() {
    store.load('huge');
    store.send({ type: 'sellCompany' });
    store.tick();
  },
};
const names = [...starts, ...Object.keys(scenes)] as (Start | keyof typeof scenes)[];

function begin(name: (typeof names)[number]) {
  if (name in scenes) scenes[name as keyof typeof scenes]();
  else store.load(name as Start);
}

declare global { interface Window { store: FakeStore } }
/** For trying things from the console. */
window.store = store;

const focusOn = (tile: unknown) => console.info('focusOn', tile);
const highlightLots = (ids: Id[]) => console.info('highlightLots', ids);
/** No files in the workshop: the app is what reads and writes them. */
const progress: ProgressFiles = {
  exportGame: () => console.info('exportGame'),
  read: async () => ({ status: 'broken', problem: 'corrupt' }),
  open: () => false,
  whyNotOpen: () => null,
  previous: () => null,
};

function Workshop() {
  const [selected, setSelected] = useState<Id | null>(null);
  // After the interface has started to listen.
  useEffect(() => begin((options.get('start') ?? 'early') as Start), []);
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
      <GameUi store={store} focusOn={focusOn} progress={progress} highlightLots={highlightLots} selectedBuildingId={selected} onSelectBuilding={setSelected} onNewGame={() => store.load('new')} pausesAway setPausesAway={(pauses) => console.info('setPausesAway', pauses)} />
      {!options.has('bare') && (
        <div className="dev">
          {names.map((start) => (
            <button key={start} type="button" onClick={() => { setSelected(null); begin(start); }}>{start}</button>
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
