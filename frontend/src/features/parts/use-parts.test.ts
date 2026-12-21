// @vitest-environment jsdom
import {act, cleanup, renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {PartsDataSource, PartsSnapshot} from './types.ts';
import {useParts} from './use-parts.ts';

const REFRESH_MS = 5_000;

const snapshot = (updatedAt: string): PartsSnapshot => ({
  updatedAt,
  hub: {id: 'hub-1', name: 'Kitchen hub', status: 'online'},
  buds: [],
  parts: [],
  routines: [],
});
const FIRST = snapshot('2026-01-01T12:00:00Z');
const SECOND = snapshot('2026-01-01T12:00:05Z');

function fakeSource() {
  return {
    getSnapshot: vi
      .fn<PartsDataSource['getSnapshot']>()
      .mockResolvedValue(FIRST),
    setControl: vi.fn<PartsDataSource['setControl']>().mockResolvedValue(),
  };
}

/** Lets the given time pass, with the state updates it causes. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useParts', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('is loading until the first snapshot arrives', async () => {
    const source = fakeSource();
    const {result} = renderHook(() => useParts(source));
    expect(result.current).toMatchObject({data: null, loading: true});
    await pass(0);
    expect(result.current).toMatchObject({
      data: FIRST,
      loading: false,
      error: null,
    });
  });

  it('stops loading with an error when the first request fails', async () => {
    const source = fakeSource();
    source.getSnapshot.mockRejectedValue(new Error('Failed to fetch'));
    const {result} = renderHook(() => useParts(source));
    await pass(0);
    expect(result.current).toMatchObject({
      data: null,
      loading: false,
      error: 'Failed to fetch',
    });
  });

  it('keeps the last snapshot through a failed refresh, then recovers', async () => {
    const source = fakeSource();
    const {result} = renderHook(() => useParts(source));
    await pass(0);
    source.getSnapshot.mockRejectedValueOnce(new Error('Failed to fetch'));
    await pass(REFRESH_MS);
    expect(result.current).toMatchObject({
      data: FIRST,
      error: 'Failed to fetch',
    });
    source.getSnapshot.mockResolvedValue(SECOND);
    await pass(REFRESH_MS);
    expect(result.current).toMatchObject({data: SECOND, error: null});
  });

  it('ignores an answer from a source it no longer uses', async () => {
    const slow = fakeSource();
    let answer: (snapshot: PartsSnapshot) => void = vi.fn();
    slow.getSnapshot.mockReturnValue(
      new Promise(resolve => (answer = resolve)),
    );
    const current = fakeSource();
    current.getSnapshot.mockResolvedValue(SECOND);
    const {result, rerender} = renderHook(({source}) => useParts(source), {
      initialProps: {source: slow},
    });
    await pass(0);
    rerender({source: current});
    await pass(0);
    await act(async () => answer(FIRST));
    expect(result.current.data).toBe(SECOND);
  });

  it('marks a control pending until it is set, then refreshes', async () => {
    const source = fakeSource();
    let confirm: () => void = vi.fn();
    source.setControl.mockReturnValue(
      new Promise(resolve => (confirm = resolve)),
    );
    const {result} = renderHook(() => useParts(source));
    await pass(0);
    source.getSnapshot.mockResolvedValue(SECOND);
    act(() => void result.current.setControl('pump', 'power', 'on'));
    expect(source.setControl).toHaveBeenCalledWith('pump', 'power', 'on');
    expect(result.current).toMatchObject({pending: 'pump.power', data: FIRST});
    await act(async () => confirm());
    expect(result.current).toMatchObject({pending: null, data: SECOND});
  });

  it('keeps a control error through refreshes until it is dismissed', async () => {
    const source = fakeSource();
    source.setControl.mockRejectedValue(new Error('The tank is empty.'));
    const {result} = renderHook(() => useParts(source));
    await pass(0);
    await act(() => result.current.setControl('pump', 'power', 'on'));
    expect(result.current).toMatchObject({
      pending: null,
      controlError: 'The tank is empty.',
      error: null,
    });
    await pass(REFRESH_MS);
    expect(source.getSnapshot).toHaveBeenCalledTimes(2);
    expect(result.current.controlError).toBe('The tank is empty.');
    act(() => result.current.dismissControlError());
    expect(result.current.controlError).toBeNull();
  });

  it('clears the last control error when a control is set again', async () => {
    const source = fakeSource();
    source.setControl.mockRejectedValueOnce(new Error('The tank is empty.'));
    const {result} = renderHook(() => useParts(source));
    await pass(0);
    await act(() => result.current.setControl('pump', 'power', 'on'));
    await act(() => result.current.setControl('pump', 'power', 'on'));
    expect(result.current.controlError).toBeNull();
  });
});
