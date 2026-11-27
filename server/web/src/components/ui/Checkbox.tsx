import { Check } from '@lucide/solid'
import { Show } from 'solid-js'
import { cn } from '../../lib/classes'

export function Checkbox(props: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  label?: string
  class?: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={props.checked ? 'true' : 'false'}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.onCheckedChange(!props.checked)}
      class={cn(
        'relative hit-40 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-[var(--duration-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50',
        props.checked ? 'border-accent bg-accent text-accent-foreground' : 'border-separator bg-surface',
        props.class,
      )}
    >
      <Show when={props.checked}>
        <Check class="size-3.5 stroke-[3]" />
      </Show>
    </button>
  )
}

export function Switch(props: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  label?: string
  class?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked ? 'true' : 'false'}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.onCheckedChange(!props.checked)}
      class={cn(
        'relative hit-40 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-[var(--duration-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50',
        props.checked ? 'bg-accent' : 'bg-separator',
        props.class,
      )}
    >
      <span
        class={cn(
          'inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-[var(--duration-base)]',
          props.checked ? 'translate-x-4.5' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}
