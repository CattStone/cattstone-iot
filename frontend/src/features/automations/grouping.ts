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

/** The routine a rule is written in, among all of them. */
export interface RoutineScope {
  routine: Routine | null;
  routines: Routine[];
}

/**
 * Splits a menu's parts into those to list at once and those of each other
 * routine. The gap's current part is always listed. Every part is listed when
 * the rule's own routine has none that fit.
 */
export function partGroups<T extends {id: string}>(
  parts: T[],
  {routine, routines}: RoutineScope,
  currentId: string | undefined,
): {listed: T[]; more: {key: string; name: string; parts: T[]}[]} {
  const own = new Set(routine?.partIds);
  if (!parts.some(part => own.has(part.id))) return {listed: parts, more: []};

  const isListed = (part: T) => own.has(part.id) || part.id === currentId;
  const rest = parts.filter(part => !isListed(part));
  // A part in several routines goes with the first of them.
  const ownerOf = (part: T) =>
    routines.find(r => r.partIds.includes(part.id)) ?? null;
  const more = [...routines, null].map(owner => ({
    key: owner?.id ?? '',
    name: owner?.name ?? 'other parts',
    parts: rest.filter(part => ownerOf(part) === owner),
  }));
  return {
    listed: parts.filter(isListed),
    more: more.filter(group => group.parts.length),
  };
}
