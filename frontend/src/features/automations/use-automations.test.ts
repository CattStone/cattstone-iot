// @vitest-environment jsdom
import {act, cleanup, renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {onHubAuthLost, setHubToken} from '@/features/hub/token.ts';
import {stubFetch} from '@/test/hub-stubs.ts';

import {fromRule, setGap, type Draft} from './draft.ts';
import type {Automation, Rule} from './format.ts';
import type {HubPart} from './phrasebook.ts';
import {upsert} from './storage.ts';
import {NEW_AUTOMATION, useAutomations} from './use-automations.ts';

// The hook picks its storage when its module loads, so the mode is set before
// the imports run.
vi.hoisted(() => vi.stubEnv('VITE_DATA_SOURCE', 'hub'));

const PARTS: HubPart[] = [
  {
    id: 'tank',
    name: 'Tank',
    kind: 'sensor',
    partTypeId: 'tank_level',
    readings: [{property: 'level', unit: '%'}],
    actorState: null,
  },
  {
    id: 'plant-pump',
    name: 'Plant pump',
    kind: 'actor',
    partTypeId: 'pump',
    readings: [],
    actorState: {safeState: 'off', maxRunSeconds: 30},
  },
];
const alert = (id: string, below = 15): Rule => ({
  id,
  kind: 'alert',
  message: 'Refill the plant tank',
  while: {reading: 'tank', below},
});
const FERN: Automation = {
  id: 'water-fern',
  name: 'Water fern',
  rules: [alert('r1'), alert('r2')],
};

type Answer = {status: number; body?: unknown};
const REJECTED: Answer = {
  status: 422,
  body: {code: 'invalid_automation', message: 'Not allowed.', ruleId: 'r3'},
};
const PROBLEM = {ruleId: 'r3', message: 'Not allowed.'};

/**
 * A hub holding FERN. It stores what it is sent, except that `fail` gives the
 * answer to every request until it is cleared.
 */
function fakeHub() {
  const hub = {
    automations: [FERN],
    fail: undefined as Answer | undefined,
    /** The writes received, as method and path. */
    writes: () =>
      calls
        .filter(({init}) => init.method)
        .map(({url, init}) => `${init.method} ${url}`),
  };
  const calls = stubFetch((url, init): Answer => {
    if (hub.fail) return hub.fail;
    if (url === '/api/v1/parts') return {status: 200, body: {items: PARTS}};
    const id = url.split('/')[4];
    if (init.method === 'DELETE') {
      hub.automations = hub.automations.filter(a => a.id !== id);
      return {status: 204};
    }
    if (init.method === 'PUT') {
      const taken = hub.automations.some(a => a.id === id);
      if (taken && new Headers(init.headers).has('If-None-Match'))
        return {status: 412, body: {code: 'automation_exists'}};
      const sent = JSON.parse(init.body as string) as Automation;
      hub.automations = upsert(hub.automations, sent);
      return {status: 200, body: sent};
    }
    return {status: 200, body: {version: 1, automations: hub.automations}};
  });
  return hub;
}

/** Lets the fake hub's answers arrive, with the state updates they cause. */
const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 0)));

/** The hook once it has loaded FERN from the hub. */
async function loaded() {
  const {result} = renderHook(() => useAutomations());
  await settle();
  expect(result.current.automations).toEqual([FERN]);
  return result;
}

const ruleIds = (automation: Automation) => automation.rules.map(r => r.id);

