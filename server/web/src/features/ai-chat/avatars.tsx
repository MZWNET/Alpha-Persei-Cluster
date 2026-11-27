import { Show } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { cn } from '../../lib/classes'

// 专用纯净圆形修正者头像组件（彻底规避任何方角阴影）
export function CharacterAvatar(props: {
  src?: string
  name: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
  class?: string
}) {
  const sizeClasses = () =>
    ({
      xs: 'size-6',
      sm: 'size-8',
      md: 'size-10',
      lg: 'size-12',
    })[props.size ?? 'md']

  const resolvedSrc = () => (props.src ? resolveAssetUrl(props.src) : undefined)

  return (
    <span
      class={cn(
        'relative grid shrink-0 select-none place-items-center overflow-hidden rounded-full border border-separator/80 bg-surface shadow-xs',
        sizeClasses(),
        props.class,
      )}
    >
      <Show
        when={resolvedSrc()}
        fallback={
          <span class="bg-accent-soft text-accent font-semibold text-xs">
            {props.name ? props.name.slice(0, 1) : '修'}
          </span>
        }
      >
        <img src={resolvedSrc()} alt={props.name} class="size-full rounded-full object-cover" />
      </Show>
    </span>
  )
}

// 专用管理员头像组件
export function AdminAvatar(props: { size?: 'xs' | 'sm' | 'md'; class?: string }) {
  const sizeClasses = () =>
    ({
      xs: 'size-6 text-[10px]',
      sm: 'size-8 text-xs',
      md: 'size-10 text-sm',
    })[props.size ?? 'sm']

  return (
    <span
      class={cn(
        'grid shrink-0 select-none place-items-center rounded-full border border-accent/40 bg-accent font-semibold text-accent-foreground shadow-xs',
        sizeClasses(),
        props.class,
      )}
    >
      管
    </span>
  )
}
