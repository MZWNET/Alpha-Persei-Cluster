import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { Search, X } from '@lucide/solid'
import { For, Show, createContext, createUniqueId, useContext } from 'solid-js'
import { cn } from '../../lib/classes'

const FieldIdContext = createContext<string | null>(null)

export function Field(
  props: ParentProps<{
    label: string
    description?: string
    error?: string
    class?: string
  }>,
) {
  const fieldId = createUniqueId()
  return (
    <FieldIdContext value={fieldId}>
      <div class={cn('flex flex-col gap-1.5', props.class)}>
        <label for={fieldId} class="text-sm font-medium text-foreground">
          {props.label}
        </label>
        <Show when={props.description}>
          <p class="text-xs leading-5 text-muted">{props.description}</p>
        </Show>
        {props.children}
        <Show when={props.error}>
          <p class="text-xs text-danger">{props.error}</p>
        </Show>
      </div>
    </FieldIdContext>
  )
}

const useFieldId = () => useContext(FieldIdContext) ?? undefined

const controlClasses =
  'h-9 w-full rounded-lg border border-separator bg-surface px-3 text-sm text-foreground placeholder:text-muted/70 transition-colors duration-[var(--duration-fast)] outline-none focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-50'

export function Input(props: JSX.InputHTMLAttributes<HTMLInputElement> & { class?: string }) {
  return <input {...props} id={props.id ?? useFieldId()} class={cn(controlClasses, props.class)} />
}

export function TextArea(props: JSX.TextareaHTMLAttributes<HTMLTextAreaElement> & { class?: string }) {
  return <textarea {...props} id={props.id ?? useFieldId()} class={cn(controlClasses, 'min-h-20 py-2', props.class)} />
}

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export function Select(props: {
  options: readonly SelectOption[]
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
  class?: string
}) {
  return (
    <select
      id={useFieldId()}
      value={props.value}
      disabled={props.disabled}
      onChange={e => props.onValueChange(e.currentTarget.value)}
      class={cn(controlClasses, 'cursor-pointer appearance-none pr-8', props.class)}
    >
      <For each={props.options}>
        {option => (
          <option value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        )}
      </For>
    </select>
  )
}

export function SearchInput(props: {
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  class?: string
}) {
  return (
    <div class={cn('relative', props.class)}>
      <Search class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input
        type="search"
        id={useFieldId()}
        value={props.value}
        placeholder={props.placeholder}
        disabled={props.disabled}
        onInput={e => props.onValueChange(e.currentTarget.value)}
        class={cn(controlClasses, 'pl-8 pr-8')}
      />
      <Show when={props.value}>
        <button
          type="button"
          aria-label="清空搜索"
          onClick={() => props.onValueChange('')}
          class="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted hit-40 transition-colors duration-[var(--duration-fast)] hover:bg-surface-hover hover:text-foreground"
        >
          <X class="size-3.5" />
        </button>
      </Show>
    </div>
  )
}
