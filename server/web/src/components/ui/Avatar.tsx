import { Show, createEffect, createSignal } from 'solid-js'
import { cn } from '../../lib/classes'

export function Avatar(props: { src?: string; name: string; size?: 'sm' | 'md' | 'lg'; class?: string }) {
  const [failed, setFailed] = createSignal(false)
  const sizeClasses = { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-11 text-base' }

  createEffect(
    () => props.src,
    () => {
      setFailed(false)
    },
  )

  return (
    <span
      class={cn(
        'inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-muted/15 font-medium text-foreground',
        sizeClasses[props.size ?? 'md'],
        props.class,
      )}
    >
      <Show when={props.src && !failed()} fallback={initials(props.name)}>
        <img
          src={props.src}
          alt={props.name}
          onError={() => setFailed(true)}
          class="size-full object-cover"
          loading="lazy"
        />
      </Show>
    </span>
  )
}

function initials(name: string): string {
  const trimmed = name.trim()
  return trimmed ? trimmed.slice(0, 2) : '?'
}
