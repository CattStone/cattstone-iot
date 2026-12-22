import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {setHubToken} from '@/features/hub/token.ts';
import {stubBrowser, stubFetch, stubStorage} from '@/test/hub-stubs.ts';

import {hubRoutines} from './hub-routines.ts';
import {localRoutines, SAMPLE_ROUTINES} from './local-routines.ts';
import {withPlacement, type Routine} from './routines.ts';

const routine = (id: string, automationIds: string[] = []): Routine => ({
  id,
  name: id,
  partIds: [],
  automationIds,
});

afterEach(() => vi.unstubAllGlobals());

describe('withPlacement', () => {
  const routines = [routine('fern', ['water', 'mist']), routine('shelf')];

  it('moves an automation out of its old routine', () => {
    expect(withPlacement(routines, 'water', 'shelf')).toStrictEqual([
      routine('fern', ['mist']),
      routine('shelf', ['water']),
    ]);
  });

  it('leaves an automation in no routine when given null', () => {
    expect(withPlacement(routines, 'water', null)).toStrictEqual([
      routine('fern', ['mist']),
      routine('shelf'),
    ]);
  });
});

describe('localRoutines', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = stubStorage('localStorage');
  });
  const automationIds = () =>
    localRoutines.initial()?.map(r => r.automationIds);

  it('keeps a placement across a reload', async () => {
    expect(automationIds()).toStrictEqual([['water-fern'], []]);
    await localRoutines.place?.('water-fern', 'shelf');
    expect(automationIds()).toStrictEqual([[], ['water-fern']]);
  });

  it('starts from the sample when it cannot read what is stored', () => {
    const unreadable = [
      'not json',
      '{"version":2,"routines":[]}',
      '{"version":1}',
      '{"version":1,"routines":[{"id":"fern"}]}',
    ];
    for (const stored of unreadable) {
      store.set('mitty-routines', stored);
      expect(localRoutines.initial()).toBe(SAMPLE_ROUTINES);
    }
  });

  it('works without localStorage', async () => {
    vi.unstubAllGlobals();
    await localRoutines.place?.('water-fern', 'shelf');
    expect(localRoutines.initial()).toBe(SAMPLE_ROUTINES);
  });
});

describe('hubRoutines', () => {
  it("reads the hub's builds and offers no placing", async () => {
    stubBrowser();
    setHubToken('token-for-tests');
    const fern = {id: 'fern', name: 'Fern', partIds: ['tank']};
    stubFetch(() => ({
      status: 200,
      body: {builds: [{...fern, actionIds: ['water-fern']}]},
    }));
    expect(await hubRoutines.load()).toStrictEqual([
      {...fern, automationIds: []},
    ]);
    expect(hubRoutines.place).toBeUndefined();
  });
});
