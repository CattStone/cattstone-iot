import {describe, expect, it} from 'vitest';

import type {Routine} from '@/features/routines/routines.ts';

import {groupByRoutine} from './grouping.ts';

const automation = (id: string) => ({id, name: id, rules: []});
const routine = (id: string, automationIds: string[] = []): Routine => ({
  id,
  name: id,
  partIds: [],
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
