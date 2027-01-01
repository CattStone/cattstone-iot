import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {HubError} from '@/features/hub/request.ts';
import {HubAuthError, setHubToken} from '@/features/hub/token.ts';
import {stubBrowser, stubFetch} from '@/test/hub-stubs.ts';

import {createHubPartsSource, MANUAL_RUN_SECONDS} from './hub-source.ts';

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

const POINTS = [
  {at: '2026-01-01T01:00:00Z', value: 35, source: 'system'},
  {at: '2026-01-01T11:00:00Z', value: 40, source: 'person'},
];

/** The space as the hub reports it at `generatedAt`. */
const spaceAt = (generatedAt: string) => ({...SPACE, generatedAt});

/** Answers a history request as the hub does, with the points in its range. */
function historyIn(url: string, points: typeof POINTS) {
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

interface Hub {
  space: object;
  points: typeof POINTS;
  /** Replaces every history answer, such as with an error status. */
  history?: {status: number; body?: unknown};
  command?: unknown;
}

/**
 * Stands in for the hub, answering each request from `hub`, which a test can
 * change between snapshots. Returns the hub and the calls made.
 */
function stubHub(options: Partial<Hub> = {}) {
  const hub: Hub = {space: SPACE, points: POINTS, ...options};
  const calls = stubFetch(url => {
    const {pathname} = new URL(url, 'http://hub');
    if (pathname === '/api/v1/space') return {status: 200, body: hub.space};
    if (pathname.includes('/commands')) return {status: 200, body: hub.command};
    return hub.history ?? {status: 200, body: historyIn(url, hub.points)};
  });
  return {hub, calls};
}

/** The ranges of the soil sensor's history requests, in order. */
const soilRanges = (calls: {url: string}[]) =>
  calls
    .map(call => new URL(call.url, 'http://hub'))
    .filter(url => url.pathname === '/api/v1/parts/soil/readings')
    .map(url => [url.searchParams.get('from'), url.searchParams.get('to')]);

const reply = (status: string | undefined, reason: string | null = null) => ({
  id: 'c1',
  status,
  reason,
});

describe('createHubPartsSource', () => {
  beforeEach(() => {
    stubBrowser();
    setHubToken('token-for-tests');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('getSnapshot', () => {
    it('turns the hub space into a snapshot', async () => {
      stubHub();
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
        {id: 'fern', name: 'Fern', partIds: ['soil', 'pump']},
      ]);
      expect(snapshot.notices).toEqual(['Pump is offline.']);
    });

    describe('part status', () => {
      const neverReported = {
        ...SPACE.parts[0],
        readings: [
          {
            property: 'moisture',
            value: null,
            unit: '%',
            reason: 'never_reported',
          },
        ],
      };

      async function statusOf(part: typeof neverReported) {
        stubHub({space: {...SPACE, parts: [part]}});
        const snapshot = await createHubPartsSource().getSnapshot();
        return snapshot.parts[0].status;
      }

      it('is unknown for a sensor that has never reported', async () => {
        expect(await statusOf(neverReported)).toBe('unknown');
      });

      it('is offline when the hub reports the part offline', async () => {
        expect(await statusOf({...neverReported, online: false})).toBe(
          'offline',
        );
      });
    });

    describe('history', () => {
      it('asks for the last day in two halves that meet without overlap', async () => {
        const {calls} = stubHub();
        await createHubPartsSource().getSnapshot();

        expect(soilRanges(calls)).toEqual([
          ['2025-12-31T12:00:00.000Z', '2026-01-01T00:00:00.000Z'],
          ['2026-01-01T00:00:00.001Z', '2026-01-01T12:00:00.000Z'],
        ]);
      });

      it("shows a part with no history when its history doesn't load", async () => {
        stubHub({history: {status: 500, body: {}}});
        const snapshot = await createHubPartsSource().getSnapshot();
        expect(snapshot.parts[0].metrics[0].history).toEqual([]);
      });

      describe('on a later snapshot', () => {
        it('asks only for points since the last snapshot', async () => {
          const {hub, calls} = stubHub();
          const source = createHubPartsSource();
          await source.getSnapshot();
          hub.space = spaceAt('2026-01-01T12:00:05Z');
          hub.points = [
            ...POINTS,
            {at: '2026-01-01T12:00:03Z', value: 41, source: 'system'},
          ];
          const snapshot = await source.getSnapshot();

          expect(soilRanges(calls).slice(2)).toEqual([
            ['2026-01-01T12:00:00.001Z', '2026-01-01T12:00:05.000Z'],
          ]);
          expect(
            snapshot.parts[0].metrics[0].history.map(p => p.value),
          ).toEqual([35, 40, 41]);
        });

        it('drops points older than a day', async () => {
          const {hub} = stubHub();
          const source = createHubPartsSource();
          await source.getSnapshot();
          hub.space = spaceAt('2026-01-02T02:00:00Z');
          const snapshot = await source.getSnapshot();

          expect(snapshot.parts[0].metrics[0].history.map(p => p.at)).toEqual([
            '2026-01-01T11:00:00Z',
          ]);
        });

        it("keeps a part's history when its refresh fails", async () => {
          const {hub} = stubHub();
          const source = createHubPartsSource();
          await source.getSnapshot();
          hub.space = spaceAt('2026-01-01T12:00:05Z');
          hub.history = {status: 500, body: {}};
          const snapshot = await source.getSnapshot();

          expect(snapshot.parts[0].metrics[0].history).toHaveLength(2);
        });

        it('reloads the whole day when a refresh returns a full page', async () => {
          const {hub, calls} = stubHub();
          const source = createHubPartsSource();
          await source.getSnapshot();
          hub.space = spaceAt('2026-01-02T04:00:00Z');
          hub.points = Array.from({length: 2000}, (_, i) => ({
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
    });

    describe('rejects', () => {
      it('when the space does not load', async () => {
        stubFetch(() => ({status: 500, body: {message: 'Hub is starting.'}}));
        await expect(createHubPartsSource().getSnapshot()).rejects.toThrow(
          HubError,
        );
      });

      it('when a history request is unauthorized', async () => {
        stubHub({history: {status: 401, body: {}}});
        await expect(createHubPartsSource().getSnapshot()).rejects.toThrow(
          HubAuthError,
        );
      });

      it('when a history request fails after the page aborts', async () => {
        const controller = new AbortController();
        stubFetch(url => {
          if (url.startsWith('/api/v1/space'))
            return {status: 200, body: SPACE};
          // The page aborts while the history request is in flight.
          controller.abort();
          return {status: 500, body: {}};
        });
        await expect(
          createHubPartsSource().getSnapshot(controller.signal),
        ).rejects.toThrow(HubError);
      });
    });
  });

  describe('setControl', () => {
    /** Answers every request with the command reply `next` returns. */
    const stubCommand = (next: () => unknown) =>
      stubFetch(() => ({status: 200, body: next()}));
    const sentBody = (call: {init: RequestInit}) =>
      JSON.parse(call.init.body as string);

    it.each([
      ['an unknown metric', 'speed', 'on', 'This control is not available.'],
      ['an unknown value', 'power', 'half', 'Invalid control value.'],
    ])('rejects %s without a request', async (_, metric, value, message) => {
      const calls = stubCommand(() => reply('applied'));
      await expect(
        createHubPartsSource().setControl('pump', metric, value),
      ).rejects.toThrow(message);
      expect(calls).toHaveLength(0);
    });

    it('sends a run time with On only, and a new key each time', async () => {
      const calls = stubCommand(() => reply('applied'));
      const source = createHubPartsSource();
      await source.setControl('pump', 'power', 'on');
      await source.setControl('pump', 'power', 'off');

      const [on, off] = calls;
      expect(on.url).toBe('/api/v1/parts/pump/commands');
      expect(sentBody(on)).toMatchObject({
        state: 'on',
        durationSeconds: MANUAL_RUN_SECONDS,
      });
      expect(sentBody(off)).toMatchObject({state: 'off'});
      expect(sentBody(off)).not.toHaveProperty('durationSeconds');
      const keys = calls.map(call =>
        new Headers(call.init.headers).get('Idempotency-Key'),
      );
      expect(keys[0]).toMatch(/^[0-9a-f]{32}$/);
      expect(keys[1]).toMatch(/^[0-9a-f]{32}$/);
      expect(keys[0]).not.toBe(keys[1]);
    });

    it("expires a command 10 s ahead on the hub's clock", async () => {
      vi.useFakeTimers();
      // This device runs a minute behind the hub.
      vi.setSystemTime(new Date('2026-01-01T11:59:00Z'));
      const {calls} = stubHub({command: reply('applied')});
      const source = createHubPartsSource();
      await source.getSnapshot();
      await source.setControl('pump', 'power', 'off');

      expect(sentBody(calls.at(-1)!).expiresAt).toBe(
        '2026-01-01T12:00:10.000Z',
      );
    });

    it('polls a pending command until the bud confirms it', async () => {
      vi.useFakeTimers();
      const answers = ['pending', 'pending', 'applied'];
      const calls = stubCommand(() => reply(answers.shift()));
      const result = createHubPartsSource().setControl('pump', 'power', 'on');
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(result).resolves.toBeUndefined();

      expect(calls.slice(1).map(call => call.url)).toEqual([
        '/api/v1/commands/c1',
        '/api/v1/commands/c1',
      ]);
    });

    it('takes a settled first answer as final', async () => {
      const calls = stubCommand(() => reply('applied'));
      await createHubPartsSource().setControl('pump', 'power', 'on');
      expect(calls).toHaveLength(1);
    });

    it('waits for the hub to settle a command the bud is slow to confirm', async () => {
      vi.useFakeTimers();
      // The hub expires an unconfirmed command after 10 s.
      const startedAt = Date.now();
      stubCommand(() =>
        Date.now() - startedAt < 10_000
          ? reply('pending')
          : reply('expired', 'not_confirmed_in_time'),
      );
      const result = createHubPartsSource().setControl('pump', 'power', 'off');
      const settled = expect(result).rejects.toThrow(
        'The bud did not confirm in time, so the hub cancelled the request.',
      );
      await vi.advanceTimersByTimeAsync(12_000);
      await settled;
    });

    it('says the bud has not confirmed when the command stays pending', async () => {
      vi.useFakeTimers();
      stubCommand(() => reply('pending'));
      const result = createHubPartsSource().setControl('pump', 'power', 'on');
      const settled = expect(result).rejects.toThrow(
        'The bud has not confirmed yet. Check the Parts page in a moment.',
      );
      await vi.advanceTimersByTimeAsync(13_000);
      await settled;
    });

    it.each([
      ['bud_offline', 'The bud went offline before it confirmed.'],
      ['superseded', 'A newer request replaced this one.'],
      ['out_of_water', 'The bud could not complete that request.'],
      [null, 'The bud could not complete that request.'],
    ])('explains a failure with reason %s', async (reason, message) => {
      stubCommand(() => reply('failed', reason));
      await expect(
        createHubPartsSource().setControl('pump', 'power', 'off'),
      ).rejects.toThrow(message);
    });
  });
});
