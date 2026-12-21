// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';

import type {Draft, Shape, Values} from './draft.ts';
import {GapMenu} from './GapMenu.tsx';
import {phrasebookFromHub} from './phrasebook.ts';
import type {Opener} from './sentence.ts';

// A pump the hub runs for at most 90 seconds, a reading from 0 to 100 and one
// with no fixed range.
const PHRASEBOOK = phrasebookFromHub([
  {
    id: 'tank',
    name: 'Tank',
    kind: 'sensor',
    partTypeId: 'level',
    readings: [{property: 'level', unit: '%'}],
    actorState: null,
  },
  {
    id: 'air',
    name: 'Air',
    kind: 'sensor',
    partTypeId: 'temperature',
    readings: [{property: 'temperature', unit: '°C'}],
    actorState: null,
  },
  {
    id: 'pump',
    name: 'Plant pump',
    kind: 'actor',
    partTypeId: 'pump',
    readings: [],
    actorState: {safeState: 'off', maxRunSeconds: 90},
  },
]);

const draft = (shape: Shape, values: Values): Draft => ({
  id: 'r1',
  shape,
  values,
});

/** Opens a menu on a draft, and returns the spy its changes go to. */
function openMenu(
  on: Draft,
  gap: Opener['gap'],
  menu: Opener['menu'],
  phrasebook = PHRASEBOOK,
) {
  const onChange = vi.fn<(draft: Draft) => void>();
  render(
    <GapMenu
      draft={on}
      open={{gap, menu}}
      phrasebook={phrasebook}
      onChange={onChange}
    />,
  );
  return onChange;
}

const choices = () =>
  screen.getAllByRole('button').map(button => button.textContent);
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', {name}));
const type = (field: HTMLElement, text: string) =>
  fireEvent.change(field, {target: {value: text}});
/** The field of a time menu, which has no role to find it by. */
const timeField = () => document.querySelector<HTMLElement>('input')!;

afterEach(cleanup);

