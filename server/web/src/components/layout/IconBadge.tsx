import type { Tone } from '../ui/tone'
import type { LucideIcon } from '@lucide/solid'
import { cn } from '../../lib/classes'
import { toneSoft } from '../ui/tone'

export function IconBadge(props: { icon: LucideIcon; tone?: Tone; size?: 'sm' | 'md'; class?: string }) {
  return (
    <span
      class={cn(
        'grid shrink-0 place-items-center rounded-lg',
        props.size === 'sm' ? 'size-8' : 'size-9',
        toneSoft[props.tone ?? 'default'],
        props.class,
      )}
    >
      <props.icon class={props.size === 'sm' ? 'size-4' : 'size-[18px]'} strokeWidth={2} />
    </span>
  )
}
