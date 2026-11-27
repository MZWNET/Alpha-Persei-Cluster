import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'

export function EmptyState(
  props: ParentProps<{
    icon?: JSX.Element
    title: string
    description?: string
    class?: string
  }>,
) {
  return (
    <div
      class={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-separator px-6 py-10 text-center',
        props.class,
      )}
    >
      <Show when={props.icon}>
        <span class="text-muted/60">{props.icon}</span>
      </Show>
      <p class="text-sm font-medium text-muted">{props.title}</p>
      <Show when={props.description}>
        <p class="max-w-sm text-xs leading-5 text-muted/80">{props.description}</p>
      </Show>
      {props.children}
    </div>
  )
}
