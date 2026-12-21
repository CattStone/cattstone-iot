// @vitest-environment jsdom
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';

import {Control} from './Control.tsx';
import type {Metric, Part, SetControl} from './types.ts';

const BRIGHTNESS: Metric = {
  id: 'brightness',
  label: 'Brightness',
  kind: 'control',
  value: 70,
  unit: '%',
  min: 10,
  max: 90,
  writable: true,
  history: [],
};
const POWER: Metric = {
  id: 'power',
  label: 'Power',
  kind: 'control',
  value: 'off',
  options: [
    {value: 'off', label: 'Off'},
    {value: 'on', label: 'On'},
  ],
  writable: true,
  history: [],
};
const LAMP: Part = {
  id: 'lamp',
  name: 'Lamp',
  type: 'Grow light',
  kind: 'actor',
  status: 'online',
  budId: 'bud-1',
  socket: 'd1',
  usedBy: [],
  metrics: [BRIGHTNESS, POWER],
};

const fakeCommit = () => vi.fn<SetControl>().mockResolvedValue();

function control(metric: Metric, commit: SetControl, disabled = false) {
  return (
    <Control part={LAMP} metric={metric} disabled={disabled} commit={commit} />
  );
}

const box = () =>
  screen.getByRole<HTMLInputElement>('spinbutton', {
    name: 'Set Lamp: Brightness',
  });
const type = (text: string) => fireEvent.change(box(), {target: {value: text}});
/** Presses Set, and lets the command it sends finish. */
const pressSet = () =>
  act(async () => screen.getByRole('button', {name: 'Set'}).click());

afterEach(cleanup);

describe('Control', () => {
  it('shows a metric that cannot be set as text', () => {
    render(control({...BRIGHTNESS, writable: false}, fakeCommit()));
    expect(screen.getByText('70 %')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends the chosen option', async () => {
    const commit = fakeCommit();
    render(control(POWER, commit));
    fireEvent.click(screen.getByRole('combobox', {name: 'Set Lamp: Power'}));
    const on = await screen.findByRole('option', {name: 'On'});
    // The menu ignores a click that did not start on the option.
    fireEvent.pointerDown(on);
    fireEvent.click(on);
    expect(commit.mock.calls).toEqual([['lamp', 'power', 'on']]);
  });

  it('sends a typed number', async () => {
    const commit = fakeCommit();
    render(control(BRIGHTNESS, commit));
    type('40');
    await pressSet();
    expect(commit.mock.calls).toEqual([['lamp', 'brightness', 40]]);
  });

  it.each(['9', '91'])('sends nothing for %s, out of range', async text => {
    const commit = fakeCommit();
    render(control(BRIGHTNESS, commit));
    type(text);
    await pressSet();
    expect(commit).not.toHaveBeenCalled();
  });

  it('can be disabled', () => {
    render(control(BRIGHTNESS, fakeCommit(), true));
    expect(box().disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>('button', {name: 'Set'}).disabled,
    ).toBe(true);
    cleanup();
    render(control(POWER, fakeCommit(), true));
    expect(screen.getByRole<HTMLButtonElement>('combobox').disabled).toBe(true);
  });

  it('sends nothing for an empty box', async () => {
    const commit = fakeCommit();
    render(control({...BRIGHTNESS, min: 0}, commit));
    type('');
    await pressSet();
    expect(commit).not.toHaveBeenCalled();
  });

  it("follows the part's value while nobody is editing it", () => {
    const {rerender} = render(control(BRIGHTNESS, fakeCommit()));
    rerender(control({...BRIGHTNESS, value: 20}, fakeCommit()));
    expect(box().value).toBe('20');
  });

  it("keeps a typed number when the part's value changes", () => {
    const {rerender} = render(control(BRIGHTNESS, fakeCommit()));
    type('40');
    rerender(control({...BRIGHTNESS, value: 20}, fakeCommit()));
    expect(box().value).toBe('40');
  });

  it("follows the part's value again once a number is sent", async () => {
    const {rerender} = render(control(BRIGHTNESS, fakeCommit()));
    type('40');
    await pressSet();
    rerender(control({...BRIGHTNESS, value: 20}, fakeCommit()));
    expect(box().value).toBe('20');
  });
});
