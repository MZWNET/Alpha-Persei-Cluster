import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { cn } from '../../lib/classes'

export function Card(props: ParentProps<{ class?: string; onClick?: () => void; style?: JSX.CSSProperties }>) {
  return (
    <div
      onClick={() => props.onClick?.()}
      style={props.style}
      class={cn(
        'skin-card rounded-xl border border-separator bg-surface transition-colors duration-[var(--duration-fast)]',
        props.class,
      )}
    >
      {props.children}
    </div>
  )
}

export function CardHeader(props: ParentProps<{ class?: string }>) {
  return <div class={cn('flex flex-col gap-1 p-4 pb-0', props.class)}>{props.children}</div>
}

export function CardTitle(props: ParentProps<{ class?: string }>) {
  return <h3 class={cn('text-sm font-semibold text-foreground', props.class)}>{props.children}</h3>
}

export function CardContent(props: ParentProps<{ class?: string }>) {
  return <div class={cn('p-4', props.class)}>{props.children}</div>
}
