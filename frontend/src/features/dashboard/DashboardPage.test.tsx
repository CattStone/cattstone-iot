// @vitest-environment jsdom
import {act, cleanup, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {setHubToken} from '@/features/hub/token.ts';
import {stubFetch} from '@/test/hub-stubs.ts';

import {DashboardPage} from './DashboardPage.tsx';

// HUB_MODE is read when its module loads, so the mode is set before the imports
// run.
vi.hoisted(() => vi.stubEnv('VITE_DATA_SOURCE', 'hub'));

const HEALTH_MS = 5_000;
const FAULTS_MS = 10_000;

type Answer = {status: number; body?: unknown};
const HEALTHY: Answer = {status: 200, body: {status: 'ok'}};
const faults = (...messages: string[]): Answer => ({
  status: 200,
  body: {items: messages.map(message => ({message}))},
});

/** A hub giving these answers. null means it can't be reached. */
function fakeHub() {
  const hub: {health: Answer | null; faults: Answer | null} = {
    health: HEALTHY,
    faults: faults(),
  };
  stubFetch(url => {
    const answer = url === '/health' ? hub.health : hub.faults;
    if (!answer) throw new TypeError('Failed to fetch');
    return answer;
  });
  return hub;
}

/** Lets the given time pass, with the state updates it causes. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  setHubToken('token-for-tests');
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('hub health', () => {
  it('is being checked until the hub answers', async () => {
    fakeHub();
    render(<DashboardPage />);
    expect(screen.getByText('Checking…')).toBeTruthy();
    await pass(0);
    expect(screen.getByText('Hub is online')).toBeTruthy();
    expect(screen.queryByText('Checking…')).toBeNull();
  });

  it.each<[string, Answer | null]>([
    ['reports another status', {status: 200, body: {status: 'error'}}],
    ['answers with an error', {status: 500, body: {status: 'ok'}}],
    ['answers with nothing', {status: 200}],
    ['cannot be reached', null],
  ])('is offline when the hub %s', async (_case, answer) => {
    fakeHub().health = answer;
    render(<DashboardPage />);
    await pass(0);
    expect(screen.getByText('Hub is offline')).toBeTruthy();
  });

  it('follows the hub as it goes down and comes back', async () => {
    const hub = fakeHub();
    render(<DashboardPage />);
    await pass(0);
    hub.health = null;
    await pass(HEALTH_MS);
    expect(screen.getByText('Hub is offline')).toBeTruthy();
    hub.health = HEALTHY;
    await pass(HEALTH_MS);
    expect(screen.getByText('Hub is online')).toBeTruthy();
  });
});

describe('issues', () => {
  const NONE = /^No issues found/;

  it('are loading until the hub answers', async () => {
    fakeHub();
    render(<DashboardPage />);
    expect(screen.getByRole('status').textContent).toBe('Loading…');
    expect(screen.queryByText(NONE)).toBeNull();
    await pass(0);
    expect(screen.getByText(NONE)).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('are listed', async () => {
    fakeHub().faults = faults('Tank is empty.', 'Shelf bud is offline.');
    render(<DashboardPage />);
    await pass(0);
    expect(screen.getByText('Tank is empty.')).toBeTruthy();
    expect(screen.getByText('Shelf bud is offline.')).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it.each<[string, Answer | null]>([
    ['the hub fails', {status: 500}],
    ['the hub cannot be reached', null],
  ])('show an error when %s, then recover', async (_case, answer) => {
    const hub = fakeHub();
    render(<DashboardPage />);
    await pass(0);
    hub.faults = answer;
    await pass(FAULTS_MS);
    expect(screen.getByRole('alert').textContent).toBe(
      'Could not load issues from the hub.',
    );
    expect(screen.queryByText(NONE)).toBeNull();
    hub.faults = faults('Tank is empty.');
    await pass(FAULTS_MS);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Tank is empty.')).toBeTruthy();
  });
});