describe('run length menu', () => {
  const run = draft('at', {
    at: '07:00',
    command: {part: 'pump', value: 'on', for: null},
  });

  it("offers only the presets within the part's limit", () => {
    openMenu(run, 'command', 'duration');
    expect(choices()).toEqual(['10 secs', '30 secs', '1 min', 'Done']);
  });

  it('sets the preset picked, and keeps the rest of the rule', () => {
    const onChange = openMenu(run, 'command', 'duration');
    press('30 secs');
    expect(onChange.mock.calls).toEqual([
      [
        draft('at', {
          at: '07:00',
          command: {part: 'pump', value: 'on', for: '30s'},
        }),
      ],
    ]);
  });

  it('refuses a typed run over the limit', () => {
    const onChange = openMenu(run, 'command', 'duration');
    type(screen.getByRole('spinbutton'), '91');
    press('Done');
    expect(screen.getByText(/^Enter a duration up to/).textContent).toBe(
      'Enter a duration up to 1 min 30 secs.',
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('counts the chosen unit toward the limit', () => {
    const onChange = openMenu(run, 'command', 'duration');
    type(screen.getByRole('spinbutton'), '2');
    type(screen.getByRole('combobox', {name: 'Unit'}), 'm');
    press('Done');
    expect(onChange).not.toHaveBeenCalled();
    type(screen.getByRole('spinbutton'), '1');
    press('Done');
    expect(onChange.mock.calls[0][0].values.command?.for).toBe('1m');
  });

  it.each(['', '0', '1.5', '-5'])('refuses %j as a length', text => {
    const onChange = openMenu(run, 'command', 'duration');
    type(screen.getByRole('spinbutton'), text);
    // Submitted directly, since the browser itself stops some of these.
    fireEvent.submit(screen.getByRole('spinbutton'));
    expect(screen.getByText('Enter a whole number above 0.')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('interval menu', () => {
  it('has no limit', () => {
    const onChange = openMenu(draft('every', {}), 'every', 'duration');
    type(screen.getByRole('spinbutton'), '48');
    type(screen.getByRole('combobox', {name: 'Unit'}), 'h');
    press('Done');
    expect(onChange.mock.calls).toEqual([[draft('every', {every: '48h'})]]);
  });
});

describe('value menu', () => {
  const target = {part: 'pump', value: 'off'};

  it('offers a keep rule only the value the part can hold', () => {
    openMenu(draft('while', {verb: 'keep', target}), 'target', 'value');
    expect(choices()).toEqual(['off']);
  });

  it("offers a never rule anything but the part's usual value", () => {
    openMenu(draft('while', {verb: 'never', target}), 'target', 'value');
    expect(choices()).toEqual(['run']);
  });

  it('offers a command every value', () => {
    openMenu(draft('at', {command: target}), 'command', 'value');
    expect(choices()).toEqual(['run', 'stop']);
  });

  it('asks how long when a command changes to a value the part cannot hold', () => {
    const onChange = openMenu(
      draft('at', {command: target}),
      'command',
      'value',
    );
    press('run');
    expect(onChange.mock.calls).toEqual([
      [draft('at', {command: {part: 'pump', value: 'on', for: null}})],
    ]);
  });
});

describe('part menu', () => {
  it.each([
    ['keep', 'off'],
    ['never', 'on'],
  ] as const)('starts a %s rule at %s', (verb, value) => {
    const onChange = openMenu(draft('while', {verb}), 'target', 'part');
    press('Plant pump');
    expect(onChange.mock.calls).toEqual([
      [draft('while', {verb, target: {part: 'pump', value}})],
    ]);
  });
});

describe('command menu', () => {
  it('offers a value the part cannot hold only with a length', () => {
    openMenu(draft('at', {}), 'command', 'command');
    expect(choices()).toEqual(['run Plant pump for …', 'stop Plant pump']);
  });

  it('offers a value both ways when the part has no limit', () => {
    const pump = {...PHRASEBOOK.controls[0], maxRunSeconds: undefined};
    openMenu(draft('at', {}), 'command', 'command', {
      ...PHRASEBOOK,
      controls: [pump],
    });
    expect(choices()).toEqual([
      'run Plant pump',
      'run Plant pump for …',
      'stop Plant pump',
    ]);
  });

  it('leaves the length open when "for …" is picked', () => {
    const onChange = openMenu(draft('at', {at: '07:00'}), 'command', 'command');
    press('run Plant pump for …');
    expect(onChange.mock.calls).toEqual([
      [
        draft('at', {
          at: '07:00',
          command: {part: 'pump', value: 'on', for: null},
        }),
      ],
    ]);
  });
});

describe('condition menus', () => {
  const tankLow = {reading: 'tank', op: 'below', number: 15} as const;
  const airHot = {reading: 'air', op: 'above', number: 30} as const;

  it('offers every reading below and above', () => {
    openMenu(draft('while', {}), 'condition', 'condition');
    expect(choices()).toEqual([
      'Tank level is below …',
      'Tank level is above …',
      'Air temperature is below …',
      'Air temperature is above …',
    ]);
  });

  // A draft keeps the values of gaps its sentence does not show, so one can
  // hold both conditions.
  it.each([
    ['condition', {condition: {reading: 'air', op: 'above'}, onlyIf: airHot}],
    ['onlyIf', {condition: tankLow, onlyIf: {reading: 'air', op: 'above'}}],
  ] as const)('sets only the %s it was opened from', (gap, values) => {
    const onChange = openMenu(
      draft('every', {condition: tankLow, onlyIf: airHot}),
      gap,
      'condition',
    );
    press('Air temperature is above …');
    expect(onChange.mock.calls).toEqual([[draft('every', values)]]);
  });

  it('changes the comparison and keeps the number', () => {
    const onChange = openMenu(
      draft('while', {condition: tankLow}),
      'condition',
      'op',
    );
    press('is above');
    expect(onChange.mock.calls).toEqual([
      [draft('while', {condition: {...tankLow, op: 'above'}})],
    ]);
  });

  it('sets the number', () => {
    const onChange = openMenu(
      draft('while', {condition: tankLow}),
      'condition',
      'number',
    );
    type(screen.getByRole('spinbutton'), '0');
    press('Done');
    expect(onChange.mock.calls).toEqual([
      [draft('while', {condition: {...tankLow, number: 0}})],
    ]);
  });

  it.each([
    ['', 'Enter a number.'],
    ['-1', 'Enter a number from 0 to 100.'],
    ['101', 'Enter a number from 0 to 100.'],
  ])('refuses %j as a percentage', (text, message) => {
    const onChange = openMenu(
      draft('while', {condition: tankLow}),
      'condition',
      'number',
    );
    type(screen.getByRole('spinbutton'), text);
    press('Done');
    expect(screen.getByText(message)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes any number for a reading with no fixed range', () => {
    const onChange = openMenu(
      draft('while', {condition: airHot}),
      'condition',
      'number',
    );
    type(screen.getByRole('spinbutton'), '-10');
    press('Done');
    expect(onChange.mock.calls[0][0].values.condition?.number).toBe(-10);
  });
});

describe('verb menu', () => {
  it('sets the verb and keeps the rest of the rule', () => {
    const target = {part: 'pump', value: 'off'};
    const onChange = openMenu(
      draft('while', {verb: 'keep', target}),
      'verb',
      'verb',
    );
    press('keep alert a message on');
    expect(onChange.mock.calls).toEqual([
      [draft('while', {verb: 'alert', target})],
    ]);
  });
});

describe('time menu', () => {
  it('sets the time', () => {
    const onChange = openMenu(draft('at', {}), 'at', 'time');
    type(timeField(), '07:30');
    press('Done');
    expect(onChange.mock.calls).toEqual([[draft('at', {at: '07:30'})]]);
  });

  it('refuses an empty time', () => {
    const onChange = openMenu(draft('at', {}), 'at', 'time');
    press('Done');
    expect(screen.getByText('Enter a time.')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('message menu', () => {
  it('sets the message without the spaces around it', () => {
    const onChange = openMenu(draft('while', {}), 'message', 'message');
    type(screen.getByRole('textbox'), ' Tank is low ');
    press('Done');
    expect(onChange.mock.calls).toEqual([
      [draft('while', {message: 'Tank is low'})],
    ]);
  });

  it('refuses a blank message', () => {
    const onChange = openMenu(draft('while', {}), 'message', 'message');
    type(screen.getByRole('textbox'), '  ');
    press('Done');
    expect(screen.getByText('Enter a message.')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });
});
