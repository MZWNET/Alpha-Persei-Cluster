import type { Tone } from '../ui/tone'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'
import { toneSolid } from '../ui/tone'

export function StatusDot(props: { tone?: Tone; pulse?: boolean; class?: string }) {
  return (
    <span class={cn('relative grid size-2 shrink-0 place-items-center', props.class)}>
      <Show when={props.pulse}>
        <span
          class={cn(
            'absolute inline-flex size-2 animate-ping rounded-full opacity-60',
            toneSolid[props.tone ?? 'default'],
          )}
        />
      </Show>
      <span class={cn('relative inline-flex size-2 rounded-full', toneSolid[props.tone ?? 'default'])} />
    </span>
  )
}
