import type {ComponentProps} from 'react';

import {Button} from '@/components/ui/button.tsx';
import {cn} from '@/lib/utils.ts';

/** A small action set as a link, for controls that sit beside content. */
export function LinkButton({
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'variant' | 'size'>) {
  return (
    <Button
      variant="link"
      className={cn('h-auto p-0 text-[12.5px] font-normal', className)}
      {...props}
    />
  );
}
