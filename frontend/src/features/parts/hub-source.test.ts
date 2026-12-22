import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {setHubToken} from '@/features/hub/token.ts';
import {stubBrowser, stubFetch} from '@/test/hub-stubs.ts';

import {createHubPartsSource} from './hub-source.ts';

const SPACE = {
  generatedAt: '2026-01-01T12:00:00Z',
  hub: {hubId: 'hub-1', name: 'Kitchen hub'},
  buds: [
    {id: 'bud-1', name: 'Shelf bud', online: true, partIds: ['soil', 'pump']},
  ],
  parts: [
    {
      id: 'soil',
      name: 'Soil',
      kind: 'sensor',
      partTypeId: 'soil_moisture',
      budId: 'bud-1',
      online: true,
      buildIds: ['fern'],
      readings: [{property: 'moisture', value: 42, unit: '%', reason: null}],
      actorState: null,
    },
    {
      id: 'pump',
      name: 'Pump',
      kind: 'actor',
      partTypeId: 'water-pump',
      budId: 'bud-1',
      online: false,
      buildIds: [],
      readings: [],
      actorState: {
        desired: 'off',
        reported: 'off',
        pending: false,
        safeState: 'off',
        maxRunSeconds: 30,
      },
    },
  ],
  builds: [{id: 'fern', name: 'Fern', partIds: ['soil', 'pump']}],
  faults: [{message: 'Pump is offline.'}],
};

const HISTORY = {
  points: [
    {at: '2026-01-01T01:00:00Z', value: 35, source: 'system'},
    {at: '2026-01-01T11:00:00Z', value: 40, source: 'person'},
  ],
};

/** Answers a history request as the hub does, with the points in its range. */
function historyIn(url: string, points = HISTORY.points) {
  const query = new URL(url, 'http://hub').searchParams;
  const from = Date.parse(query.get('from') ?? '');
  const to = Date.parse(query.get('to') ?? '');
  return {
    points: points.filter(point => {
      const at = Date.parse(point.at);
      return at >= from && at <= to;
    }),
  };
}

