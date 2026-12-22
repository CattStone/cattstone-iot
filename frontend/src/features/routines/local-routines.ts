import {withPlacement, type Routine, type RoutineStorage} from './routines.ts';

const STORAGE_KEY = 'mitty-routines';

export const SAMPLE_ROUTINES: Routine[] = [
  {
    id: 'fern',
    name: 'Fern',
    partIds: ['fern-soil', 'tank', 'plant-pump'],
    automationIds: ['water-fern'],
  },
  {
    id: 'shelf',
    name: 'Shelf plants',
    partIds: ['temp-1', 'light-1'],
    automationIds: [],
  },
];

interface RoutineDocument {
  version: 1;
  routines: Routine[];
}

const isRoutine = (routine: Routine) =>
  typeof routine.id === 'string' &&
  typeof routine.name === 'string' &&
  Array.isArray(routine.partIds) &&
  Array.isArray(routine.automationIds);

/** The stored routines, or the sample when there are none this can read. */
function read(): Routine[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const doc = JSON.parse(stored ?? 'null') as RoutineDocument | null;
    if (doc?.version === 1 && doc.routines.every(isRoutine)) {
      return doc.routines;
    }
  } catch {
    // Falls through to the sample.
  }
  return SAMPLE_ROUTINES;
}

function write(routines: Routine[]) {
  const doc: RoutineDocument = {version: 1, routines};
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    // Without storage, changes last until the page reloads.
  }
}

/**
 * The demo build's routines: this browser's localStorage, starting from the
 * sample.
 */
export const localRoutines: RoutineStorage = {
  initial: read,
  load: async () => read(),
  place: async (automationId, routineId) =>
    write(withPlacement(read(), automationId, routineId)),
};
