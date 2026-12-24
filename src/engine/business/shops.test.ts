import { describe, expect, it } from 'vitest';
import { company, expectRejected, lotsOf, newCompany, openDistrict } from './testing.ts';

describe('chooseFirstShop', () => {
  it('places a free shop, starts the clock and puts the player at its door', () => {
    const { state, send } = newCompany();
    const lot = lotsOf(state, 'shop')[1]!;
    const events = send({ type: 'chooseFirstShop', lotId: lot.id });
    expect(events.map((event) => event.type)).not.toContain('commandRejected');
    expect(state.shops).toEqual([{ id: expect.any(String), lotId: lot.id }]);
    expect(state.phase).toBe('running');
    expect(state.player.pos).toEqual(lot.access);
    expect(state.cashCents).toBe(50_000);
    expect(state.tick).toBe(1);
  });

  it('rejects an unknown lot, a building lot, another district and a taken lot', () => {
    const made = newCompany();
    const { state } = made;
    const choose = (lotId: string) => ({ type: 'chooseFirstShop', lotId }) as const;
    openDistrict(state, 1);
    expectRejected(made, choose('lot-none'), 'notFound');
    expectRejected(made, choose(lotsOf(state, 'building')[0]!.id), 'invalidValue');
    expectRejected(made, choose(lotsOf(state, 'shop', 1)[0]!.id), 'invalidValue');
    state.shops.push({ id: 'shop-other', lotId: lotsOf(state, 'shop')[0]!.id });
    expectRejected(made, choose(lotsOf(state, 'shop')[0]!.id), 'lotTaken');
  });
});

describe('the order of the reasons', () => {
  it('rejects a lot of the wrong kind or district as invalid even when it is taken', () => {
    const made = newCompany();
    const { state } = made;
    openDistrict(state, 1);
    const elsewhere = lotsOf(state, 'shop', 1)[0]!.id;
    state.shops.push({ id: 'shop-other', lotId: elsewhere });
    expectRejected(made, { type: 'chooseFirstShop', lotId: elsewhere }, 'invalidValue');
    expectRejected(made, { type: 'chooseFirstShop', lotId: state.buildings[0]!.lotId }, 'invalidValue');
  });

  it('looks at the lot before the cash', () => {
    const made = company();
    const { state } = made;
    state.cashCents = 0;
    expectRejected(made, { type: 'buyShop', lotId: 'lot-none' }, 'notFound');
    // The starter building stands on it.
    expectRejected(made, { type: 'buyShop', lotId: state.buildings[0]!.lotId }, 'invalidValue');
    expectRejected(made, { type: 'buyShop', lotId: state.shops[0]!.lotId }, 'lotTaken');
  });

  it('says the vehicles are at the top before it looks at the cash', () => {
    const made = company();
    made.state.vehicleLevel = 2;
    made.state.cashCents = 0;
    expectRejected(made, { type: 'upgradeVehicles' }, 'maxLevel');
  });
});

describe('buyShop', () => {
  it('charges 1500, 2700 and 4860 euros for the second, third and fourth shop', () => {
    const { state, send } = company();
    openDistrict(state, 1);
    state.cashCents = 1_000_000;
    const [, second, third] = lotsOf(state, 'shop');
    // The fourth shop goes in the second district: any open one will do.
    const fourth = lotsOf(state, 'shop', 1)[0]!;

    send({ type: 'buyShop', lotId: second!.id });
    expect(state.cashCents).toBe(850_000);
    send({ type: 'buyShop', lotId: third!.id });
    expect(state.cashCents).toBe(580_000);
    send({ type: 'buyShop', lotId: fourth.id });
    expect(state.cashCents).toBe(94_000);
    expect(state.shops.map((shop) => shop.lotId).slice(1)).toEqual([second!.id, third!.id, fourth.id]);
    expect(new Set(state.shops.map((shop) => shop.id)).size).toBe(4);
  });

  it('accepts exactly enough cash and leaves the player where they are', () => {
    const { state, send } = company();
    const before = { ...state.player.pos };
    state.cashCents = 150_000;
    send({ type: 'buyShop', lotId: lotsOf(state, 'shop')[1]!.id });
    expect(state.shops).toHaveLength(2);
    expect(state.cashCents).toBe(0);
    expect(state.player.pos).toEqual(before);
  });

  it('rejects an unknown lot, a building lot, a taken lot, a closed district and too little cash', () => {
    const made = company();
    const { state } = made;
    const buy = (lotId: string) => ({ type: 'buyShop', lotId }) as const;
    state.cashCents = 1_000_000;
    const closed = company();
    openDistrict(closed.state, 1);
    expectRejected(made, buy(lotsOf(closed.state, 'shop', 1)[0]!.id), 'notFound');
    expectRejected(made, buy('lot-none'), 'notFound');
    expectRejected(made, buy(lotsOf(state, 'building')[0]!.id), 'invalidValue');
    expectRejected(made, buy(state.shops[0]!.lotId), 'lotTaken');
    state.cashCents = 149_999;
    expectRejected(made, buy(lotsOf(state, 'shop')[1]!.id), 'notEnoughCash');
  });
});

describe('upgradeVehicles', () => {
  it('costs 400 then 900 euros, with exactly enough cash, and stops at level 2', () => {
    const made = company();
    const { state, send } = made;
    state.cashCents = 130_000;
    send({ type: 'upgradeVehicles' });
    expect([state.vehicleLevel, state.cashCents]).toEqual([1, 90_000]);
    send({ type: 'upgradeVehicles' });
    expect([state.vehicleLevel, state.cashCents]).toEqual([2, 0]);
    state.cashCents = 1_000_000;
    expectRejected(made, { type: 'upgradeVehicles' }, 'maxLevel');
  });

  it('rejects too little cash at each level', () => {
    const made = company();
    const { state } = made;
    state.cashCents = 39_999;
    expectRejected(made, { type: 'upgradeVehicles' }, 'notEnoughCash');
    state.vehicleLevel = 1;
    state.cashCents = 89_999;
    expectRejected(made, { type: 'upgradeVehicles' }, 'notEnoughCash');
  });
});
