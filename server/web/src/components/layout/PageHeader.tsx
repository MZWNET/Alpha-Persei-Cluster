import type { JSX } from '@solidjs/web'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'

export function PageHeader(props: {
  title: string
  icon?: JSX.Element
  description?: string
  actions?: JSX.Element
  class?: string
}) {
  return (
    <header class={cn('flex flex-wrap items-start justify-between gap-x-6 gap-y-3', props.class)}>
      <div class="min-w-0 space-y-1">
        <h1 class="flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground">
          {props.icon}
          {props.title}
        </h1>
        <Show when={props.description}>
          <p class="max-w-[860px] text-sm leading-6 text-muted">{props.description}</p>
        </Show>
      </div>
      <Show when={props.actions}>
        <div class="flex min-w-0 max-w-full flex-wrap items-center gap-2">{props.actions}</div>
      </Show>
    </header>
  )
}
