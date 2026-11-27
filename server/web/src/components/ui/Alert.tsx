import type { Tone } from './tone'
import type { LucideIcon } from '@lucide/solid'
import type { ParentProps } from 'solid-js'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from '@lucide/solid'
import { Dynamic } from '@solidjs/web'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'

const styles: Record<Tone, string> = {
  default: 'bg-muted/10 text-foreground',
  accent: 'bg-accent-soft text-accent-soft-foreground',
  success: 'bg-success-soft text-success-soft-foreground',
  warning: 'bg-warning-soft text-warning-soft-foreground',
  danger: 'bg-danger-soft text-danger-soft-foreground',
}

const icons: Record<Tone, LucideIcon> = {
  default: Info,
  accent: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
}

export function Alert(props: ParentProps<{ tone?: Tone; title?: string; class?: string }>) {
  const tone = () => props.tone ?? 'default'
  return (
    <div role="alert" class={cn('flex gap-2.5 rounded-lg p-3 text-sm', styles[tone()], props.class)}>
      <span class="mt-0.5 shrink-0">
        <Dynamic component={icons[tone()]} class="size-4" />
      </span>
      <div class="min-w-0 flex-1 space-y-1">
        <Show when={props.title}>
          <p class="text-sm font-semibold">{props.title}</p>
        </Show>
        <div class="text-sm leading-5 opacity-90">{props.children}</div>
      </div>
    </div>
  )
}
