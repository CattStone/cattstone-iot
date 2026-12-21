// @vitest-environment jsdom
import {cleanup, renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {usePolling} from './use-polling.ts';

const REFRESH_MS = 1_000;

/** A load that never settles, so each call stays running. */
const slowLoad = () =>
  vi.fn<(signal: AbortSignal) => Promise<void>>(() => new Promise(() => {}));

describe('usePolling', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('loads at once, then on every interval', () => {
    const load = slowLoad();
    renderHook(() => usePolling(load, REFRESH_MS));
    vi.advanceTimersByTime(0);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REFRESH_MS - 1);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(load).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(REFRESH_MS);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('stops on unmount and aborts every running call', () => {
    const load = slowLoad();
    const {unmount} = renderHook(() => usePolling(load, REFRESH_MS));
    vi.advanceTimersByTime(REFRESH_MS);
    const signals = load.mock.calls.map(([signal]) => signal);
    expect(signals.map(s => s.aborted)).toEqual([false, false]);
    unmount();
    expect(signals.map(s => s.aborted)).toEqual([true, true]);
    vi.advanceTimersByTime(REFRESH_MS * 5);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('switches to a new load and aborts the old one', () => {
    const before = slowLoad();
    const after = slowLoad();
    const {rerender} = renderHook(({load}) => usePolling(load, REFRESH_MS), {
      initialProps: {load: before},
    });
    vi.advanceTimersByTime(0);
    rerender({load: after});
    vi.advanceTimersByTime(REFRESH_MS);
    expect(before).toHaveBeenCalledTimes(1);
    expect(before.mock.calls[0][0].aborted).toBe(true);
    expect(after).toHaveBeenCalledTimes(2);
    expect(after.mock.calls[0][0].aborted).toBe(false);
  });
});
