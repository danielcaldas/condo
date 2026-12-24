// Development only: the real map on the 200-building sample, measured. Driven by measure.ts; to look at
// it yourself, run `npm run dev` and open /src/town/view/dev/speed.html, then `await speed.run('town')`
// in the console. ?sample=busy takes another sample.
import { type SampleName, makeSample } from '../../../testing/samples.ts';
import { createTownView } from '../view.ts';

export interface Measured {
  frames: number;
  /** Milliseconds of script in `render`: middle, slowest twentieth, slowest. */
  script: { median: number; p95: number; max: number };
  drawCalls: number;
  /** Milliseconds from one frame to the next. Only means something on a real GPU. */
  frameMs: number;
}
export type Place = 'town' | 'district' | 'street';

const host = document.querySelector<HTMLElement>('#map')!;
const state = makeSample((new URLSearchParams(location.search).get('sample') ?? 'huge') as SampleName);

let calls = 0;
for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
  const real = WebGL2RenderingContext.prototype[name] as (...values: unknown[]) => void;
  Object.assign(WebGL2RenderingContext.prototype, { [name](...values: unknown[]) {
    calls += 1;
    real.apply(this, values);
  } });
}

const opened = performance.now();
const view = await createTownView(host, { onSelectBuilding: () => {}, onSelectLot: () => {} });
const ready = performance.now();
view.render(state);
const first = performance.now();
/** Milliseconds to load the art and start WebGL, and then to build and draw the whole town once. */
const start = { load: ready - opened, firstPicture: first - ready };

const canvas = host.querySelector('canvas')!;
const nextFrame = (): Promise<number> => new Promise((resolve) => { requestAnimationFrame(resolve); });
const wheel = (deltaX: number, deltaY: number, ctrlKey: boolean): void => {
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaX, deltaY, ctrlKey, clientX: innerWidth / 2, clientY: innerHeight / 2, cancelable: true }));
};
/** Fresh frames only: the state moves on as in the game, a tick every sixth frame. */
const frame = (count: number): void => {
  if (count % 6 === 0) state.tick += 1;
  view.render(state);
};

/** As the player does it. A pinch zooms by a factor of at most 1.35 at a time. */
async function goTo(place: Place): Promise<void> {
  if (place === 'town') for (let i = 0; i < 16; i += 1) wheel(0, 30, true);
  else {
    for (let i = 0; i < 16; i += 1) wheel(0, -30, true);
    // From the closest the camera gets, at 1, to the street the game starts on or to all of a district.
    for (let i = 0; i < (place === 'street' ? 3 : 6); i += 1) wheel(0, 30, true);
  }
  // The camera glides there, and only then is it still.
  for (let i = 0; i < 12; i += 1) { await nextFrame(); view.render(state); }
}

async function measure(place: Place, frames: number, moving: boolean): Promise<Measured> {
  const times: number[] = [];
  calls = 0;
  const began = await nextFrame();
  for (let i = 0; i < frames; i += 1) {
    // Back and forth, so that the edge of the town never stops it. A town in full view only zooms.
    if (moving && place === 'town') wheel(0, i % 20 < 10 ? -4 : 4, true);
    else if (moving) wheel(i % 60 < 30 ? 18 : -18, i % 80 < 40 ? 9 : -9, false);
    const from = performance.now();
    frame(i);
    times.push(performance.now() - from);
    await nextFrame();
  }
  const ended = performance.now();
  times.sort((a, b) => a - b);
  const at = (share: number): number => times[Math.min(times.length - 1, Math.floor(times.length * share))]!;
  return {
    frames,
    script: { median: at(0.5), p95: at(0.95), max: at(1) },
    drawCalls: Math.round(calls / frames),
    frameMs: (ended - began) / frames,
  };
}

const speed = {
  start,
  state,
  view,
  async run(place: Place, { moving = false, frames = moving ? 60 : 180 }: { moving?: boolean; frames?: number } = {}): Promise<Measured> {
    await goTo(place);
    return measure(place, frames, moving);
  },
};
declare global { interface Window { speed: typeof speed } }
window.speed = speed;
