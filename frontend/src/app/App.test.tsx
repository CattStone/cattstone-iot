// @vitest-environment jsdom
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {getHubToken, setHubToken} from '@/features/hub/token.ts';
import {stubFetch} from '@/test/hub-stubs.ts';

const FAULTS_MS = 10_000;

/** A hub that accepts any token until told otherwise. */
function fakeHub() {
  const hub = {accepts: true};
  stubFetch(url => {
    if (url === '/health') return {status: 200, body: {status: 'ok'}};
    if (!hub.accepts) return {status: 401};
    return {status: 200, body: {items: []}};
  });
  return hub;
}

/** Shows the app in hub mode, which it reads as it loads. */
async function showApp() {
  vi.stubEnv('VITE_DATA_SOURCE', 'hub');
  vi.resetModules();
  const {App} = await import('./App.tsx');
  const {ThemeProvider} = await import('./ThemeProvider.tsx');
  render(
    <ThemeProvider>
      <App />
    </ThemeProvider>,
  );
}

/** Lets the given time pass, with the state updates it causes. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const signInForm = () => screen.queryByLabelText('Hub token');

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no matchMedia, which the theme reads.
  vi.stubGlobal('matchMedia', () =>
    Object.assign(new EventTarget(), {matches: false}),
  );
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('hub session', () => {
  it('shows the pages once signed in', async () => {
    fakeHub();
    await showApp();
    expect(screen.queryByRole('heading', {name: 'Dashboard'})).toBeNull();
    fireEvent.change(signInForm()!, {target: {value: 'good-token'}});
    fireEvent.click(screen.getByRole('button', {name: 'Connect'}));
    await pass(0);
    expect(signInForm()).toBeNull();
    expect(screen.getByRole('heading', {name: 'Dashboard'})).toBeTruthy();
  });

  it('asks to sign in again once the hub rejects the token', async () => {
    const hub = fakeHub();
    setHubToken('good-token');
    await showApp();
    await pass(0);
    expect(signInForm()).toBeNull();
    hub.accepts = false;
    await pass(FAULTS_MS);
    expect(signInForm()).toBeTruthy();
    expect(getHubToken()).toBeNull();
  });

  it('forgets the token on signing out', async () => {
    fakeHub();
    setHubToken('good-token');
    await showApp();
    await pass(0);
    fireEvent.click(screen.getByRole('button', {name: 'Sign out'}));
    expect(signInForm()).toBeTruthy();
    expect(getHubToken()).toBeNull();
    expect(screen.queryByRole('button', {name: 'Sign out'})).toBeNull();
  });
});
