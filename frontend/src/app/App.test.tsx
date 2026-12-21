// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {getHubToken, setHubToken} from '@/features/hub/token.ts';
import {stubFetch} from '@/test/hub-stubs.ts';

const HEALTH_MS = 5_000;
const FAULTS_MS = 10_000;

/** A hub that is up and accepts any token until told otherwise. */
function fakeHub() {
  const hub = {up: true, accepts: true};
  const calls = stubFetch(url => {
    if (!hub.up) throw new TypeError('Failed to fetch');
    if (url === '/health') return {status: 200, body: {status: 'ok'}};
    if (!hub.accepts) return {status: 401};
    return {status: 200, body: {items: []}};
  });
  return Object.assign(hub, {calls});
}

/** Shows the app as built for a data source, which it reads as it loads. */
async function showApp(source: 'hub' | 'demo') {
  vi.stubEnv('VITE_DATA_SOURCE', source);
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

const header = () => within(screen.getByRole('banner'));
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
    await showApp('hub');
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
    await showApp('hub');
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
    await showApp('hub');
    await pass(0);
    fireEvent.click(screen.getByRole('button', {name: 'Sign out'}));
    expect(signInForm()).toBeTruthy();
    expect(getHubToken()).toBeNull();
    expect(screen.queryByRole('button', {name: 'Sign out'})).toBeNull();
  });
});

describe('connection badge', () => {
  it("follows the hub's health", async () => {
    const hub = fakeHub();
    setHubToken('good-token');
    await showApp('hub');
    expect(header().getByText('Checking…')).toBeTruthy();
    expect(header().queryByText('Connected to hub')).toBeNull();
    await pass(0);
    expect(header().getByText('Connected to hub')).toBeTruthy();
    hub.up = false;
    await pass(HEALTH_MS);
    expect(header().getByText('Hub is offline')).toBeTruthy();
    expect(header().queryByText('Connected to hub')).toBeNull();
    hub.up = true;
    await pass(HEALTH_MS);
    expect(header().getByText('Connected to hub')).toBeTruthy();
  });

  it('is hidden until sign-in', async () => {
    const {calls} = fakeHub();
    await showApp('hub');
    await pass(0);
    expect(signInForm()).toBeTruthy();
    expect(header().queryByText(/hub|Checking/i)).toBeNull();
    expect(calls).toEqual([]);
  });

  it('says so in demo mode, without a hub', async () => {
    const {calls} = fakeHub();
    await showApp('demo');
    await pass(HEALTH_MS);
    expect(header().getByText('Demo Mode')).toBeTruthy();
    expect(signInForm()).toBeNull();
    expect(screen.queryByRole('button', {name: 'Sign out'})).toBeNull();
    expect(calls).toEqual([]);
  });
});
