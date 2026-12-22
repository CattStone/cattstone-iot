import {useState} from 'react';

import {EmptyState} from '@/components/EmptyState.tsx';
import {LinkButton} from '@/components/LinkButton.tsx';
import {Notice} from '@/components/Notice.tsx';
import {Button} from '@/components/ui/button.tsx';
import {Card} from '@/components/ui/card.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.tsx';
import {AutomationsSidebar} from '@/features/automations/AutomationsSidebar.tsx';
import {
  fromRule,
  newDraft,
  toRule,
  type Draft,
  type Shape,
} from '@/features/automations/draft.ts';
import type {Automation} from '@/features/automations/format.ts';
import {
  groupByRoutine,
  OTHER_ROUTINE,
  routineOf,
} from '@/features/automations/grouping.ts';
import type {Phrasebook} from '@/features/automations/phrasebook.ts';
import {RuleCard, Sentence} from '@/features/automations/RuleCard.tsx';
import {firstHole, openerKey} from '@/features/automations/sentence.ts';
import {
  NEW_AUTOMATION,
  useAutomations,
} from '@/features/automations/use-automations.ts';
import type {Routine} from '@/features/routines/routines.ts';
import {cn} from '@/lib/utils.ts';

const SHAPES: Shape[] = ['while', 'every', 'at'];

export function AutomationsPage() {
  const store = useAutomations();
  const [selectedId, setSelectedId] = useState<string>();

  const groups = groupByRoutine(store.automations, store.routines);
  const automation =
    store.automations.find(a => a.id === selectedId) ??
    groups.flatMap(group => group.automations)[0];
  const {status} = store;

  const addAutomation = async (name: string, routineId: string | null) => {
    const id = await store.addAutomation(name, routineId);
    if (id) setSelectedId(id);
  };

  return (
    <div
      className={cn(
        'grid md:min-h-[calc(100dvh-4rem)]',
        'md:grid-cols-[17rem_minmax(0,1fr)]',
      )}
    >
      <h1 className="sr-only">Automations</h1>
      <AutomationsSidebar
        groups={groups}
        selectedId={automation?.id}
        onSelect={setSelectedId}
        onAdd={addAutomation}
      >
        <Problem text={store.problemOf(NEW_AUTOMATION)?.message} />
      </AutomationsSidebar>

      <div className="max-w-[60rem] min-w-0 px-4 py-6 md:px-8 md:pt-9">
        {status === 'loading' ? (
          <EmptyState role="status">Loading automations…</EmptyState>
        ) : 'error' in status ? (
          <Problem text={status.error} />
        ) : automation ? (
          <AutomationRules
            key={automation.id}
            automation={automation}
            phrasebook={status.phrasebook}
            store={store}
          />
        ) : (
          <EmptyState>Add an automation to start.</EmptyState>
        )}
      </div>
    </div>
  );
}

