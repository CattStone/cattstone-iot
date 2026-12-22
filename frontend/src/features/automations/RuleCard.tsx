import {
  Droplet,
  Droplets,
  Gauge,
  Sun,
  Thermometer,
  Waves,
  type LucideIcon,
} from 'lucide-react';

import {LinkButton} from '@/components/LinkButton.tsx';
import {Card} from '@/components/ui/card.tsx';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover.tsx';
import {cn} from '@/lib/utils.ts';

import {setGap, type Draft} from './draft.ts';
import {GapMenu} from './GapMenu.tsx';
import type {RoutineScope} from './grouping.ts';
import type {Phrasebook} from './phrasebook.ts';
import {openerKey, punctuateHoles, tokens, type Token} from './sentence.ts';

/** A safeguard card tints its keywords and parts coral. */
type Tone = 'plain' | 'safeguard';

const UNDERLINE = 'underline decoration-[1.5px] underline-offset-4';
const DOTTED = cn(UNDERLINE, 'decoration-sea-400 decoration-dotted');

const STYLES: Record<Token['style'], string> = {
  keyword: 'text-primary',
  word: '',
  punct: '',
  choice: DOTTED,
  part: '',
  value: cn(
    UNDERLINE,
    'rounded-[3px] font-serif text-[15px] text-sea-800 decoration-sea-300',
  ),
  hole: cn(
    'inline-flex h-6 items-center rounded-[4px] border border-dashed',
    'border-input px-2.5 text-[12.5px] leading-5 text-muted-foreground',
  ),
};

const NO_ROUTINES: RoutineScope = {routine: null, routines: []};

/** How each kind of token looks while it can be clicked. */
const EDITABLE: Record<Token['style'], string> = {
  keyword: DOTTED,
  word: '',
  punct: '',
  choice: 'hover:decoration-sea-600',
  part: '',
  value: 'hover:bg-sea-100 hover:decoration-sea-500',
  hole: 'hover:border-sea-500 hover:text-primary',
};

const CHIP_SHAPES = {reading: 'rounded-full', control: 'rounded-[2px]'};

const CHIP_COLORS = {
  reading: 'border-leaf-400 bg-leaf-100 text-leaf-700',
  control: 'border-lake-400 bg-lake-100 text-lake-700',
  safeguard: 'border-coral-400 bg-coral-100 text-coral-800',
};

const CHIP_HOVER = {
  reading: 'hover:border-leaf-700 hover:bg-leaf-200',
  control: 'hover:border-lake-700 hover:bg-lake-200',
  safeguard: 'hover:border-coral-800 hover:bg-coral-200',
};

const READING_ICONS: Record<string, LucideIcon> = {
  level: Waves,
  moisture: Droplet,
  humidity: Droplets,
  temperature: Thermometer,
  light: Sun,
};

/** A part's chip: green and rounded for a reading, blue and square else. */
function Chip({
  token,
  tone,
  editable,
}: {
  token: Token;
  tone: Tone;
  editable: boolean;
}) {
  const {reading} = token;
  const kind = reading ? 'reading' : 'control';
  const color = tone === 'safeguard' ? 'safeguard' : kind;
  const Icon = reading && (READING_ICONS[reading.noun] ?? Gauge);
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 border px-1.5 align-baseline',
        'leading-[18px] whitespace-nowrap transition-colors',
        CHIP_SHAPES[kind],
        CHIP_COLORS[color],
        editable && CHIP_HOVER[color],
      )}
    >
      <span className="font-serif text-[13.5px]">
        {reading?.name ?? token.text}
      </span>
      {/* The space keeps the name and noun apart for screen readers. */}
      {reading && (
        <>
          {' '}
          <span className="text-[12.5px]">{reading.noun}</span>
        </>
      )}
      {Icon && <Icon className="size-3 text-ink-600" aria-hidden />}
    </span>
  );
}

/**
 * A rule's sentence. Given onChange, each token that opens a menu is a button.
 */
