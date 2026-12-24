import { describe, expect, it } from 'vitest';
import { at, game } from './fixture.ts';
import { nearestShopAccess, routeTo, travelTicks } from './routes.ts';

const xs = (path: { x: number }[]) => path.map(({ x }) => x);

describe('routeTo', () => {
  it('takes a worker through the shops when that walks less', () => {
    const { state, worker } = game();
    expect(routeTo(state, worker(2), at(33))).toEqual({
      path: [2, 1, 0, 30, 31, 32, 33].map(at), teleportAfter: 2, distance: 5,
    });
  });

  it('teleports the other way round too', () => {
    const { state, worker } = game();
    const route = routeTo(state, worker(29), at(3));
    expect(xs(route.path)).toEqual([29, 30, 0, 1, 2, 3]);
    expect(route).toMatchObject({ teleportAfter: 1, distance: 4 });
  });

  it('keeps the player on the road for the same trip', () => {
    const { state } = game();
    state.player.pos = at(2);
    const route = routeTo(state, state.player, at(33));
    expect(route).toMatchObject({ teleportAfter: null, distance: 31 });
    expect(xs(route.path)).toEqual(Array.from({ length: 32 }, (_, i) => i + 2));
  });

  it('keeps a worker on the road when the direct way is shorter', () => {
    const { state, worker } = game();
    expect(routeTo(state, worker(2), at(7)))
      .toEqual({ path: [2, 3, 4, 5, 6, 7].map(at), teleportAfter: null, distance: 5 });
  });

  it('keeps a worker on the road on a tie', () => {
    const { state, worker } = game();
    // Direct: 15. Through the shops: 13 back to shop-a, then 2 from shop-b.
    expect(routeTo(state, worker(13), at(28))).toMatchObject({ teleportAfter: null, distance: 15 });
  });

  it('has no teleport without shops', () => {
    const { state, worker } = game();
    state.shops = [];
    expect(routeTo(state, worker(2), at(33))).toMatchObject({ teleportAfter: null, distance: 31 });
    expect(nearestShopAccess(state, at(2))).toBeNull();
  });
});

describe('nearestShopAccess', () => {
  it('is the shop fewest road tiles away', () => {
    const { state } = game();
    expect(nearestShopAccess(state, at(14))).toEqual(at(0));
    expect(nearestShopAccess(state, at(16))).toEqual(at(30));
  });
});

describe('travelTicks', () => {
  // 5 tiles a second, then 6.25 and 7.5 with the vehicle upgrades; 10 ticks a second.
  it.each([
    [0, 7, 14], [1, 7, 11], [2, 7, 9],
    [0, 12, 24], [1, 12, 19], [2, 12, 16],
  ])('vehicle level %i walks %i tiles in %i ticks', (level, distance, ticks) => {
    const { state } = game();
    state.vehicleLevel = level;
    expect(travelTicks(state, distance)).toBe(ticks);
  });

  it('takes no time over no distance', () => {
    expect(travelTicks(game().state, 0)).toBe(0);
  });
});
