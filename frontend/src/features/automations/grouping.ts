import type {Routine} from '@/features/routines/routines.ts';

import type {Automation} from './format.ts';

/** What the page calls the group of automations in no routine. */
export const OTHER_ROUTINE = 'Other';

/** A routine's automations. A null routine holds those that have none. */
export interface AutomationGroup {
  routine: Routine | null;
  automations: Automation[];
}

/**
 * The routine an automation is shown under. One in no routine goes under the
 * only routine there is, or under none when there are several.
 */
export function routineOf(
  automationId: string,
  routines: Routine[],
): Routine | null {
  const placed = routines.find(r => r.automationIds.includes(automationId));
  if (placed) return placed;
  return routines.length === 1 ? routines[0] : null;
}

/**
 * Every automation under its routine, in the routines' order. The group with no
 * routine comes last, when it has automations or there are no routines at all.
 */
export function groupByRoutine(
  automations: Automation[],
  routines: Routine[],
): AutomationGroup[] {
  const groups = [...routines, null].map(routine => ({
    routine,
    automations: automations.filter(a => routineOf(a.id, routines) === routine),
  }));
  return groups.filter(
    group => group.routine || group.automations.length || !routines.length,
  );
}
