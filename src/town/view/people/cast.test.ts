import { describe, expect, it } from 'vitest';
import { frames } from '../parts.ts';
import { passerPicture, PASSER_LOOKS, ridingPicture, standingPicture, trafficPicture, tradeOf, type Picture, type Trade } from './cast.ts';

const TRADES: readonly Trade[] = ['player', 'office', 'cleaning', 'maintenance'];
const WAYS = [0, 1, 2, 3, 4, 5, 6, 7];
const names = ({ body, load, shadow }: Picture): string[] => [body, shadow, ...(load ? [load] : [])];

describe('the looks', () => {
  const riding = TRADES.flatMap((trade) => [0, 1, 2].flatMap((level) => WAYS.map((way) => ridingPicture(trade, level, way))));
  const standing = TRADES.flatMap((trade) => [0, 2].flatMap((way) => [null, 0, 1].map((stroke) => standingPicture(trade, way, stroke))));
  const passing = Array.from({ length: PASSER_LOOKS }, (_, look) => [0, 1].flatMap((step) => WAYS.map((way) => passerPicture(look, step, way)))).flat();
  const traffic = [true, false].flatMap((taxi) => WAYS.map((way) => trafficPicture(taxi, way)));

  it('are all in the atlas', () => {
    const known = new Set(Object.keys(frames));
    for (const picture of [...riding, ...standing, ...passing, ...traffic]) for (const name of names(picture)) expect(known, name).toContain(name);
  });

  it('never mix up the company, the traffic and the passers-by', () => {
    const bodies = (pictures: Picture[]) => new Set<string>(pictures.map(({ body }) => body));
    const [company, others] = [bodies([...riding, ...standing]), bodies([...passing, ...traffic])];
    expect([...company].filter((name) => others.has(name))).toEqual([]);
  });

  it('show at every moment who is the player and what the others do', () => {
    // Of the four trades in the same pose, no two look the same.
    for (const pose of [
      (trade: Trade) => standingPicture(trade, 0, null),
      (trade: Trade) => standingPicture(trade, 2, 1),
      ...[0, 1, 2].map((level) => (trade: Trade) => ridingPicture(trade, level, 3)),
    ]) expect(new Set(TRADES.map((trade) => names(pose(trade)).join()))).toHaveLength(4);
  });

  it('give each vehicle upgrade its own vehicle, and look the way it goes', () => {
    expect(new Set([0, 1, 2].map((level) => ridingPicture('office', level, 1).body))).toHaveLength(3);
    expect(new Set(WAYS.map((way) => ridingPicture('office', 2, way).body))).toHaveLength(8);
    expect(ridingPicture('player', 1, 5).load).toBeNull();
  });
});

describe('what a worker is dressed for', () => {
  const stars = { office: 3, cleaning: 1, maintenance: 2 };
  it('is their best department among those they cover', () => {
    expect(tradeOf({ stars, departments: ['office', 'cleaning', 'maintenance'] })).toBe('office');
    expect(tradeOf({ stars, departments: ['cleaning', 'maintenance'] })).toBe('maintenance');
    expect(tradeOf({ stars, departments: ['cleaning'] })).toBe('cleaning');
    expect(tradeOf({ stars, departments: [] })).toBe('office');
  });
  it('is the rarer one when two are equally good', () => {
    expect(tradeOf({ stars: { office: 2, cleaning: 2, maintenance: 2 }, departments: ['office', 'cleaning', 'maintenance'] })).toBe('maintenance');
  });
});
