import { Check, Plus } from '@lucide/solid'
import { Show, createEffect, createSignal } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { cn } from '../../lib/classes'

export interface ItemSlotProps {
  id: number
  name: string
  rare?: number
  iconFile: string
  qualityFrame?: string
  strictIcon?: boolean
  count?: number
  size?: 'sm' | 'md' | 'lg' | 'xl'
  showCount?: boolean
  showAddButton?: boolean
  onAdd?: () => void
  isAdded?: boolean
  class?: string
  onClick?: () => void
}

const sizeConfig = {
  sm: {
    container: 'size-12 rounded-lg',
    icon: 'size-8',
    count: 'text-[10px] px-1 py-0.5',
    plus: 'size-4 p-0.5',
  },
  md: {
    container: 'size-16 rounded-xl',
    icon: 'size-11',
    count: 'text-[11px] px-1.5 py-0.5',
    plus: 'size-5 p-1',
  },
  lg: {
    container: 'size-20 rounded-xl',
    icon: 'size-14',
    count: 'text-xs px-2 py-0.5',
    plus: 'size-6 p-1',
  },
  xl: {
    container: 'size-24 rounded-2xl',
    icon: 'size-18',
    count: 'text-xs px-2 py-1',
    plus: 'size-6 p-1',
  },
} as const

// 品质柔和光晕
const glowByRare: Record<number, string> = {
  5: 'hover:shadow-rare-5',
  4: 'hover:shadow-rare-4',
  3: 'hover:shadow-rare-3',
  2: 'hover:shadow-rare-2',
  1: 'hover:shadow-rare-1',
}

// 多级素材回退：0 正常路径 → 1 以 id 为贴图 → 2 对应角色头像 → 3 灰底占位
function iconUrlFor(props: ItemSlotProps, stage: number): string {
  if (stage === 3) return resolveAssetUrl('extracted_assets/items/grades/Item_box.png')
  if (props.strictIcon) return stage === 0 ? resolveAssetUrl(props.iconFile) : ''
  if (stage === 0) {
    const normalized = props.iconFile || `${props.id}.png`
    let relPath = `extracted_assets/items/${normalized}`
    if (normalized.startsWith('extracted_assets/')) {
      relPath = normalized
    } else if (
      normalized.startsWith('avatars/') ||
      normalized.startsWith('servants/') ||
      normalized.startsWith('items/')
    ) {
      relPath = `extracted_assets/${normalized}`
    }
    return resolveAssetUrl(relPath)
  }
  if (stage === 1) return resolveAssetUrl(`extracted_assets/items/${props.id}.png`)
  const heroId = props.id >= 10000 && props.id < 20000 ? props.id % 10000 : props.id
  return resolveAssetUrl(`extracted_assets/avatars/${heroId}.png`)
}

function formatCount(count: number): string {
  return count > 999999 ? `${(count / 10000).toFixed(1)}w` : count.toLocaleString('en-US')
}

export function ItemSlot(props: ItemSlotProps) {
  const [failStage, setFailStage] = createSignal(0)

  createEffect(
    () => [props.id, props.iconFile] as const,
    () => {
      setFailStage(0)
    },
  )

  const config = () => sizeConfig[props.size ?? 'md']
  const glow = () => glowByRare[props.rare ?? 5] ?? glowByRare[5]
  const frameUrl = () => resolveAssetUrl(`extracted_assets/items/grades/${props.qualityFrame || 'Item_box.png'}`)

  return (
    <div
      onClick={() => props.onClick?.()}
      title={`${props.name} (ID: ${props.id})`}
      class={cn(
        'group relative shrink-0 select-none overflow-hidden border border-separator/40 transition-shadow duration-[var(--duration-base)] cursor-pointer',
        config().container,
        glow(),
        props.class,
      )}
    >
      <img
        src={frameUrl()}
        alt={`Frame-${props.rare ?? 5}`}
        class="pointer-events-none absolute inset-0 size-full object-fill"
        loading="lazy"
      />
      <div class="absolute inset-0 flex items-center justify-center p-1">
        <Show when={iconUrlFor(props, failStage())} keyed>
          {url => (
            <img
              src={url}
              alt={props.name}
              onError={() => {
                if (failStage() < 3) setFailStage(failStage() + 1)
              }}
              class={cn(
                'pointer-events-none object-contain drop-shadow-md transition-transform duration-[var(--duration-base)] group-hover:scale-105',
                config().icon,
              )}
              loading="lazy"
            />
          )}
        </Show>
      </div>
      <Show when={props.showCount !== false && props.count !== undefined}>
        <div
          class={cn(
            'pointer-events-none absolute bottom-0 right-0 rounded-tl-md bg-black/75 font-mono font-semibold leading-none tabular-nums text-white shadow-sm backdrop-blur-[2px]',
            config().count,
          )}
        >
          {formatCount(props.count!)}
        </div>
      </Show>
      <Show when={props.showAddButton}>
        <button
          type="button"
          aria-label={`添加 ${props.name} 到邮件附件`}
          onClick={e => {
            e.stopPropagation()
            props.onAdd?.()
          }}
          class={cn(
            'absolute top-1 right-1 z-10 flex items-center justify-center rounded-full transition-[box-shadow,transform] duration-[var(--duration-base)]',
            props.isAdded
              ? 'bg-success text-white opacity-100 ring-1.5 ring-white/90 shadow-md'
              : 'bg-black/45 text-white/90 opacity-0 shadow-sm backdrop-blur-sm hover:bg-accent hover:text-accent-foreground group-hover:opacity-100',
            config().plus,
          )}
        >
          {props.isAdded ? <Check class="size-full stroke-[3]" /> : <Plus class="size-full stroke-[2.5]" />}
        </button>
      </Show>
    </div>
  )
}
