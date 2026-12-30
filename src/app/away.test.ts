import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AWAY_KEY, createAwayMemory, watchAway } from './away.ts';
import { fakeStorage, setHidden } from './testing.ts';

const MINUTE = 60_000;

describe('watching for a player who is away', () => {
  let onAway: ReturnType<typeof vi.fn<() => void>>;
  let stop: () => void;
  const wait = (minutes: number) => vi.advanceTimersByTime(minutes * MINUTE);
  const focused = (on: boolean) => vi.spyOn(document, 'hasFocus').mockReturnValue(on);
  const move = () => window.dispatchEvent(new Event('pointermove'));

  beforeEach(() => {
    vi.useFakeTimers();
    focused(true);
    onAway = vi.fn<() => void>();
    stop = watchAway(onAway);
  });
  afterEach(() => {
    stop();
    setHidden(false);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('tells once, after 5 minutes without a sign of the player', () => {
    wait(4.99);
    expect(onAway).not.toHaveBeenCalled();
    wait(0.01);
    expect(onAway).toHaveBeenCalledTimes(1);
    wait(60);
    expect(onAway).toHaveBeenCalledTimes(1);
  });

  it.each(['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'])('takes %s as a sign', (type) => {
    wait(4);
    window.dispatchEvent(new Event(type));
    wait(4);
    expect(onAway).not.toHaveBeenCalled();
    wait(1);
    expect(onAway).toHaveBeenCalledTimes(1);
  });

  it('takes no sign from a page that another window has taken the keyboard from', () => {
    focused(false);
    window.dispatchEvent(new Event('blur'));
    for (let i = 0; i < 4; i += 1) {
      wait(1);
      move();
    }
    wait(1);
    expect(onAway).toHaveBeenCalledTimes(1);
  });

  it('counts from the moment the player leaves, however long nothing was touched before', () => {
    wait(4);
    focused(false);
    window.dispatchEvent(new Event('blur'));
    wait(4);
    expect(onAway).not.toHaveBeenCalled();
    wait(1);
    expect(onAway).toHaveBeenCalledTimes(1);
  });

  it('tells in a hidden tab as well', () => {
    setHidden(true);
    wait(5);
    expect(onAway).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the tab is shown', () => { setHidden(true); }, () => { setHidden(false); }],
    ['the player is back', () => {}, move],
  ])('tells late, when %s, if the timers slept', (_, leave, back) => {
    leave();
    vi.setSystemTime(Date.now() + 6 * MINUTE);
    expect(onAway).not.toHaveBeenCalled();
    back();
    expect(onAway).toHaveBeenCalledTimes(1);
  });

  it('starts over when the player is back', () => {
    wait(5);
    move();
    wait(4.99);
    expect(onAway).toHaveBeenCalledTimes(1);
    wait(0.01);
    expect(onAway).toHaveBeenCalledTimes(2);
  });

  it('is over once stopped', () => {
    stop();
    move();
    wait(10);
    expect(onAway).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('what the player wants while away', () => {
  it('is a pause, until told otherwise, and is kept for the next visit', () => {
    const storage = fakeStorage();
    expect(createAwayMemory(storage).load()).toBe(true);
    createAwayMemory(storage).save(false);
    expect([...storage.all.keys()]).toEqual([AWAY_KEY]);
    expect(createAwayMemory(storage).load()).toBe(false);
    createAwayMemory(storage).save(true);
    expect(createAwayMemory(storage).load()).toBe(true);
  });

  it('is a pause with something unreadable, or nothing to read from', () => {
    const storage = fakeStorage();
    storage.all.set(AWAY_KEY, '{');
    expect(createAwayMemory(storage).load()).toBe(true);
    expect(createAwayMemory(null).load()).toBe(true);
    expect(() => createAwayMemory(null).save(false)).not.toThrow();
    expect(() => createAwayMemory(fakeStorage(0)).save(false)).not.toThrow();
  });
});