describe('createHubPartsSource', () => {
  beforeEach(() => {
    stubBrowser();
    setHubToken('token-for-tests');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('turns the hub space into a snapshot', async () => {
    stubFetch(url => ({
      status: 200,
      body: url.startsWith('/api/v1/space') ? SPACE : historyIn(url),
    }));
    const snapshot = await createHubPartsSource().getSnapshot();

    const [soil, pump] = snapshot.parts;
    expect(soil).toMatchObject({
      type: 'Soil moisture',
      status: 'online',
      usedBy: ['Fern'],
    });
    expect(soil.metrics[0]).toMatchObject({
      label: 'Moisture',
      value: 42,
      format: 'level',
      max: 100,
    });
    expect(soil.metrics[0].history).toEqual([
      {at: '2026-01-01T01:00:00Z', value: 35},
      {at: '2026-01-01T11:00:00Z', value: 40},
    ]);
    expect(pump).toMatchObject({type: 'Water pump', status: 'offline'});
    expect(pump.metrics[0]).toMatchObject({id: 'power', writable: true});
    expect(pump.metrics[0].history[1].source).toBe('person');

    expect(snapshot.buds[0].fallbackActions).toEqual([
      'Turn pump off if the hub connection is lost',
      'Limit pump to 30 seconds per run',
    ]);
    expect(snapshot.routines).toEqual([
      {
        id: 'fern',
        name: 'Fern',
        partIds: ['soil', 'pump'],
        automationIds: [],
      },
    ]);
    expect(snapshot.notices).toEqual(['Pump is offline.']);
  });

  it('asks for the last day in two halves that meet without overlap', async () => {
    const calls = stubFetch(url => ({
      status: 200,
      body: url.startsWith('/api/v1/space') ? SPACE : historyIn(url),
    }));
    await createHubPartsSource().getSnapshot();

    const ranges = calls
      .map(call => new URL(call.url, 'http://hub'))
      .filter(url => url.pathname === '/api/v1/parts/soil/readings')
      .map(url => [url.searchParams.get('from'), url.searchParams.get('to')]);
    expect(ranges).toEqual([
      ['2025-12-31T12:00:00.000Z', '2026-01-01T00:00:00.000Z'],
      ['2026-01-01T00:00:00.001Z', '2026-01-01T12:00:00.000Z'],
    ]);
  });

  describe('on a later snapshot', () => {
    /** Serves the space as of `now`, and the points in each requested range. */
    function hubAt(clock: {now: string; points: typeof HISTORY.points}) {
      return stubFetch(url => ({
        status: 200,
        body: url.startsWith('/api/v1/space')
          ? {...SPACE, generatedAt: clock.now}
          : historyIn(url, clock.points),
      }));
    }

    const soilRanges = (calls: {url: string}[]) =>
      calls
        .map(call => new URL(call.url, 'http://hub'))
        .filter(url => url.pathname === '/api/v1/parts/soil/readings')
        .map(url => [url.searchParams.get('from'), url.searchParams.get('to')]);

    it('asks only for points since the last snapshot', async () => {
      const clock = {now: '2026-01-01T12:00:00Z', points: HISTORY.points};
      const calls = hubAt(clock);
      const source = createHubPartsSource();
      await source.getSnapshot();
      clock.now = '2026-01-01T12:00:05Z';
      clock.points = [
        ...HISTORY.points,
        {at: '2026-01-01T12:00:03Z', value: 41, source: 'system'},
      ];
      const snapshot = await source.getSnapshot();

      expect(soilRanges(calls).at(-1)).toEqual([
        '2026-01-01T12:00:00.001Z',
        '2026-01-01T12:00:05.000Z',
      ]);
      expect(soilRanges(calls)).toHaveLength(3);
      expect(snapshot.parts[0].metrics[0].history.map(p => p.value)).toEqual([
        35, 40, 41,
      ]);
    });

    it('drops points older than a day', async () => {
      const clock = {now: '2026-01-01T12:00:00Z', points: HISTORY.points};
      hubAt(clock);
      const source = createHubPartsSource();
      await source.getSnapshot();
      clock.now = '2026-01-02T02:00:00Z';
      const snapshot = await source.getSnapshot();

      expect(snapshot.parts[0].metrics[0].history.map(p => p.at)).toEqual([
        '2026-01-01T11:00:00Z',
      ]);
    });

    it("keeps a part's history when its refresh fails", async () => {
      const source = createHubPartsSource();
      hubAt({now: '2026-01-01T12:00:00Z', points: HISTORY.points});
      await source.getSnapshot();
      stubFetch(url =>
        url.startsWith('/api/v1/space')
          ? {status: 200, body: {...SPACE, generatedAt: '2026-01-01T12:00:05Z'}}
          : {status: 500, body: {}},
      );
      const snapshot = await source.getSnapshot();

      expect(snapshot.parts[0].metrics[0].history).toHaveLength(2);
    });

    it('reloads the whole day when a refresh returns a full page', async () => {
      const clock = {now: '2026-01-01T12:00:00Z', points: HISTORY.points};
      const calls = hubAt(clock);
      const source = createHubPartsSource();
      await source.getSnapshot();
      clock.now = '2026-01-02T04:00:00Z';
      clock.points = Array.from({length: 2000}, (_, i) => ({
        at: new Date(
          Date.parse('2026-01-01T12:00:01Z') + i * 1000,
        ).toISOString(),
        value: 50,
        source: 'system',
      }));
      await source.getSnapshot();

      expect(soilRanges(calls).slice(3)).toEqual([
        ['2026-01-01T04:00:00.000Z', '2026-01-01T16:00:00.000Z'],
        ['2026-01-01T16:00:00.001Z', '2026-01-02T04:00:00.000Z'],
      ]);
    });
  });

  it("shows a part with no history when its history doesn't load", async () => {
    stubFetch(url =>
      url.startsWith('/api/v1/space')
        ? {status: 200, body: SPACE}
        : {status: 500, body: {}},
    );
    const snapshot = await createHubPartsSource().getSnapshot();
    expect(snapshot.parts[0].metrics[0].history).toEqual([]);
  });

  it('waits for the hub to settle a command the bud is slow to confirm', async () => {
    vi.useFakeTimers();
    try {
      // The hub expires an unconfirmed command after 10 s.
      const startedAt = Date.now();
      stubFetch(() => ({
        status: 200,
        body:
          Date.now() - startedAt < 10_000
            ? {id: 'c1', status: 'pending', reason: null}
            : {id: 'c1', status: 'expired', reason: 'not_confirmed_in_time'},
      }));
      const result = createHubPartsSource().setControl('pump', 'power', 'off');
      const settled = expect(result).rejects.toThrow(
        'The bud did not confirm in time, so the hub cancelled the request.',
      );
      await vi.advanceTimersByTimeAsync(12_000);
      await settled;
    } finally {
      vi.useRealTimers();
    }
  });

  it('explains why the bud refused a command', async () => {
    stubFetch(() => ({
      status: 200,
      body: {id: 'c1', status: 'failed', reason: 'bud_offline'},
    }));
    await expect(
      createHubPartsSource().setControl('pump', 'power', 'off'),
    ).rejects.toThrow('The bud went offline before it confirmed.');
  });
});