describe('useAutomations', () => {
  let hub: ReturnType<typeof fakeHub>;
  beforeEach(() => {
    setHubToken('token-for-tests');
    hub = fakeHub();
  });
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  describe('loading', () => {
    it("is ready with the hub's automations and parts", async () => {
      const {result} = renderHook(() => useAutomations());
      expect(result.current.status).toBe('loading');
      await settle();
      expect(result.current.status).toMatchObject({
        phrasebook: {
          readings: [{id: 'tank'}],
          controls: [{id: 'plant-pump'}],
        },
      });
      expect(result.current.automations).toEqual([FERN]);
    });

    it('gives the reason it failed', async () => {
      hub.fail = {status: 500, body: {message: 'The disk is full.'}};
      const {result} = renderHook(() => useAutomations());
      await settle();
      expect(result.current.status).toEqual({error: 'The disk is full.'});
    });

    it('leaves a lost sign-in to the sign-in screen', async () => {
      hub.fail = {status: 401};
      const authLost = vi.fn();
      const stop = onHubAuthLost(authLost);
      const {result} = renderHook(() => useAutomations());
      await settle();
      expect(authLost).toHaveBeenCalled();
      expect(result.current.status).toBe('loading');
      stop();
    });
  });

  describe('drafts', () => {
    it('numbers a new draft past the saved rules and other drafts', async () => {
      const hook = await loaded();
      act(() => void hook.current.addDraft(FERN.id, 'while'));
      act(() => void hook.current.addDraft(FERN.id, 'every'));
      expect(hook.current.draftsOf(FERN.id)).toEqual([
        {id: 'r3', shape: 'while', values: {}},
        {id: 'r4', shape: 'every', values: {}},
      ]);
    });

    it('replaces a draft in place, and discards only the one asked', async () => {
      const hook = await loaded();
      const draft = fromRule(alert('r1'));
      const changed = setGap(draft, 'message', 'Tank is low');
      act(() => {
        hook.current.putDraft(FERN.id, draft);
        hook.current.putDraft(FERN.id, fromRule(alert('r2')));
        hook.current.putDraft(FERN.id, changed);
      });
      expect(hook.current.draftsOf(FERN.id)).toEqual([
        changed,
        fromRule(alert('r2')),
      ]);
      act(() => hook.current.discardDraft(FERN.id, 'r1'));
      expect(hook.current.draftsOf(FERN.id)).toEqual([fromRule(alert('r2'))]);
      expect(hub.writes()).toEqual([]);
    });
  });

  describe('save', () => {
    it('stores complete drafts and keeps the unfinished ones', async () => {
      const hook = await loaded();
      const unfinished: Draft = {id: 'r4', shape: 'at', values: {}};
      act(() => {
        hook.current.putDraft(FERN.id, fromRule(alert('r1', 20)));
        hook.current.putDraft(FERN.id, fromRule(alert('r3')));
        hook.current.putDraft(FERN.id, unfinished);
      });
      await act(() => hook.current.save(FERN.id));
      const next = {
        ...FERN,
        rules: [alert('r1', 20), alert('r2'), alert('r3')],
      };
      expect(hub.writes()).toEqual(['PUT /api/v1/automations/water-fern']);
      expect(hub.automations).toEqual([next]);
      expect(hook.current.automations).toEqual([next]);
      expect(hook.current.draftsOf(FERN.id)).toEqual([unfinished]);
    });

    it('keeps the drafts and the saved rules when the hub refuses', async () => {
      const hook = await loaded();
      const draft = fromRule(alert('r3'));
      act(() => hook.current.putDraft(FERN.id, draft));
      hub.fail = REJECTED;
      await act(() => hook.current.save(FERN.id));
      expect(hook.current.problemOf(FERN.id)).toEqual(PROBLEM);
      expect(hook.current.draftsOf(FERN.id)).toEqual([draft]);
      expect(hook.current.automations).toEqual([FERN]);

      hub.fail = undefined;
      await act(() => hook.current.save(FERN.id));
      expect(hook.current.problemOf(FERN.id)).toBeNull();
      expect(hook.current.draftsOf(FERN.id)).toEqual([]);
      expect(ruleIds(hook.current.automations[0])).toEqual(['r1', 'r2', 'r3']);
    });

    it('sends nothing more while a write is pending', async () => {
      const hook = await loaded();
      act(() => hook.current.putDraft(FERN.id, fromRule(alert('r3'))));
      let writes: Promise<unknown> = Promise.resolve();
      act(() => {
        writes = Promise.all([
          hook.current.save(FERN.id),
          hook.current.deleteRule(FERN.id, 'r1'),
        ]);
      });
      expect(hook.current.busy(FERN.id)).toBe(true);
      await act(() => writes);
      expect(hook.current.busy(FERN.id)).toBe(false);
      expect(hub.writes()).toHaveLength(1);
      expect(ruleIds(hook.current.automations[0])).toEqual(['r1', 'r2', 'r3']);
    });
  });

  describe('deleteRule', () => {
    it('removes the rule and its draft', async () => {
      const hook = await loaded();
      act(() => hook.current.putDraft(FERN.id, fromRule(alert('r1', 20))));
      await act(() => hook.current.deleteRule(FERN.id, 'r1'));
      expect(hub.automations).toEqual([{...FERN, rules: [alert('r2')]}]);
      expect(ruleIds(hook.current.automations[0])).toEqual(['r2']);
      expect(hook.current.draftsOf(FERN.id)).toEqual([]);
    });

    it('keeps both when the hub refuses', async () => {
      const hook = await loaded();
      const draft = fromRule(alert('r1', 20));
      act(() => hook.current.putDraft(FERN.id, draft));
      hub.fail = REJECTED;
      await act(() => hook.current.deleteRule(FERN.id, 'r1'));
      expect(hook.current.problemOf(FERN.id)).toEqual(PROBLEM);
      expect(hook.current.automations).toEqual([FERN]);
      expect(hook.current.draftsOf(FERN.id)).toEqual([draft]);
    });
  });

  describe('addAutomation', () => {
    it('adds an empty automation and returns its id', async () => {
      const hook = await loaded();
      const id = await act(() => hook.current.addAutomation('Night lights'));
      expect(id).toBe('night-lights');
      expect(hub.writes()).toEqual(['PUT /api/v1/automations/night-lights']);
      expect(hook.current.automations).toEqual([
        FERN,
        {id: 'night-lights', name: 'Night lights', rules: []},
      ]);
    });

    it('shows the automation that took its id, so the next try is free', async () => {
      const hook = await loaded();
      const theirs = {id: 'lights', name: 'Lights', rules: []};
      hub.automations = [FERN, theirs];
      const id = await act(() => hook.current.addAutomation('Lights'));
      expect(id).toBeUndefined();
      expect(hook.current.problemOf(NEW_AUTOMATION)?.message).toMatch(
        'Another device just added an automation with this name.',
      );
      await settle();
      expect(hook.current.automations).toEqual([FERN, theirs]);
      expect(await act(() => hook.current.addAutomation('Lights'))).toBe(
        'lights-2',
      );
      expect(hook.current.problemOf(NEW_AUTOMATION)).toBeNull();
    });
  });

  describe('deleteAutomation', () => {
    it('removes the automation and its drafts', async () => {
      const hook = await loaded();
      act(() => void hook.current.addDraft(FERN.id, 'while'));
      await act(() => hook.current.deleteAutomation(FERN.id));
      expect(hub.writes()).toEqual(['DELETE /api/v1/automations/water-fern']);
      expect(hook.current.automations).toEqual([]);
      expect(hook.current.draftsOf(FERN.id)).toEqual([]);
    });

    it('keeps both when the hub refuses', async () => {
      const hook = await loaded();
      act(() => void hook.current.addDraft(FERN.id, 'while'));
      hub.fail = {status: 500, body: {message: 'The disk is full.'}};
      await act(() => hook.current.deleteAutomation(FERN.id));
      expect(hook.current.problemOf(FERN.id)?.message).toBe(
        'The disk is full.',
      );
      expect(hook.current.automations).toEqual([FERN]);
      expect(hook.current.draftsOf(FERN.id)).toHaveLength(1);
    });
  });
});
