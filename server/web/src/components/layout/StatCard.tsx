import type { Tone } from '../ui/tone'
import type { LucideIcon } from '@lucide/solid'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'
import { IconBadge } from './IconBadge'

export function StatCard(props: {
  label: string
  value: string
  unit?: string
  icon: LucideIcon
  tone?: Tone
  delta?: string
  deltaTone?: Tone
  deltaNote?: string
  class?: string
}) {
  return (
    <Card class={cn('h-full p-5', props.class)}>
      <div class="flex flex-row items-start justify-between gap-3">
        <div class="min-w-0 truncate text-sm font-medium text-muted">{props.label}</div>
        <IconBadge icon={props.icon} tone={props.tone ?? 'default'} />
      </div>
      <div class="flex flex-col justify-end gap-2.5 pt-2.5">
        <div class="flex min-h-[32px] items-baseline gap-1.5">
          {isLongText(props.value) ? (
            <span class="text-sm font-medium leading-snug tracking-normal text-muted">{props.value}</span>
          ) : (
            <span class="text-[26px] font-semibold leading-none tracking-tight tabular-nums">{props.value}</span>
          )}
          <Show when={props.unit}>
            <span class="text-sm text-muted">{props.unit}</span>
          </Show>
        </div>
        <Show when={props.delta || props.deltaNote}>
          <div class="flex min-w-0 items-center gap-2">
            <Show when={props.delta}>
              <Badge tone={props.deltaTone ?? 'success'}>{props.delta}</Badge>
            </Show>
            <Show when={props.deltaNote}>
              <span class="min-w-0 truncate text-xs text-muted">{props.deltaNote}</span>
            </Show>
          </div>
        </Show>
      </div>
    </Card>
  )
}

function isLongText(value: string): boolean {
  return value.length > 5 && !/^[0-9,./\s%+-]+$/.test(value)
}
