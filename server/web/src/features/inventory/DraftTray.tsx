import type { MailDraftAttachment } from '../../lib/mailDraft'
import { Mail, Package, Trash } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { ItemSlot } from '../../components/items/ItemSlot'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'

export function DraftTray(props: {
  open: boolean
  onClose: () => void
  draft: MailDraftAttachment[]
  onUpdateCount: (id: number, count: number) => void
  onRemove: (id: number) => void
  onClear: () => void
}) {
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title="邮件附件草稿池"
      size="md"
      footer={
        <>
          <Button
            size="sm"
            variant="ghost"
            class="text-xs text-danger hover:bg-danger/10"
            disabled={props.draft.length === 0}
            onClick={props.onClear}
          >
            清空草稿
          </Button>
          <Button size="sm" variant="ghost" onClick={props.onClose}>
            取消
          </Button>
          <Button size="sm" variant="secondary" onClick={props.onClose}>
            确定
          </Button>
        </>
      }
    >
      <div class="space-y-3">
        <div class="flex items-center gap-2 border-b border-separator/50 pb-2 text-xs text-muted">
          <Mail class="size-4 text-accent" />
          <Show when={props.draft.length > 0}>
            <Badge tone="accent">{props.draft.length} 项暂存</Badge>
          </Show>
          <span>此处暂存的物品将在后续「邮件系统」中作为附件统一配发。</span>
        </div>

        <div class="cp-scroll max-h-[45vh] overflow-y-auto">
          <Show
            when={props.draft.length > 0}
            fallback={
              <div class="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted">
                <Package class="size-8 opacity-40" />
                <p class="text-sm">附件池暂无物品</p>
                <p class="text-xs">点击物品卡片右上角的 “+” 号可快捷加入</p>
              </div>
            }
          >
            <div class="divide-y divide-separator/60">
              <For each={props.draft}>
                {row => (
                  <div class="flex items-center gap-3 py-2.5">
                    <ItemSlot
                      strictIcon
                      id={row.id}
                      name={row.name}
                      rare={row.rare}
                      iconFile={row.icon_file}
                      qualityFrame={row.quality_frame}
                      size="sm"
                      showCount={false}
                    />
                    <div class="min-w-0 flex-1">
                      <div class="truncate text-sm font-medium text-foreground">{row.name}</div>
                      <div class="font-mono text-xs text-muted">ID {row.id}</div>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <span class="text-xs text-muted">数量:</span>
                      <input
                        type="number"
                        min={1}
                        max={9999999}
                        value={row.count}
                        onChange={e => props.onUpdateCount(row.id, Number.parseInt(e.currentTarget.value, 10) || 1)}
                        class="w-18 rounded-md border border-separator bg-background px-2 py-1 text-center font-mono text-xs tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
                      />
                    </div>
                    <IconButton
                      label="移除此项"
                      size="sm"
                      variant="ghost"
                      class="text-danger hover:bg-danger/10"
                      onClick={() => props.onRemove(row.id)}
                    >
                      <Trash class="size-3.5" />
                    </IconButton>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>
    </Dialog>
  )
}
