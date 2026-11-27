import type { ParentProps } from 'solid-js'
import { ChevronDown } from '@lucide/solid'
import { cn } from '../../lib/classes'

export function AccordionItem(props: ParentProps<{ title: string; class?: string }>) {
  return (
    <details class={cn('group rounded-xl border border-separator bg-surface px-4 py-1', props.class)}>
      <summary class="flex w-full cursor-pointer list-none items-center justify-between gap-2 rounded-lg py-3 text-sm font-medium text-foreground transition-colors outline-none hover:text-accent focus-visible:ring-2 focus-visible:ring-accent/60 [&::-webkit-details-marker]:hidden">
        <span>{props.title}</span>
        <ChevronDown class="size-4 shrink-0 text-muted transition-transform duration-[var(--duration-fast)] group-open:rotate-180" />
      </summary>
      <div class="space-y-2 border-t border-separator/40 pb-4 pt-1 text-xs leading-relaxed text-muted">
        {props.children}
      </div>
    </details>
  )
}
