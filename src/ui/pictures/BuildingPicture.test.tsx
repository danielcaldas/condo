import { act, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from '../../contracts/types.ts';
import { buildingPieces } from '../../town/view/recipe.ts';

// Small stand-ins for what jsdom lacks: a visibility observer, frames, a clock and a canvas that takes notes.

interface Note { op: string; from: unknown; mode: string; fill: string; alpha: number }

const observers = new Set<{ see(visible: boolean): Promise<void> }>();
let frames: FrameRequestCallback[] = [];
let clock = 0;
let msPerPicture = 0;
let notes = new Map<HTMLCanvasElement, Note[]>();
let broken: HTMLCanvasElement | null = null;
const decode = vi.fn<() => Promise<void>>();

class FakeObserver {
  callback: (entries: { isIntersecting: boolean }[]) => unknown;
  constructor(callback: FakeObserver['callback']) { this.callback = callback; }
  observe() { observers.add(this); }
  disconnect() { observers.delete(this); }
  async see(isIntersecting: boolean) { await this.callback([{ isIntersecting }]); }
}

function fakeContext(canvas: HTMLCanvasElement) {
  if (canvas === broken) throw new Error('broken canvas');
  const log: Note[] = notes.get(canvas) ?? [];
  notes.set(canvas, log);
  const context = {
    canvas, globalCompositeOperation: 'source-over', fillStyle: '', globalAlpha: 1, imageSmoothingQuality: 'low',
    scale() {}, translate() {}, clearRect() { clock += msPerPicture; },
    drawImage: (from: unknown) => note('draw', from),
    fillRect: () => note('fill', null),
  };
  const note = (op: string, from: unknown) => {
    log.push({ op, from, mode: context.globalCompositeOperation, fill: context.fillStyle, alpha: context.globalAlpha });
  };
  return context;
}

const see = (visible = true) => act(async () => { await Promise.all([...observers].map((observer) => observer.see(visible))); });
function frame() {
  const due = frames;
  frames = [];
  for (const run of due) run(clock);
}
const isDrawn = (canvas: HTMLCanvasElement) => (notes.get(canvas)?.length ?? 0) > 0;
const canvasesIn = (container: HTMLElement) => [...container.querySelectorAll('canvas')];

/** A fresh module each time: it keeps the image and the queue. */
async function setup(ids: Id[] = ['building-1']) {
  vi.resetModules();
  const { BuildingPicture } = await import('./BuildingPicture.tsx');
  const pictures = (shown: Id[]) => shown.map((id) => <BuildingPicture key={id} id={id} size="M" front="r" />);
  const view = render(<>{pictures(ids)}</>);
  return { ...view, BuildingPicture, canvases: canvasesIn(view.container), show: (shown: Id[]) => view.rerender(<>{pictures(shown)}</>) };
}

beforeEach(() => {
  observers.clear();
  frames = [];
  clock = 0;
  msPerPicture = 0;
  notes = new Map();
  broken = null;
  decode.mockReset().mockResolvedValue();
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal('createImageBitmap', async () => 'the sheet');
  vi.stubGlobal('Image', class { decode = decode; });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return fakeContext(this) as never;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('BuildingPicture', () => {
  it('is decoration, at twice its size for sharp screens', async () => {
    const { canvases: [canvas] } = await setup();
    expect(canvas).toHaveAttribute('aria-hidden', 'true');
    expect([canvas!.width, canvas!.height]).toEqual([104, 136]);
    expect(canvas).toHaveStyle({ width: '52px', height: '68px' });
  });

  it('loads and draws only once it is seen', async () => {
    const { canvases: [canvas] } = await setup();
    await see(false);
    frame();
    expect(decode).not.toHaveBeenCalled();
    expect(isDrawn(canvas!)).toBe(false);
    await see();
    frame();
    expect(isDrawn(canvas!)).toBe(true);
    expect(observers.size).toBe(0);
  });

  it('colours the pieces as the map does, on a softer shadow', async () => {
    await setup();
    await see();
    frame();
    const tints = [...notes.values()].flat().filter(({ op }) => op === 'fill');
    const expected = buildingPieces('building-1', 'M', 'r').flatMap(({ tint }) => tint ?? []);
    expect(tints.map(({ fill }) => parseInt(fill.slice(1), 16))).toEqual(expected);
    expect(new Set(tints.map(({ mode }) => mode))).toEqual(new Set(['multiply']));
    // The whole building is where pieces come straight from the sheet onto what is there.
    const whole = [...notes.values()].find((log) => log.some(({ from, mode }) => from === 'the sheet' && mode === 'source-over'))!;
    expect(whole[0]).toMatchObject({ from: 'the sheet', alpha: 0.8 });
    expect(whole[1]!.alpha).toBe(1);
  });

  it('draws again when it shows another building', async () => {
    const { BuildingPicture, rerender, container } = await setup([]);
    rerender(<BuildingPicture id="building-1" size="S" front="l" />);
    const [canvas] = canvasesIn(container);
    await see();
    frame();
    const once = notes.get(canvas!)!.length;
    for (const next of [
      <BuildingPicture id="building-2" size="S" front="l" />, <BuildingPicture id="building-2" size="L" front="l" />,
      <BuildingPicture id="building-2" size="L" front="r" />,
    ]) {
      const before = notes.get(canvas!)!.length;
      rerender(next);
      await see();
      frame();
      expect(notes.get(canvas!)!.length).toBe(before + once);
    }
  });

  it('does nothing more once it is gone, whether it was unseen, loading or waiting', async () => {
    const unseen = await setup();
    unseen.unmount();
    expect(observers.size).toBe(0);

    let loaded = () => {};
    decode.mockReturnValue(new Promise((resolve) => { loaded = resolve; }));
    const loading = await setup();
    const seen = Promise.all([...observers].map((observer) => observer.see(true)));
    loading.unmount();
    loaded();
    await seen;
    expect(frames).toHaveLength(0);

    decode.mockResolvedValue();
    const queued = await setup();
    await see();
    queued.unmount();
    frame();
    expect(isDrawn(queued.canvases[0]!)).toBe(false);
  });

  it('works in strict mode, where effects run twice', async () => {
    const { BuildingPicture } = await setup([]);
    const { container } = render(<StrictMode><BuildingPicture id="building-1" size="S" front="l" /></StrictMode>);
    await see();
    frame();
    expect(isDrawn(canvasesIn(container)[0]!)).toBe(true);
  });

  it('spends a few milliseconds a frame, and goes on in the next one', async () => {
    const { canvases } = await setup(['a', 'b', 'c', 'd', 'e']);
    const drawn = () => canvases.filter(isDrawn).length;
    msPerPicture = 3;
    await see();
    // 3 ms is within the 4 ms, 6 ms is not.
    expect(frames).toHaveLength(1);
    frame();
    expect(drawn()).toBe(2);
    frame();
    expect(drawn()).toBe(4);
    frame();
    expect(drawn()).toBe(5);
    expect(frames).toHaveLength(0);
  });

  it('goes on with the others when one drawing fails', async () => {
    const { canvases } = await setup(['a', 'b', 'c']);
    broken = canvases[0]!;
    await see();
    expect(frame).toThrow('broken canvas');
    frame();
    expect(canvases.map(isDrawn)).toEqual([false, true, true]);
  });

  it('never runs two loops at once', async () => {
    const { show, container } = await setup(['a']);
    await see();
    show([]);
    show(['b']);
    await see();
    expect(frames).toHaveLength(1);
    frame();
    expect(canvasesIn(container).map(isDrawn)).toEqual([true]);
  });

  it('tries again the next time it is seen when the image did not load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    decode.mockRejectedValueOnce(new Error('offline'));
    const { canvases } = await setup(['a', 'b']);
    await see();
    expect(warn).toHaveBeenCalledOnce();
    expect(frames).toHaveLength(0);
    await see(false);
    await see();
    frame();
    expect(canvases.map(isDrawn)).toEqual([true, true]);
    expect(decode).toHaveBeenCalledTimes(2);
  });
});
