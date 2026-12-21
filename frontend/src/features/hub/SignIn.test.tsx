// @vitest-environment jsdom
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';

import {stubFetch} from '@/test/hub-stubs.ts';

import {SignIn} from './SignIn.tsx';
import {getHubToken} from './token.ts';

function show() {
  const onSignedIn = vi.fn<() => void>();
  render(<SignIn onSignedIn={onSignedIn} />);
  return onSignedIn;
}
const enter = (token: string) =>
  fireEvent.change(screen.getByLabelText('Hub token'), {
    target: {value: token},
  });
/** Presses the form's button, and lets the hub's answer arrive. */
const connect = () => act(async () => screen.getByRole('button').click());

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('SignIn', () => {
  it('stores a token the hub accepts', async () => {
    const calls = stubFetch(() => ({status: 200, body: {}}));
    const onSignedIn = show();
    enter(' good-token ');
    await connect();
    expect(calls.map(call => call.url)).toEqual(['/api/v1/system']);
    expect(new Headers(calls[0].init.headers).get('Authorization')).toBe(
      'Bearer good-token',
    );
    expect(getHubToken()).toBe('good-token');
    expect(onSignedIn).toHaveBeenCalledOnce();
  });

  it.each([
    ['rejects the token', 401, 'The hub did not accept that token.'],
    ['fails', 500, 'The hub returned an error. Try again.'],
    [
      'cannot be reached',
      null,
      'Could not reach the hub. Check that it is running.',
    ],
  ])('stores nothing when the hub %s', async (_case, status, message) => {
    stubFetch(() => {
      if (status === null) throw new TypeError('Failed to fetch');
      return {status};
    });
    const onSignedIn = show();
    enter('some-token');
    await connect();
    expect(screen.getByRole('alert').textContent).toBe(message);
    expect(getHubToken()).toBeNull();
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('clears the error on the next try', async () => {
    let status = 401;
    stubFetch(() => ({status}));
    show();
    enter('some-token');
    await connect();
    status = 200;
    await connect();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends nothing for a blank token', () => {
    const calls = stubFetch(() => ({status: 200}));
    show();
    enter('  ');
    expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(true);
    fireEvent.submit(screen.getByLabelText('Hub token'));
    expect(calls).toEqual([]);
  });

  it('takes no second try while the hub is checking the first', async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal(
      'fetch',
      () => new Promise<Response>(resolve => (answer = resolve)),
    );
    show();
    enter('some-token');
    await connect();
    const button = screen.getByRole<HTMLButtonElement>('button');
    expect(button.textContent).toBe('Connecting…');
    expect(button.disabled).toBe(true);
    await act(async () => answer(new Response(null, {status: 500})));
    expect(button.disabled).toBe(false);
  });
});
