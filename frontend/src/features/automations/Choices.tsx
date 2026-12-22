import {Button} from '@/components/ui/button.tsx';

export interface Choice {
  label: string;
  /** Whether the gap holds this choice now. */
  current?: boolean;
  pick: () => void;
}

/** A list of choices, with the gap's current one highlighted. */
export function Choices({
  list,
  focusFirst = false,
}: {
  list: Choice[];
  /** Whether the first choice takes focus when the list appears. */
  focusFirst?: boolean;
}) {
  return (
    <div className="flex flex-col">
      {list.map((choice, i) => (
        <Button
          key={choice.label}
          autoFocus={focusFirst && i === 0}
          variant={choice.current ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={choice.pick}
        >
          {choice.label}
        </Button>
      ))}
    </div>
  );
}
