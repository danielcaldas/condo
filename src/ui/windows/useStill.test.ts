import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useStill } from './useStill.ts';

const list = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ id: `t${from + i}` }));

function setUp(first: { id: string }[]) {
  const { result, rerender } = renderHook(({ now }) => useStill(now), { initialProps: { now: first } });
  return {
    enter: () => act(() => result.current.still.onPointerEnter()),
    leave: () => act(() => result.current.still.onPointerLeave()),
    show: (now: { id: string }[]) => rerender({ now }),
    ids: () => result.current.rows.map(({ id }) => id),
  };
}

it('follows the list while no pointer is on it', () => {
  const { show, ids } = setUp(list(0, 3));
  show(list(1, 5).reverse());
  expect(ids()).toEqual(['t4', 't3', 't2', 't1']);
});

it('remembers rows for as long as the pointer stays, over many changes', () => {
  const { enter, leave, show, ids } = setUp(list(0, 2));
  enter();
  show(list(1, 3));
  show(list(3, 4));
  expect(ids()).toEqual(['t0', 't1', 't2', 't3']);
  leave();
  expect(ids()).toEqual(['t3']);
});

it('stops adding at 100 rows, but never cuts a longer list short', () => {
  const { enter, leave, show, ids } = setUp(list(0, 30));
  enter();
  for (let done = 10; done <= 200; done += 10) show(list(done, done + 30));
  expect(ids()).toEqual(list(0, 100).map(({ id }) => id));
  leave();
  show(list(0, 150));
  enter();
  show(list(0, 160));
  expect(ids()).toHaveLength(160);
});
