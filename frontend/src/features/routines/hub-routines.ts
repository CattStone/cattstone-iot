import {hubRequest} from '@/features/hub/request.ts';

import type {Routine, RoutineStorage} from './routines.ts';

/** A build as GET /api/v1/space lists it. Only the fields routines use. */
export interface WireBuild {
  id: string;
  name: string;
  partIds: string[];
}

/** The hub's builds as routines. A build does not list its automations. */
export const routinesFromBuilds = (builds: WireBuild[]): Routine[] =>
  builds.map(({id, name, partIds}) => ({
    id,
    name,
    partIds,
    automationIds: [],
  }));

/** The hub build's routines, which are read-only. */
export const hubRoutines: RoutineStorage = {
  initial: () => null,
  async load() {
    const space = (await hubRequest('/api/v1/space')) as {builds: WireBuild[]};
    return routinesFromBuilds(space.builds);
  },
};
