import type { MailDraftAttachment } from '../../lib/mailDraft'
import type { JSX } from '@solidjs/web'
import { Inbox, Minus, Plus, Trash2 } from '@lucide/solid'
import { For, Show, createMemo } from 'solid-js'
import { ItemSlot } from '../../components/items/ItemSlot'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'

export function DraftList(props: {
  attachments: MailDraftAttachment[]
  activeUid: number
  formValid: boolean
  isSubmitting: boolean
  leftCardHeight: number
  onCountChange: (id: number, delta: number) => void
  onCountInput: (id: number, value: string) => void
  onToggleSelect: (id: number) => void
  onToggleSelectAll: () => void
  onRemove: (id: number) => void
  onClearAll: () => void
  onSend: () => void
}) {
  const totalCheckedTypes = createMemo(() => props.attachments.filter(a => a.selected !== false).length)
  const totalCheckedCount = createMemo(() =>
    props.attachments.filter(a => a.selected !== false).reduce((sum, a) => sum + a.count, 0),
  )
  const allSelected = createMemo(
    () => props.attachments.length > 0 && props.attachments.every(a => a.selected !== false),
  )

  const rowStyle = (): JSX.CSSProperties | undefined =>
    props.leftCardHeight > 0 ? { height: `${props.leftCardHeight}px` } : undefined

  return (
    <div class="flex flex-col">
      <Section
        title="待发附件清单"
        description="勾选确认要发送的资产，未勾选者暂存保留"
        class="flex flex-col"
        actions={
          <Show when={props.attachments.length > 0}>
            <div class="flex items-center gap-2">
              <button
                type="button"
                onClick={props.onToggleSelectAll}
                class="cursor-pointer text-xs font-medium text-accent hover:underline"
              >
                {allSelected() ? '取消全选' : '全选'}
              </button>
              <span class="text-xs text-separator/60">|</span>
              <button
                type="button"
                onClick={props.onClearAll}
                class="flex cursor-pointer items-center gap-1 text-xs text-muted hover:text-danger"
              >
                <Trash2 class="size-3" />
                清空
              </button>
            </div>
          </Show>
        }
      >
        <div style={rowStyle()}>
          <Card class="flex h-full flex-col p-5">
            <div class="cp-scroll mb-3 min-h-0 flex-1 space-y-2 overflow-y-auto rounded-xl border border-separator/60 bg-surface-secondary/20 p-2 pr-1.5">
              <Show
                when={props.attachments.length > 0}
                fallback={
                  <div class="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-separator/80 p-6 text-center text-muted">
                    <Inbox class="mb-2 size-8 stroke-[1.5] opacity-40" />
                    <p class="text-sm font-medium">暂无待发附件</p>
                    <p class="mt-1 max-w-[240px] text-xs text-muted-foreground">
                      在左侧智能检索框输入全名搜索或填入 ID，亦可在背包面板点击 ＋ 批量装填。
                    </p>
                  </div>
                }
              >
                <For each={props.attachments}>
                  {item => {
                    const isChecked = item.selected !== false
                    return (
                      <div
                        class={cn(
                          'flex items-center gap-2.5 rounded-xl border p-2 transition-colors duration-[var(--duration-fast)]',
                          isChecked
                            ? 'border-separator/70 bg-surface-secondary/50 hover:bg-surface-secondary/80'
                            : 'border-separator/30 bg-surface-secondary/15 opacity-55 hover:opacity-80',
                        )}
                      >
                        <label class="flex shrink-0 cursor-pointer items-center pl-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => props.onToggleSelect(item.id)}
                            class="size-4 cursor-pointer rounded border-separator/80 bg-surface accent-accent"
                          />
                        </label>

                        <div class="shrink-0">
                          <ItemSlot
                            strictIcon
                            id={item.id}
                            name={item.name}
                            rare={item.rare}
                            iconFile={item.icon_file}
                            qualityFrame={item.quality_frame}
                            size="sm"
                            showCount={false}
                            showAddButton={false}
                          />
                        </div>

                        <div class="min-w-0 flex-1">
                          <div class="truncate text-xs font-semibold">{item.name}</div>
                          <div class="mt-0.5 font-mono text-[11px] text-muted">ID: {item.id}</div>
                        </div>

                        <div class="flex shrink-0 items-center gap-1">
                          <IconButton
                            label="减少 10"
                            size="sm"
                            variant="secondary"
                            class="size-6 border-separator/80"
                            onClick={() => props.onCountChange(item.id, -10)}
                          >
                            <Minus class="size-3" />
                          </IconButton>

                          <input
                            type="number"
                            value={item.count}
                            min={1}
                            onInput={e => props.onCountInput(item.id, e.currentTarget.value)}
                            class="w-14 rounded border border-separator/80 bg-surface px-1 py-0.5 text-center font-mono text-xs tabular-nums outline-none focus:ring-1 focus:ring-accent"
                          />

                          <IconButton
                            label="增加 10"
                            size="sm"
                            variant="secondary"
                            class="size-6 border-separator/80"
                            onClick={() => props.onCountChange(item.id, 10)}
                          >
                            <Plus class="size-3" />
                          </IconButton>

                          <IconButton
                            label={`移除 ${item.name}`}
                            size="sm"
                            variant="ghost"
                            class="ml-0.5 size-6 text-muted hover:text-danger"
                            onClick={() => props.onRemove(item.id)}
                          >
                            <Trash2 class="size-3.5" />
                          </IconButton>
                        </div>
                      </div>
                    )
                  }}
                </For>
              </Show>
            </div>

            <div class="my-2 h-px w-full shrink-0 bg-separator/60" />

            <div class="shrink-0 space-y-2.5">
              <div class="flex items-center justify-between text-xs">
                <span class="text-muted">受控目标 UID:</span>
                <Badge tone="accent" class="font-mono">
                  {props.activeUid}
                </Badge>
              </div>

              <div class="flex items-center justify-between text-xs">
                <span class="text-muted">待发资产统计:</span>
                <span class="font-medium">
                  已勾选 <span class="font-bold text-accent">{totalCheckedTypes()}</span> / {props.attachments.length}{' '}
                  类 · 累计 <span class="font-mono font-bold">{totalCheckedCount().toLocaleString('en-US')}</span> 件
                </span>
              </div>

              <Button
                size="md"
                class="w-full gap-2 bg-accent font-semibold text-accent-foreground shadow-sm"
                onClick={props.onSend}
                disabled={!props.formValid || props.isSubmitting}
                loading={props.isSubmitting}
              >
                <Show when={props.isSubmitting} fallback="确认投递邮件">
                  正在写入数据库与广播...
                </Show>
              </Button>

              <Show when={!props.formValid}>
                <p class="text-center text-[11px] text-danger">请先修正公文表单中的校验错误后再行投递</p>
              </Show>
            </div>
          </Card>
        </div>
      </Section>
    </div>
  )
}
