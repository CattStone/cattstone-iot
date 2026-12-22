import {describe, expect, it} from 'vitest';

import type {Routine} from '@/features/routines/routines.ts';

import {groupByRoutine, partGroups} from './grouping.ts';

const automation = (id: string) => ({id, name: id, rules: []});
const routine = (
  id: string,
  automationIds: string[] = [],
  partIds: string[] = [],
): Routine => ({
  id,
  name: id,
  partIds,
  automationIds,
});

/** Each group as its routine's id and its automations' ids. */
const grouped = (automationIds: string[], routines: Routine[]) =>
  groupByRoutine(automationIds.map(automation), routines).map(group => [
    group.routine?.id ?? null,
    group.automations.map(a => a.id),
  ]);

describe('groupByRoutine', () => {
  it('keeps empty routines and puts the unplaced last', () => {
    const routines = [routine('fern', ['water']), routine('shelf')];
    expect(grouped(['lights', 'water'], routines)).toStrictEqual([
      ['fern', ['water']],
      ['shelf', []],
      [null, ['lights']],
    ]);
  });

  it('leaves out the last group when every automation is placed', () => {
    const routines = [routine('fern', ['water']), routine('shelf')];
    expect(grouped(['water'], routines)).toStrictEqual([
      ['fern', ['water']],
      ['shelf', []],
    ]);
  });

  it('puts the unplaced under the only routine', () => {
    expect(grouped(['water'], [routine('fern')])).toStrictEqual([
      ['fern', ['water']],
    ]);
  });

  it('ignores placements of automations that are gone', () => {
    expect(grouped([], [routine('fern', ['gone'])])).toStrictEqual([
      ['fern', []],
    ]);
  });

  it('gives one group when there are no routines', () => {
    expect(grouped([], [])).toStrictEqual([[null, []]]);
  });
});

describe('partGroups', () => {
  const fern = routine('fern', [], ['soil', 'tank']);
  const shelf = routine('shelf', [], ['tank', 'air']);
  const parts = ['soil', 'air', 'tank', 'door'].map(id => ({id}));

  /** The listed ids, then each held back group as its name and ids. */
  const split = (current: Routine | null, currentId?: string) => {
    const scope = {routine: current, routines: [fern, shelf]};
    const {listed, more} = partGroups(parts, scope, currentId);
    return [
      listed.map(p => p.id),
      ...more.map(group => [group.name, group.parts.map(p => p.id)]),
    ];
  };

  it("lists the routine's parts and holds each other one back once", () => {
    expect(split(fern)).toStrictEqual([
      ['soil', 'tank'],
      ['shelf', ['air']],
      ['other parts', ['door']],
    ]);
  });

  it('lists the current part whichever routine it is in', () => {
    expect(split(fern, 'air')).toStrictEqual([
      ['soil', 'air', 'tank'],
      ['other parts', ['door']],
    ]);
  });

  it('lists everything when the routine has no part that fits', () => {
    const all = parts.map(p => p.id);
    expect(split(null, 'air')).toStrictEqual([all]);
    expect(split(routine('empty'))).toStrictEqual([all]);
  });
});
