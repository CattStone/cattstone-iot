import {useState} from 'react';

import {Button} from '@/components/ui/button.tsx';
import {Input} from '@/components/ui/input.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.tsx';

import {present} from './readings.ts';
import type {Metric, Part, SetControl} from './types.ts';

export function Control({
  part,
  metric,
  disabled,
  commit,
}: {
  part: Part;
  metric: Metric;
  disabled: boolean;
  commit: SetControl;
}) {
  // What is typed in the number box until it is sent. While null, the box shows
  // the part's own value.
  const [draft, setDraft] = useState<string | null>(null);
  const label = `Set ${part.name}: ${metric.label}`;

  if (!metric.writable) {
    return (
      <span className="font-mono text-sm tabular-nums">
        {present(metric.value, metric.unit)}
      </span>
    );
  }
  if (metric.options?.length) {
    return (
      <Select
        value={String(metric.value ?? '')}
        disabled={disabled}
        onValueChange={value => {
          void commit(part.id, metric.id, value);
        }}
      >
        <SelectTrigger size="sm" className="h-8 w-28" aria-label={label}>
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          {metric.options.map(option => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  const text = draft ?? String(metric.value ?? metric.min ?? 0);
  const submit = async () => {
    await commit(part.id, metric.id, Number(text));
    setDraft(null);
  };

  return (
    // The browser holds back a number that is missing or out of range.
    <form
      className="flex items-center gap-1"
      onSubmit={event => {
        event.preventDefault();
        void submit();
      }}
    >
      <Input
        required
        type="number"
        className="h-8 w-20"
        aria-label={label}
        min={metric.min}
        max={metric.max}
        value={text}
        onChange={e => setDraft(e.target.value)}
        disabled={disabled}
      />
      {metric.unit && (
        <span className="text-xs text-muted-foreground">{metric.unit}</span>
      )}
      <Button size="sm" variant="outline" type="submit" disabled={disabled}>
        Set
      </Button>
    </form>
  );
}
