import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startLoop } from './loop.ts';
import { fakeFrames, setHidden } from './testing.ts';

let frames: ReturnType<typeof fakeFrames>;
let calls: string[];
let stop: () => void;
const ticks = () => calls.filter((call) => call === 'tick').length;

beforeEach(() => {
  frames = fakeFrames();
  calls = [];
  stop = startLoop({ tick: () => calls.push('tick'), draw: () => calls.push('draw') });
  // The first frame only sets the time.
  frames.frame(16);
  calls = [];
});
afterEach(() => {
  stop();
  setHidden(false);
  vi.unstubAllGlobals();
});

describe('the loop', () => {
  it('ticks every 100 ms and draws every frame, after the ticks', () => {
    for (let i = 0; i < 4; i += 1) frames.frame(50);
    expect(calls).toEqual(['draw', 'tick', 'draw', 'draw', 'tick', 'draw']);
  });

  it('loses no time to rounding: 60 frames a second make 10 ticks a second', () => {
    for (let i = 0; i < 6001; i += 1) frames.frame(1000 / 60);
    expect(ticks()).toBe(1000);
  });

  it('keeps up when frames are slow', () => {
    for (let i = 0; i < 4; i += 1) frames.frame(250);
    expect(ticks()).toBe(10);
    expect(calls.filter((call) => call === 'draw')).toHaveLength(4);
  });

  it('makes up for at most half a second after a very long frame', () => {
    frames.frame(60_000);
    expect(ticks()).toBe(5);
    frames.frame(100);
    expect(ticks()).toBe(6);
  });

  it('stops while the tab is hidden and does not catch up', () => {
    frames.frame(40);
    setHidden(true);
    expect(frames.waiting()).toBe(0);
    frames.frame(300);
    setHidden(false);
    frames.frame(300);
    expect(ticks()).toBe(0);
    frames.frame(60);
    expect(ticks()).toBe(1);
    expect(frames.waiting()).toBe(1);
  });

  it('does not start in a hidden tab, until it is shown', () => {
    stop();
    setHidden(true);
    stop = startLoop({ tick: () => calls.push('tick'), draw: () => calls.push('draw') });
    expect(frames.waiting()).toBe(0);
    setHidden(false);
    frames.frame(16);
    frames.frame(100);
    expect(calls).toEqual(['draw', 'tick', 'draw']);
  });

  it('goes on after a frame that failed', () => {
    stop();
    let fail = true;
    stop = startLoop({
      tick: () => calls.push('tick'),
      draw() { if (fail) throw new Error('once'); },
    });
    expect(() => frames.frame(16)).toThrow('once');
    fail = false;
    frames.frame(100);
    expect(ticks()).toBe(1);
  });

  it('is over once stopped, also after the tab comes back', () => {
    stop();
    setHidden(true);
    setHidden(false);
    frames.frame(500);
    expect(calls).toEqual([]);
    expect(frames.waiting()).toBe(0);
  });
});
