import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { X } from '@lucide/solid'
import { flush, Show, createEffect, createSignal, createUniqueId, onSettled } from 'solid-js'
import { cn } from '../../lib/classes'

const sizes = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
} as const

export function Dialog(
  props: ParentProps<{
    open: boolean
    onClose: () => void
    title?: string
    description?: string
    footer?: JSX.Element
    size?: keyof typeof sizes
    ariaLabel?: string
  }>,
) {
  const [render, setRender] = createSignal(false)
  const titleId = createUniqueId()
  const descriptionId = createUniqueId()
  let dialogRef: HTMLDialogElement | undefined

  createEffect(
    () => props.open,
    open => {
      if (open) {
        setRender(true)
        flush()
        if (dialogRef && !dialogRef.open) dialogRef.showModal()
      } else if (dialogRef?.open) {
        dialogRef.close()
      }
    },
  )

  onSettled(() => () => dialogRef?.close())

  return (
    <Show when={render()}>
      <dialog
        ref={dialogRef}
        onClose={() => {
          setRender(false)
          if (props.open) props.onClose()
        }}
        aria-label={props.title ? undefined : props.ariaLabel}
        aria-labelledby={props.title ? titleId : undefined}
        aria-describedby={props.description ? descriptionId : undefined}
        onClick={e => {
          if (e.target === dialogRef) props.onClose()
        }}
        class="m-auto w-full rounded-xl border border-separator bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        <div class={cn('flex max-h-[85vh] flex-col', sizes[props.size ?? 'md'])}>
          <Show when={props.title}>
            <div class="flex items-start justify-between gap-4 border-b border-separator px-5 py-4">
              <div class="min-w-0 space-y-1">
                <h2 id={titleId} class="text-base font-semibold text-foreground">
                  {props.title}
                </h2>
                <Show when={props.description}>
                  <p id={descriptionId} class="text-xs leading-5 text-muted">
                    {props.description}
                  </p>
                </Show>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => props.onClose()}
                class="relative hit-40 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors duration-[var(--duration-fast)] hover:bg-surface-hover hover:text-foreground"
              >
                <X class="size-4" />
              </button>
            </div>
          </Show>
          <div class="cp-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">{props.children}</div>
          <Show when={props.footer}>
            <div class="flex items-center justify-end gap-2 border-t border-separator px-5 py-3.5">{props.footer}</div>
          </Show>
        </div>
      </dialog>
    </Show>
  )
}
