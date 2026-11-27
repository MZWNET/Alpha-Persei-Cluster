import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'

export function Section(
  props: ParentProps<{
    title?: string
    description?: string
    actions?: JSX.Element
    class?: string
  }>,
) {
  return (
    <section class={cn('flex flex-col gap-3', props.class)}>
      <Show when={props.title || props.actions}>
        <div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5">
          <div class="min-w-0 space-y-0.5">
            <Show when={props.title}>
              <h2 class="text-[15px] font-semibold tracking-tight text-foreground">{props.title}</h2>
            </Show>
            <Show when={props.description}>
              <p class="text-xs leading-5 text-muted">{props.description}</p>
            </Show>
          </div>
          <Show when={props.actions}>
            <div class="flex shrink-0 items-center gap-2">{props.actions}</div>
          </Show>
        </div>
      </Show>
      <div class="flex min-h-0 flex-1 flex-col">{props.children}</div>
    </section>
  )
}
