import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { Loader2 } from '@lucide/solid'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-foreground hover:opacity-90 disabled:bg-accent/50 disabled:text-accent-foreground/70',
  secondary: 'bg-surface text-foreground border border-separator hover:bg-surface-hover disabled:opacity-50',
  ghost: 'bg-transparent text-muted hover:text-foreground hover:bg-surface-hover disabled:opacity-50',
  danger: 'bg-danger text-white hover:opacity-90 disabled:opacity-50',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1 rounded-md hit-40',
  md: 'h-9 px-3.5 text-sm gap-1.5 rounded-lg hit-40',
}

export function Button(
  props: ParentProps<{
    variant?: ButtonVariant
    size?: ButtonSize
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
    class?: string
    onClick?: JSX.EventHandler<HTMLButtonElement, MouseEvent>
  }>,
) {
  return (
    <button
      type={props.type ?? 'button'}
      disabled={props.disabled || props.loading}
      onClick={e => props.onClick?.(e)}
      class={cn(
        'relative inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-opacity duration-[var(--duration-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed',
        sizes[props.size ?? 'md'],
        variants[props.variant ?? 'primary'],
        props.class,
      )}
    >
      <Show when={props.loading}>
        <Loader2 class="size-3.5 animate-spin" />
      </Show>
      {props.children}
    </button>
  )
}

export function IconButton(
  props: ParentProps<{
    label: string
    variant?: ButtonVariant
    size?: ButtonSize
    disabled?: boolean
    class?: string
    onClick?: JSX.EventHandler<HTMLButtonElement, MouseEvent>
  }>,
) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={e => props.onClick?.(e)}
      class={cn(
        'relative inline-flex select-none items-center justify-center rounded-md transition-colors duration-[var(--duration-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50 hit-40',
        props.size === 'sm' ? 'size-7 rounded-md' : 'size-9 rounded-lg',
        variants[props.variant ?? 'ghost'],
        props.class,
      )}
    >
      {props.children}
    </button>
  )
}
