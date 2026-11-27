import type { AvatarItem } from '../../lib/avatarAssets'
import { Check, ShieldCheck } from '@lucide/solid'
import { For, Show, createMemo, createSignal } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { SearchInput } from '../../components/ui/Field'
import { PLAYER_AVATARS, avatarAssetPath } from '../../lib/avatarAssets'
import { cn } from '../../lib/classes'

export function AvatarDialog(props: {
  open: boolean
  currentAvatarId: number
  submitting: boolean
  error: string | null
  onClose: () => void
  onSelect: (avatar: AvatarItem) => Promise<void>
}) {
  const [keyword, setKeyword] = createSignal('')

  const filteredAvatars = createMemo(() => {
    const query = keyword().trim().toLowerCase()
    if (!query) return PLAYER_AVATARS
    return PLAYER_AVATARS.filter(a => a.name.toLowerCase().includes(query) || String(a.id).includes(query))
  })

  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title="更换头像"
      description={`共 ${PLAYER_AVATARS.length} 款官方头像，可按名称或 7 位头像 ID 搜索。`}
      size="xl"
      footer={
        <span class="mr-auto text-xs text-muted">
          当前显示 {filteredAvatars().length} / {PLAYER_AVATARS.length} 款头像
        </span>
      }
    >
      <div class="space-y-3">
        <SearchInput
          value={keyword()}
          onValueChange={setKeyword}
          placeholder={`搜索头像名称或 ID（共 ${PLAYER_AVATARS.length} 款）`}
        />

        <Show when={props.error}>
          {error => (
            <p role="alert" class="rounded-xl bg-danger-soft p-3 text-sm text-danger-soft-foreground">
              {error()}
            </p>
          )}
        </Show>
        <Show when={props.submitting}>
          <p role="status" class="text-xs text-muted">
            正在保存头像…
          </p>
        </Show>

        <div class="cp-scroll -mx-1 min-h-0 overflow-y-auto overflow-x-hidden p-1">
          <Show
            when={filteredAvatars().length > 0}
            fallback={<div class="py-16 text-center text-xs text-muted">未找到匹配的头像</div>}
          >
            <div class="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8">
              <For each={filteredAvatars()}>
                {item => {
                  const isCurrent = () => Number(props.currentAvatarId) === Number(item.id)
                  return (
                    <button
                      type="button"
                      aria-label={`${item.name}（头像ID ${item.id}）`}
                      aria-pressed={isCurrent() ? 'true' : 'false'}
                      disabled={props.submitting || isCurrent()}
                      onClick={() => void props.onSelect(item)}
                      class={cn(
                        'group relative flex min-w-0 flex-col items-center justify-between rounded-2xl border p-3 text-center select-none transition-all duration-[var(--duration-base)] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                        isCurrent()
                          ? 'cursor-default border-accent bg-accent/15 ring-2 ring-accent/40 shadow-sm'
                          : 'cursor-pointer border-separator/80 bg-surface-secondary/40 hover:border-accent/50 hover:bg-surface-secondary hover:shadow-xs',
                        props.submitting && 'pointer-events-none opacity-60',
                      )}
                      style={{ 'min-height': '148px' }}
                    >
                      <Show when={isCurrent()}>
                        <span class="absolute right-2 top-2 z-10 flex size-4.5 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-xs">
                          <Check class="size-3 stroke-[3]" />
                        </span>
                      </Show>

                      <div class="relative mt-1 size-14 shrink-0 overflow-hidden rounded-full border border-separator/80 bg-surface shadow-xs">
                        <div class="absolute inset-0 flex items-center justify-center bg-surface-secondary font-mono text-[10px] text-muted">
                          {item.id}
                        </div>
                        <img
                          src={resolveAssetUrl(avatarAssetPath(item.id))}
                          alt={item.name}
                          class="relative size-full object-cover transition-transform duration-[var(--duration-base)] group-hover:scale-105"
                          onLoad={e => {
                            e.currentTarget.style.opacity = '1'
                          }}
                          onError={e => {
                            e.currentTarget.style.opacity = '0'
                          }}
                        />
                      </div>

                      <div class="mt-2.5 flex w-full min-w-0 flex-1 flex-col items-center justify-center px-1 text-center">
                        <div class="text-xs font-medium leading-snug text-foreground line-clamp-2" title={item.name}>
                          {item.name || `头像 ${item.id}`}
                        </div>
                        <div class="mt-1 font-mono text-[10px] tracking-tight tabular-nums text-muted">{item.id}</div>
                      </div>
                    </button>
                  )
                }}
              </For>
            </div>
          </Show>
        </div>

        <div class="flex items-center justify-end border-t border-separator pt-3">
          <Button size="sm" variant="secondary" onClick={props.onClose}>
            <ShieldCheck class="size-4 text-accent" />
            关闭
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
