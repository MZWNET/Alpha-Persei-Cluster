import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'

export function DataList(props: ParentProps<{ class?: string }>) {
  return <dl class={cn('divide-y divide-separator', props.class)}>{props.children}</dl>
}

export function DataRow(props: { label: string; hint?: string; value: JSX.Element; class?: string }) {
  return (
    <div class={cn('flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0', props.class)}>
      <dt class="min-w-0 text-sm text-muted">
        <span class="truncate">{props.label}</span>
        <Show when={props.hint}>
          <span class="ms-1.5 text-xs opacity-70">{props.hint}</span>
        </Show>
      </dt>
      <dd class="shrink-0 text-sm font-medium tabular-nums">{props.value}</dd>
    </div>
  )
}
