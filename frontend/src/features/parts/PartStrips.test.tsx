// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';

import {PartStrips} from './PartStrips.tsx';
import type {ConnectionStatus, Part, SetControl} from './types.ts';

const FROM = Date.parse('2026-01-01T12:00:00Z');
const TO = Date.parse('2026-01-01T13:00:00Z');

const lamp = (status: ConnectionStatus): Part => ({
  id: 'lamp',
  name: 'Lamp',
  type: 'Grow light',
  kind: 'actor',
  status,
  budId: 'bud-1',
  socket: 'd1',
  usedBy: [],
  metrics: [
    {
      id: 'brightness',
      label: 'Brightness',
      kind: 'control',
      value: 70,
      unit: '%',
      writable: true,
      history: [
        {at: '2026-01-01T12:10:00Z', value: 30},
        {at: '2026-01-01T12:40:00Z', value: 70},
      ],
    },
  ],
});

function show({
  status = 'online',
  cursor = null,
  disabled = false,
}: {
  status?: ConnectionStatus;
  cursor?: number | null;
  disabled?: boolean;
}) {
  render(
    <PartStrips
      part={lamp(status)}
      from={FROM}
      to={TO}
      cursor={cursor}
      disabled={disabled}
      commit={vi.fn<SetControl>()}
    />,
  );
}
const box = () => screen.getByRole<HTMLInputElement>('spinbutton');

afterEach(cleanup);

describe('PartStrips', () => {
  it('lets an online part be controlled', () => {
    show({});
    expect(box().disabled).toBe(false);
  });

  it.each(['offline', 'unknown'] as const)(
    'disables the controls of an %s part',
    status => {
      show({status});
      expect(box().disabled).toBe(true);
    },
  );

  it('disables the controls while another command is pending', () => {
    show({disabled: true});
    expect(box().disabled).toBe(true);
  });

  it('shows the value at the history cursor in place of the control', () => {
    show({cursor: Date.parse('2026-01-01T12:20:00Z')});
    expect(screen.getByText('30 %')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button', {name: 'Set'})).toBeNull();
  });
});
