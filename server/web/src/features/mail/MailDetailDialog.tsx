import type { Tone } from '../../components/ui/tone'
import { Mail as MailIcon, Paperclip } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { ItemSlot } from '../../components/items/ItemSlot'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { itemById, itemName } from '../../data/itemCatalog'

export interface MailDetailData {
  id: number | string
  title: string
  sender: string
  content: string
  sent_at_str: string
  attachments: Array<{ id: number; name?: string; number?: number; count?: number }>
  statusText: string
  statusColor?: Tone
  isFromAudit: boolean
}

export function MailDetailDialog(props: { open: boolean; mail: MailDetailData | null; onClose: () => void }) {
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      size="md"
      title={`邮件详情 #${props.mail?.id ?? ''}`}
      footer={
        <>
          <span class="mr-auto text-[11px] text-muted">
            {props.mail?.isFromAudit ? '来源：GM 派发专有持久化审计记录' : '来源：游戏玩家信箱 (mail 表)'}
          </span>
          <Button size="sm" variant="secondary" class="rounded-xl text-xs" onClick={props.onClose}>
            关闭
          </Button>
        </>
      }
    >
      <Show when={props.mail}>
        {mail => (
          <div class="space-y-4">
            <div class="flex items-center gap-2">
              <MailIcon class="size-5 text-accent" />
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <span>
                  发件人：<strong class="text-foreground">{mail().sender}</strong>
                </span>
                <span>·</span>
                <span>时间：{mail().sent_at_str}</span>
                <Show when={mail().statusText}>
                  <span>·</span>
                  <Badge tone={mail().statusColor ?? 'default'} class="h-4.5 px-1.5 text-[10px]">
                    {mail().statusText}
                  </Badge>
                </Show>
              </div>
            </div>
            <div class="space-y-1">
              <span class="text-[11px] font-medium text-muted">公文标题</span>
              <div class="select-text rounded-xl border border-separator/70 bg-surface-secondary/40 p-2.5 text-xs font-semibold text-foreground">
                {mail().title || '（无标题）'}
              </div>
            </div>

            <div class="space-y-1">
              <span class="text-[11px] font-medium text-muted">公文正文全文</span>
              <div class="cp-scroll max-h-48 select-text overflow-y-auto whitespace-pre-wrap rounded-xl border border-separator/70 bg-surface-secondary/30 p-3.5 font-mono text-xs leading-relaxed text-foreground">
                {mail().content || '（此邮件无文字正文）'}
              </div>
            </div>

            <div class="space-y-2">
              <span class="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <Paperclip class="size-3.5 text-accent" />
                附件资产明细 ({mail().attachments?.length ?? 0} 项)
              </span>

              <Show
                when={mail().attachments && mail().attachments.length > 0}
                fallback={
                  <div class="rounded-xl border border-dashed border-separator/60 p-4 text-center text-xs text-muted">
                    此邮件未携带任何附件资产
                  </div>
                }
              >
                <div class="cp-scroll grid max-h-40 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-separator/60 bg-surface-secondary/20 p-1 sm:grid-cols-2">
                  <For each={mail().attachments}>
                    {att => {
                      const info = itemById.get(att.id)
                      const count = att.number ?? att.count ?? 0
                      return (
                        <div class="flex items-center gap-2.5 rounded-xl border border-separator/60 bg-surface p-2 transition-colors duration-[var(--duration-fast)] hover:bg-surface-secondary/60">
                          <div class="pointer-events-none shrink-0">
                            <ItemSlot
                              strictIcon
                              id={att.id}
                              name={info ? itemName(info) : `ID ${att.id}`}
                              rare={info?.rare ?? 0}
                              iconFile={info?.icon_file ?? ''}
                              qualityFrame={info?.quality_frame || 'Item_box.webp'}
                              size="sm"
                              showCount={false}
                              showAddButton={false}
                            />
                          </div>
                          <div class="min-w-0 flex-1">
                            <div class="truncate text-xs font-medium text-foreground">
                              {info ? itemName(info) : `道具 #${att.id}`}
                            </div>
                            <div class="mt-0.5 flex items-center justify-between font-mono text-[11px] text-muted">
                              <span>ID: {att.id}</span>
                              <span class="font-semibold text-foreground">×{count.toLocaleString('en-US')}</span>
                            </div>
                          </div>
                        </div>
                      )
                    }}
                  </For>
                </div>
              </Show>
            </div>
          </div>
        )}
      </Show>
    </Dialog>
  )
}
