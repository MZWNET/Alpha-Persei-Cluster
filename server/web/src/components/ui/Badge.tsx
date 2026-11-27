import type { Tone } from './tone'
import type { ParentProps } from 'solid-js'
import { cn } from '../../lib/classes'
import { toneSoft } from './tone'

export function Badge(props: ParentProps<{ tone?: Tone; class?: string }>) {
  return (
    <span
      class={cn(
        'inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium leading-4',
        toneSoft[props.tone ?? 'default'],
        props.class,
      )}
    >
      {props.children}
    </span>
  )
}
