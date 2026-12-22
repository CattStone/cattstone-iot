/** A group of parts and automations on screen. The hub's rules ignore it. */
export interface Routine {
  id: string;
  name: string;
  partIds: string[];
  automationIds: string[];
}

/** Where routines live. */
export interface RoutineStorage {
  /** What to start with, or null when it has to be loaded first. */
  initial(): Routine[] | null;
  load(): Promise<Routine[]>;
  /**
   * Puts an automation in one routine and takes it out of any other. A null
   * routine leaves it in none. Absent when this storage is read-only.
   */
  place?(automationId: string, routineId: string | null): Promise<void>;
}

/** The routines with the automation in the given one and in no other. */
export function withPlacement(
  routines: Routine[],
  automationId: string,
  routineId: string | null,
): Routine[] {
  return routines.map(routine => {
    const others = routine.automationIds.filter(id => id !== automationId);
    return {
      ...routine,
      automationIds:
        routine.id === routineId ? [...others, automationId] : others,
    };
  });
}
