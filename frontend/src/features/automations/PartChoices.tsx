import {useState} from 'react';

import {LinkButton} from '@/components/LinkButton.tsx';

import {Choices, type Choice} from './Choices.tsx';
import {partGroups, type RoutineScope} from './grouping.ts';

/**
 * The choices each part gives, starting with the parts of the rule's own
 * routine. Those of another routine show once asked for.
 */
export function PartChoices<T extends {id: string}>({
  parts,
  currentId,
  scope,
  choicesOf,
}: {
  parts: T[];
  /** The part the gap holds now. */
  currentId: string | undefined;
  scope: RoutineScope;
  choicesOf: (part: T) => Choice[];
}) {
  const [shown, setShown] = useState<string[]>([]);
  const {listed, more} = partGroups(parts, scope, currentId);
  return (
    <>
      <Choices list={listed.flatMap(choicesOf)} />
      {more.map(({key, name, parts: others}) =>
        shown.includes(key) ? (
          // The link that had focus is gone, so focus moves to what it showed.
          <Choices key={key} list={others.flatMap(choicesOf)} focusFirst />
        ) : (
          <LinkButton
            key={key}
            className="min-h-7 justify-start px-2 text-left whitespace-normal"
            onClick={() => setShown([...shown, key])}
          >
            Show {name} too
          </LinkButton>
        ),
      )}
    </>
  );
}
