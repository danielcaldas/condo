import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freeMap, isInSight, largestFree } from './screen.ts';
import { layOut } from './testing.ts';

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const whole = box(0, 0, 100, 60);

describe('the largest free part', () => {
  it('is everything when nothing covers it, and nothing when all is covered', () => {
    expect(largestFree(whole, [])).toEqual(whole);
    expect(largestFree(whole, [box(-5, -5, 200, 200)])).toEqual(box(0, 0, 0, 0));
  });

  it('is what bars at the edges leave', () => {
    expect(largestFree(whole, [box(0, 0, 100, 10), box(-20, 10, 30, 60)])).toEqual(box(30, 10, 100, 60));
  });

  it('is the larger side of something in the middle', () => {
    // Left 40 x 60, right 50 x 60, above and below 100 x 20.
    expect(largestFree(whole, [box(40, 20, 50, 40)])).toEqual(box(50, 0, 100, 60));
  });

  it('goes between things that stick out by different lengths', () => {
    // Beside the last one 80 x 35; between the first and the last 60 x 40; across the whole width 100 x 25.
    expect(largestFree(whole, [box(0, 0, 60, 10), box(60, 0, 100, 25), box(0, 50, 20, 60)])).toEqual(box(20, 25, 100, 60));
  });
});

describe('the page', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', 100);
    vi.stubGlobal('innerHeight', 60);
    document.body.innerHTML = '<div class="top-bar"></div><div class="window"></div><div class="tutorial-card"></div>';
    layOut({ '.top-bar': [0, 0, 100, 10], '.window': [0, 10, 50, 50], '.tutorial-card': [50, 10, 50, 20] });
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('leaves the map free under the bars, beside the windows and away from the guide', () => {
    expect(freeMap()).toEqual(box(50, 30, 100, 60));
  });

  it('counts the team as a cover too', () => {
    document.body.innerHTML = '<div class="team-status"></div>';
    layOut({ '.team-status': [70, 0, 30, 60] });
    expect(freeMap()).toEqual(box(0, 0, 70, 60));
    expect(isInSight(box(75, 35, 85, 45))).toBe(false);
  });

  it('shows a place unless a good part of it is covered or off the screen', () => {
    expect(isInSight(box(60, 35, 70, 45))).toBe(true);
    // The guide steps aside.
    expect(isInSight(box(60, 12, 70, 22))).toBe(true);
    expect(isInSight(box(49, 35, 59, 45))).toBe(true);
    expect(isInSight(box(47, 35, 57, 45))).toBe(false);
    expect(isInSight(box(93, 35, 103, 45))).toBe(false);
  });
});