function AutomationRules({
  automation,
  phrasebook,
  store,
}: {
  automation: Automation;
  phrasebook: Phrasebook;
  store: ReturnType<typeof useAutomations>;
}) {
  // The one open menu: a rule, and a token's key within it.
  const [open, setOpen] = useState<{ruleId: string; key: string} | null>(null);

  const openNextHole = (draft: Draft) => {
    const hole = firstHole(draft, phrasebook);
    setOpen(hole ? {ruleId: draft.id, key: openerKey(hole)} : null);
  };

  const {moveAutomation} = store;
  const routine = routineOf(automation.id, store.routines);
  const drafts = store.draftsOf(automation.id);
  const busy = store.busy(automation.id);
  const problem = store.problemOf(automation.id);
  const problemFor = (ruleId: string) =>
    problem?.ruleId === ruleId ? problem.message : undefined;
  const draftOf = (id: string) => drafts.find(d => d.id === id);
  // Saved rules show their draft while they have one. New drafts come last.
  const cards = [
    ...automation.rules.map(rule => draftOf(rule.id) ?? fromRule(rule)),
    ...drafts.filter(d => !automation.rules.some(r => r.id === d.id)),
  ];

  const deleteAutomation = () => {
    if (window.confirm(`Delete ${automation.name} and all its rules?`)) {
      void store.deleteAutomation(automation.id);
    }
  };

  return (
    <section className="space-y-4" aria-label={automation.name}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <RoutineName
            routine={routine}
            routines={store.routines}
            disabled={busy}
            onMove={
              moveAutomation && (id => void moveAutomation(automation.id, id))
            }
          />
          <h2 className="font-serif text-[30px] leading-8 [overflow-wrap:anywhere] text-sea-800">
            {automation.name}
          </h2>
          <LinkButton
            className="ml-2"
            disabled={busy}
            onClick={deleteAutomation}
          >
            Delete automation
          </LinkButton>
        </div>
        <div className="flex min-h-9 items-center gap-4">
          {drafts.length > 0 && (
            <span className="text-[12.5px] text-muted-foreground">
              {drafts.length} unsaved
            </span>
          )}
          <Button
            className="h-9 px-4 text-sm"
            disabled={busy || !drafts.some(d => toRule(d, phrasebook))}
            onClick={() => store.save(automation.id)}
          >
            Save
          </Button>
        </div>
      </div>
      {problem?.ruleId === null && <Problem text={problem.message} />}

      {cards.map(draft => (
        <RuleCard
          key={draft.id}
          draft={draft}
          phrasebook={phrasebook}
          scope={{routine, routines: store.routines}}
          unsaved={draftOf(draft.id) !== undefined}
          busy={busy}
          problem={problemFor(draft.id)}
          open={open?.ruleId === draft.id ? open.key : null}
          onOpen={key => setOpen(key ? {ruleId: draft.id, key} : null)}
          onChange={next => {
            store.putDraft(automation.id, next);
            openNextHole(next);
          }}
          onDiscard={() => store.discardDraft(automation.id, draft.id)}
          onDelete={() => {
            if (window.confirm('Delete this rule?')) {
              void store.deleteRule(automation.id, draft.id);
            }
          }}
        />
      ))}

      <Card
        role="group"
        className="gap-0 rounded-xl border bg-paper-100 px-2 pt-3 pb-2 ring-0"
        aria-labelledby="add-rule"
      >
        <h3
          id="add-rule"
          className="mb-1 px-3 text-[12.5px] leading-5 text-muted-foreground"
        >
          Add a rule
        </h3>
        <ul>
          {SHAPES.map(shape => (
            <li
              key={shape}
              // A While rule holds over time, and the others act at moments.
              className={cn(
                shape === 'every' && 'mt-1 border-t border-paper-200 pt-1',
              )}
            >
              <button
                type="button"
                className={cn(
                  'flex w-full cursor-pointer items-center gap-3 rounded-lg',
                  'px-3 text-left transition-colors hover:bg-hover',
                  'focus-visible:outline-2 focus-visible:outline-ring',
                )}
                onClick={() =>
                  openNextHole(store.addDraft(automation.id, shape))
                }
              >
                <ShapeTrace shape={shape} />
                <Sentence draft={newDraft(shape, '')} phrasebook={phrasebook} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

/**
 * The first half of the `Routine / Automation` heading. Given onMove and a
 * choice of routines, it is a menu that moves the automation.
 */
function RoutineName({
  routine,
  routines,
  disabled,
  onMove,
}: {
  routine: Routine | null;
  routines: Routine[];
  disabled: boolean;
  onMove: ((routineId: string) => void) | undefined;
}) {
  if (!routines.length) return null;
  const style = 'font-serif text-xl leading-8 text-muted-foreground';
  return (
    <>
      {onMove && routines.length > 1 ? (
        <Select
          items={routines.map(({id, name}) => ({value: id, label: name}))}
          value={routine?.id ?? null}
          disabled={disabled}
          onValueChange={id => id && onMove(id)}
        >
          <SelectTrigger
            className={cn(
              style,
              '-ml-1.5 max-w-full border-transparent bg-transparent px-1.5 py-0',
              'hover:bg-hover data-[size=default]:h-8',
              'dark:bg-transparent dark:hover:bg-hover',
            )}
            aria-label="Routine"
          >
            <SelectValue placeholder={OTHER_ROUTINE} />
          </SelectTrigger>
          <SelectContent align="start" alignItemWithTrigger={false}>
            {routines.map(({id, name}) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span className={style}>{routine?.name ?? OTHER_ROUTINE}</span>
      )}
      <span className={style} aria-hidden>
        /
      </span>
    </>
  );
}

function Problem({text}: {text: string | undefined}) {
  return text ? <Notice tone="destructive">{text}</Notice> : null;
}

/**
 * How each kind of rule plays out over time: a While rule holds while its
 * condition does, an Every rule acts again and again, an At rule acts once.
 */
function ShapeTrace({shape}: {shape: Shape}) {
  const caret = (x: number) => (
    <path
      key={x}
      className="fill-lake-500 stroke-none"
      d={`M${x} 14.5 L${x + 2.5} 18 L${x - 2.5} 18 Z`}
    />
  );
  return (
    <svg
      viewBox="0 0 44 18"
      width="44"
      height="18"
      className="shrink-0 overflow-visible fill-none stroke-lake-500 stroke-[1.5]"
      aria-hidden
    >
      {shape === 'while' && (
        <>
          <rect
            className="fill-leaf-250 stroke-none"
            x="12"
            y="1"
            width="20"
            height="16"
            rx="2"
          />
          <path d="M1 13 H12 V4 H32 V13 H43" />
        </>
      )}
      {shape === 'every' && (
        <>
          <path d="M1 13 H8 V4 H11 V13 H21 V4 H24 V13 H34 V4 H37 V13 H43" />
          {[8, 21, 34].map(caret)}
        </>
      )}
      {shape === 'at' && (
        <>
          <path d="M1 13 H17 V4 H43" />
          {caret(17)}
          <circle cx="24.5" cy="15.5" r="3.5" />
          <path d="M24.5 13.7 V15.5 H26.1" />
        </>
      )}
    </svg>
  );
}
