import { describe, expect, it } from 'vitest';
import { makeSample } from '../../../testing/samples.ts';
import { project } from '../iso.ts';
import { formsAt, signSize, zoomStep, type Post } from './crowding.ts';
import { rankOf, troubleIn } from './facts.ts';

const post = (id: string, x: number, y: number, rank: number): Post => ({ id, x, y, rank });
const formsOf = (posts: Post[], zoom: number) => Object.fromEntries(formsAt(posts, zoom));

describe('signs that share a small space', () => {
  it('are all whole while there is room', () => {
    expect(formsOf([post('a', 0, 0, 1), post('b', 200, 0, 5), post('c', 0, 200, 3)], 0.45)).toEqual({ a: 'whole', b: 'whole', c: 'whole' });
  });

  it('make way for the worst, whatever the order and the direction', () => {
    for (const [x, y] of [[50, 0], [-50, 0], [0, 50], [0, -50], [40, -40]] as const) {
      const [mild, bad] = [post('mild', 0, 0, 1), post('bad', x, y, 9)];
      expect(formsOf([mild, bad], 0.6).bad).toBe('whole');
      expect(formsOf([bad, mild], 0.6)).toEqual(formsOf([mild, bad], 0.6));
      expect(formsOf([mild, bad], 0.6).mild).not.toBe('whole');
    }
  });

  it('shrink first and disappear only on top of a worse one', () => {
    // At this zoom a world pixel is a view pixel, and signs keep 36 apart.
    const near = (x: number) => formsOf([post('bad', 0, 0, 9), post('mild', x, 0, 1)], 1).mild;
    expect([40, 30, 10].map(near)).toEqual(['whole', 'token', 'none']);
  });

  it('come back when the camera gets closer', () => {
    const posts = [post('bad', 0, 0, 9), post('mild', 100, 0, 1)];
    expect([0.05, 0.25, 1].map((zoom) => formsOf(posts, zoom).mild)).toEqual(['none', 'token', 'whole']);
  });

  it('never hide a severe problem behind a smaller one in the 200-building town, at any zoom', () => {
    const state = makeSample('huge');
    const lots = new Map(state.town.districts.flatMap(({ lots: all }) => all.map((lot) => [lot.id, lot.tile])));
    const trouble = troubleIn(state);
    const posts = state.buildings.flatMap(({ id, lotId }) => {
      const sign = trouble.get(id)?.sign;
      const { x, y } = lots.get(lotId)!;
      return sign ? [{ id, ...project(x, y), rank: rankOf(sign.shape) }] : [];
    });
    expect(posts.length).toBeGreaterThan(100);
    for (const zoom of [0.06, 0.09, 0.14, 0.22, 0.45]) {
      const forms = formsAt(posts, zoom);
      const whole = posts.filter(({ id }) => forms.get(id) === 'whole');
      const least = 36 * signSize(zoom) - 1e-6;
      const covers = (a: Post, b: Post) => Math.abs(a.x - b.x) * zoom < least && Math.abs(a.y - b.y) * zoom < least;
      for (const one of posts) {
        const others = whole.filter((other) => other !== one && covers(one, other));
        if (forms.get(one.id) === 'whole') expect(others).toEqual([]);
        else expect(Math.max(...others.map(({ rank }) => rank))).toBeGreaterThanOrEqual(one.rank);
      }
    }
  });
});

describe('the size of signs', () => {
  it('is full on the street and a little less from afar', () => {
    expect(signSize(0.45)).toBe(1);
    expect(signSize(1)).toBe(1);
    expect(signSize(0.03)).toBe(signSize(0.08));
    expect(signSize(0.08)).toBeGreaterThan(0.5);
    expect(signSize(0.2)).toBeGreaterThan(signSize(0.1));
    expect(signSize(0.2)).toBeLessThan(1);
  });

  it('settles in steps, so that a slow zoom does not make signs flicker', () => {
    const steps = new Set(Array.from({ length: 100 }, (_, i) => zoomStep(0.2 + i * 0.0001)));
    expect(steps.size).toBeLessThan(3);
    for (const zoom of [0.05, 0.2, 0.45, 1]) expect(Math.abs(zoomStep(zoom) / zoom - 1)).toBeLessThan(0.04);
  });
});
