import {useState, type FormEvent, type ReactNode} from 'react';
import {ChevronDown} from 'lucide-react';

import {LinkButton} from '@/components/LinkButton.tsx';
import {Button} from '@/components/ui/button.tsx';
import {Input} from '@/components/ui/input.tsx';
import {cn} from '@/lib/utils.ts';

import {OTHER_ROUTINE, type AutomationGroup} from './grouping.ts';

/** Every automation under its routine, each routine opening and closing. */
export function AutomationsSidebar({
  groups,
  selectedId,
  onSelect,
  onAdd,
  children,
}: {
  groups: AutomationGroup[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  /** Adds an automation to a routine, or to none. */
  onAdd: (name: string, routineId: string | null) => void;
  /** Shown under the routines. */
  children?: ReactNode;
}) {
  const hasRoutines = groups.some(group => group.routine);
  return (
    <nav
      className={cn(
        'flex flex-col gap-5 border-sidebar-border bg-sidebar px-4 py-6',
        'text-sidebar-foreground max-md:border-b md:border-r md:pt-9',
        'md:pr-4 md:pl-8',
      )}
      aria-label="Automations"
    >
      {groups.map(({routine, automations}) => {
        const list = (
          <>
            {automations.length > 0 && (
              <ul className="flex flex-col gap-1">
                {automations.map(({id, name}) => (
                  <li key={id}>
                    <AutomationLink
                      name={name}
                      current={id === selectedId}
                      onClick={() => onSelect(id)}
                    />
                  </li>
                ))}
              </ul>
            )}
            {/* Other only holds what has no routine, so nothing starts there. */}
            {(routine || !hasRoutines) && (
              <NewAutomation
                routineName={routine?.name}
                onAdd={name => onAdd(name, routine?.id ?? null)}
              />
            )}
          </>
        );
        return hasRoutines ? (
          <Fold
            key={routine?.id ?? ''}
            name={routine?.name ?? OTHER_ROUTINE}
            count={automations.length}
          >
            {list}
          </Fold>
        ) : (
          <div key="">{list}</div>
        );
      })}
      {children}
    </nav>
  );
}

/** A routine's heading, which hides and shows what is under it. */
function Fold({
  name,
  count,
  children,
}: {
  name: string;
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <h2>
        <button
          type="button"
          className={cn(
            'mb-1 flex w-full cursor-pointer items-center gap-2 rounded-lg',
            'px-3 py-1 text-left hover:bg-sidebar-accent',
            'focus-visible:outline-2 focus-visible:outline-ring',
          )}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className="min-w-0 flex-1">
            <span className="font-serif text-[17px] [overflow-wrap:anywhere]">
              {name}
            </span>
            {/* The space keeps the name and count apart for screen readers. */}
            {!open && (
              <>
                {' '}
                <span className="ml-2 text-[12.5px] text-muted-foreground">
                  {count} {count === 1 ? 'automation' : 'automations'}
                </span>
              </>
            )}
          </span>
          <ChevronDown
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              !open && '-rotate-90',
            )}
            aria-hidden
          />
        </button>
      </h2>
      {open && children}
    </section>
  );
}

function AutomationLink({
  name,
  current,
  onClick,
}: {
  name: string;
  current: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant={current ? 'default' : 'ghost'}
      className={cn(
        'h-auto min-h-8 w-full justify-start rounded-xl px-3 py-1 text-left',
        'font-serif text-[15px] font-normal whitespace-normal',
        '[overflow-wrap:anywhere]',
        !current && 'text-sidebar-foreground hover:bg-sidebar-accent',
      )}
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
    >
      {name}
    </Button>
  );
}

/** "New automation", which asks for a name in place. */
function NewAutomation({
  routineName,
  onAdd,
}: {
  /** Tells this link from the other routines' for screen readers. */
  routineName: string | undefined;
  onAdd: (name: string) => void;
}) {
  const inRoutine = routineName ? ` in ${routineName}` : '';
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const close = () => {
    setNaming(false);
    setName('');
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    onAdd(name.trim());
    close();
  };
  if (!naming) {
    return (
      <LinkButton
        className="mt-1 min-h-8 self-start px-3"
        aria-label={`New automation${inRoutine}`}
        onClick={() => setNaming(true)}
      >
        New automation
      </LinkButton>
    );
  }
  return (
    <form className="mt-1 flex gap-1 px-1" onSubmit={submit}>
      <Input
        autoFocus
        value={name}
        placeholder="Name"
        aria-label={`New automation name${inRoutine}`}
        className="h-8 bg-background font-serif text-[15px] md:text-[15px]"
        onChange={event => setName(event.target.value)}
        onKeyDown={event => event.key === 'Escape' && close()}
        onBlur={() => !name.trim() && close()}
      />
      <Button
        type="submit"
        variant="outline"
        className="h-8"
        disabled={!name.trim()}
      >
        Add
      </Button>
    </form>
  );
}
