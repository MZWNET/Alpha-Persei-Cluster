import type { ParentProps } from 'solid-js'
import { cn } from '../../lib/classes'

const gridCols = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 xl:grid-cols-3' } as const

export function FieldGrid(props: ParentProps<{ cols?: 1 | 2 | 3; class?: string }>) {
  return <div class={cn('grid gap-x-5 gap-y-4', gridCols[props.cols ?? 2], props.class)}>{props.children}</div>
}
