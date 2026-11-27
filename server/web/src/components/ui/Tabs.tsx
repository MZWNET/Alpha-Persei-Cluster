import { For } from 'solid-js'
import { cn } from '../../lib/classes'

export interface TabItem {
  id: string
  label: string
}

export function Tabs(props: {
  items: readonly TabItem[]
  active: string
  onChange: (id: string) => void
  class?: string
}) {
  return (
    <div role="tablist" class={cn('flex items-center gap-1 overflow-x-auto rounded-lg bg-muted/10 p-1', props.class)}>
      <For each={props.items}>
        {item => (
          <button
            type="button"
            role="tab"
            aria-selected={props.active === item.id ? 'true' : 'false'}
            onClick={() => props.onChange(item.id)}
            class={cn(
              'relative hit-40 h-7 whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors duration-[var(--duration-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
              props.active === item.id ? 'bg-surface text-foreground shadow-sm' : 'text-muted hover:text-foreground',
            )}
          >
            {item.label}
          </button>
        )}
      </For>
    </div>
  )
}
