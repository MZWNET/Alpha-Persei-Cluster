import type { Tone } from './tone'
import { cn } from '../../lib/classes'
import { toneSolid } from './tone'

export function Progress(props: { value: number; tone?: Tone; class?: string }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(props.value)}
      aria-valuemin={0}
      aria-valuemax={100}
      class={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted/15', props.class)}
    >
      <div
        class={cn(
          'h-full rounded-full transition-[width] duration-[var(--duration-base)]',
          toneSolid[props.tone ?? 'accent'],
        )}
        style={{ width: `${Math.min(100, Math.max(0, props.value))}%` }}
      />
    </div>
  )
}
