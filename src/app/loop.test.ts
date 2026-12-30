import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startLoop } from './loop.ts';
import { fakeFrames, setHidden } from './testing.ts';

let frames: ReturnType<typeof fakeFrames>;
let calls: string[];
let stop: () => void;
let times: number;
const ticks = () => calls.filter((call) => call === 'tick').length;

beforeEach(() => {
  frames = fakeFrames();
  calls = [];
  times = 1;
  stop = startLoop({ tick: () => calls.push('tick'), draw: () => calls.push('draw'), times: () => times });
  // The first frame only sets the time.
  frames.frame(16);
  calls = [];
});
afterEach(() => {
  stop();
  setHidden(false);
  vi.unstubAllGlobals();
});

describe('the loop, faster', () => {
  const start = (tick: () => void) => {
    stop();
    stop = startLoop({ tick, draw: () => calls.push('draw'), times: () => times });
    frames.frame(16);
    calls = [];
  };

  it('makes more of the same ticks', () => {
    times = 5;
    for (let i = 0; i < 600; i += 1) frames.frame(1000 / 60);
    expect(ticks()).toBeGreaterThanOrEqual(499);
    expect(ticks()).toBeLessThanOrEqual(500);
  });

  it('makes no more of them in one frame than a slow frame at the normal speed', () => {
    times = 5;
    frames.frame(400);
    expect(ticks()).toBe(5);
    // What it could not do is not owed.
    times = 1;
    frames.frame(90);
    expect(ticks()).toBe(5);
  });

  it('stops in the middle of a frame when the hurry ends there, and owes nothing', () => {
    start(() => {
      calls.push('tick');
      if (ticks() === 2) times = 1;
    });
    times = 5;
    frames.frame(100);
    expect(calls).toEqual(['tick', 'tick', 'draw']);
    frames.frame(90);
    expect(ticks()).toBe(2);
    frames.frame(10);
    expect(ticks()).toBe(3);
  });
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
    stop = startLoop({ tick: () => calls.push('tick'), draw: () => calls.push('draw'), times: () => 1 });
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
      times: () => 1,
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

describe('the loop of a game that goes on in a hidden tab', () => {
  const start = () => {
    stop();
    stop = startLoop({ tick: () => calls.push('tick'), draw: () => calls.push('draw'), times: () => 1, goesOn: () => goesOn });
    frames.frame(16);
    calls = [];
  };
  let goesOn: boolean;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    goesOn = true;
    start();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('ticks as often as in sight, and draws nothing', () => {
    setHidden(true);
    vi.advanceTimersByTime(60_000);
    expect(ticks()).toBe(600);
    expect(calls).not.toContain('draw');
  });

  it('makes up for a browser that wakes it once a minute, but not for a computer that slept', () => {
    setHidden(true);
    const sleep = (ms: number) => {
      const now = performance.now();
      vi.spyOn(performance, 'now').mockReturnValue(now + ms);
      vi.advanceTimersToNextTimer();
    };
    sleep(60_000);
    expect(ticks()).toBe(600);
    sleep(3_600_000);
    expect(ticks()).toBeLessThanOrEqual(600 + 700);
    vi.restoreAllMocks();
  });

  it('counts the last moments too when the tab is shown, and then goes by frames again', () => {
    setHidden(true);
    vi.advanceTimersByTime(1_500);
    setHidden(false);
    expect(ticks()).toBe(15);
    vi.advanceTimersByTime(10_000);
    expect(ticks()).toBe(15);
    frames.frame(16);
    frames.frame(100);
    expect(ticks()).toBe(16);
  });

  it('stands still when that is no longer wanted, and once stopped', () => {
    goesOn = false;
    setHidden(true);
    vi.advanceTimersByTime(5_000);
    setHidden(false);
    goesOn = true;
    setHidden(true);
    stop();
    vi.advanceTimersByTime(5_000);
    expect(ticks()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