export function Sentence({
  draft,
  phrasebook,
  scope = NO_ROUTINES,
  tone = 'plain',
  open,
  onOpen,
  onChange,
}: {
  draft: Draft;
  phrasebook: Phrasebook;
  /** The routines that order the parts in its menus. */
  scope?: RoutineScope;
  tone?: Tone;
  open?: string | null;
  onOpen?: (key: string | null) => void;
  onChange?: (draft: Draft) => void;
}) {
  const edit = onOpen && onChange ? {onOpen, onChange} : null;
  return (
    <span className="text-sm leading-8 text-ink-700">
      {punctuateHoles(tokens(draft, phrasebook)).map((token, i) => {
        const space = token.style === 'punct' || i === 0 ? '' : ' ';
        const {open: opener} = token;
        const editable = Boolean(opener && edit);
        const style = cn(
          STYLES[token.style],
          editable && EDITABLE[token.style],
          token.style === 'keyword' && tone === 'safeguard' && 'text-coral-600',
          token.style === 'hole' &&
            opener?.menu === 'condition' &&
            'rounded-full',
        );
        const content =
          token.style === 'part' ? (
            <Chip token={token} tone={tone} editable={editable} />
          ) : (
            token.text + (token.trailing ?? '')
          );
        const text =
          opener && edit ? (
            <Popover
              open={open === openerKey(opener)}
              onOpenChange={isOpen =>
                edit.onOpen(isOpen ? openerKey(opener) : null)
              }
            >
              <PopoverTrigger
                className={cn(
                  'cursor-pointer rounded-[3px]',
                  // Hover eases in. Focus shows at once, so outlines stay out.
                  'transition-[background-color,border-color,color,text-decoration-color]',
                  'focus-visible:outline-2 focus-visible:outline-sea-500',
                  'data-popup-open:outline-2 data-popup-open:outline-offset-1',
                  'data-popup-open:outline-sea-500',
                  style,
                )}
              >
                {content}
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 gap-1">
                <GapMenu
                  draft={draft}
                  open={opener}
                  phrasebook={phrasebook}
                  scope={scope}
                  onChange={edit.onChange}
                />
              </PopoverContent>
            </Popover>
          ) : (
            <span className={style}>{content}</span>
          );
        return (
          <span key={i}>
            {space}
            {text}
          </span>
        );
      })}
    </span>
  );
}

export function RuleCard({
  draft,
  phrasebook,
  scope,
  unsaved,
  busy = false,
  problem,
  open,
  onOpen,
  onChange,
  onDiscard,
  onDelete,
}: {
  draft: Draft;
  phrasebook: Phrasebook;
  scope: RoutineScope;
  unsaved: boolean;
  /**
   * Whether a write to this rule's automation is pending, which holds off
   * deleting it.
   */
  busy?: boolean;
  /** Why storage refused this rule, shown under it. */
  problem?: string;
  open: string | null;
  onOpen: (key: string | null) => void;
  onChange: (draft: Draft) => void;
  onDiscard: () => void;
  onDelete: () => void;
}) {
  const {shape, values} = draft;
  const tone: Tone = values.verb === 'never' ? 'safeguard' : 'plain';
  const canAddIf = shape !== 'while' && values.onlyIf === undefined;
  return (
    <Card
      className={cn(
        'group/rule flex-row flex-wrap items-start gap-x-4 gap-y-0',
        'rounded-xl border-[1.5px] border-rule-border px-4 py-3 ring-0',
        unsaved && 'border-dashed',
        tone === 'safeguard' && 'border-coral-300 bg-coral-50',
      )}
    >
      <div className="min-w-0 flex-1 basis-0">
        <Sentence
          draft={draft}
          phrasebook={phrasebook}
          scope={scope}
          tone={tone}
          open={open}
          onOpen={onOpen}
          onChange={onChange}
        />
      </div>
      <div
        className={cn(
          'flex h-8 shrink-0 items-center gap-3',
          // A saved rule shows its actions on hover or focus, and always on
          // touch screens, which have no hover.
          !unsaved &&
            cn(
              'opacity-0 transition-opacity group-hover/rule:opacity-100',
              'group-focus-within/rule:opacity-100 pointer-coarse:opacity-100',
            ),
        )}
      >
        {canAddIf && (
          <LinkButton onClick={() => onChange(setGap(draft, 'onlyIf', null))}>
            + but only if …
          </LinkButton>
        )}
        {unsaved ? (
          <LinkButton onClick={onDiscard}>Discard</LinkButton>
        ) : (
          <LinkButton disabled={busy} onClick={onDelete}>
            Delete
          </LinkButton>
        )}
      </div>
      {problem && (
        <p className="basis-full pb-1 text-sm text-destructive">{problem}</p>
      )}
    </Card>
  );
}
