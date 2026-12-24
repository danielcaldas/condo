import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCountdown } from './useCountdown.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('ends once, and not again when it is started anew', () => {
  const onEnd = vi.fn();
  const { result, rerender } = renderHook(({ running }) => useCountdown(3, running, onEnd), { initialProps: { running: true } });
  act(() => vi.advanceTimersByTime(3000));
  expect(result.current).toBe(0);
  expect(onEnd).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(5000));
  rerender({ running: false });
  rerender({ running: true });
  act(() => vi.advanceTimersByTime(5000));
  expect(onEnd).toHaveBeenCalledTimes(1);
});

it('does not count the time the computer slept', () => {
  const { result } = renderHook(() => useCountdown(12, true, () => {}));
  const now = performance.now();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(now + 600_000);
  act(() => vi.advanceTimersByTime(100));
  expect(result.current).toBe(11);
  clock.mockRestore();
});
