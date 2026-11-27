import type { DrawRecordItem } from '../../api/gacha'
import { Dices } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'
import { historyStatsOf, isServantRecord } from './catalog'

export function HistoryTable(props: { title: string; description: string; records: DrawRecordItem[] }) {
  const stats = () => historyStatsOf(props.records)

  return (
    <Section
      title={props.title}
      description={props.description}
      actions={
        <Badge tone="default" class="font-mono">
          记录: {props.records.length} 条
        </Badge>
      }
      class="h-full min-h-0 flex flex-1 flex-col"
    >
      <Card class="flex h-full min-h-0 flex-1 flex-col space-y-2.5 p-4">
        <div class="flex shrink-0 items-center justify-between border-b border-separator pb-2 text-xs text-muted">
          <div class="flex items-center gap-2.5">
            <span class="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-500">
              <span class="size-2 rounded-full bg-amber-500" />
              SSR: {stats().ssr}
            </span>
            <span class="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-purple-400">
              <span class="size-2 rounded-full bg-purple-400" />
              SR: {stats().sr}
            </span>
            <span class="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-blue-400">
              <span class="size-2 rounded-full bg-blue-400" />
              R: {stats().r}
            </span>
          </div>
          <span class="font-mono text-[11px] text-muted">上限 100 条</span>
        </div>

        <div class="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
          <Show
            when={props.records.length > 0}
            fallback={
              <div class="flex h-full flex-col items-center justify-center py-12 text-center text-sm text-muted">
                <Dices class="mb-2 size-8 opacity-40" />
                <div>暂无该卡池抽卡历史记录</div>
                <div class="mt-1 text-[11px] opacity-70">在游戏内探测抽取后将自动同步至此</div>
              </div>
            }
          >
            <For each={props.records}>
              {rec => {
                const isSSR = rec.rare === 'SSR'
                const isSR = rec.rare === 'SR'
                const isServant = isServantRecord(rec)

                const slotToneClass = isSSR
                  ? 'border-amber-500/60 bg-gradient-to-b from-amber-500/20 via-amber-500/5 to-transparent ring-1 ring-amber-500/30'
                  : isSR
                    ? 'border-purple-500/50 bg-gradient-to-b from-purple-500/20 via-purple-500/5 to-transparent ring-1 ring-purple-500/25'
                    : 'border-blue-500/40 bg-gradient-to-b from-blue-500/15 via-blue-500/5 to-transparent'

                return (
                  <div
                    class={cn(
                      'flex items-center justify-between gap-3 rounded-xl border p-2 transition-colors',
                      isSSR
                        ? 'border-amber-500/30 bg-amber-500/5 shadow-xs'
                        : isSR
                          ? 'border-purple-500/20 bg-purple-500/5'
                          : 'border-separator bg-surface hover:bg-surface-secondary/30',
                    )}
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <div
                        class={cn(
                          'relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-surface-secondary/50 shadow-xs',
                          slotToneClass,
                        )}
                      >
                        <img
                          src={resolveAssetUrl(rec.img)}
                          alt={rec.item_name}
                          class={cn(
                            'size-full drop-shadow-sm transition-transform duration-200',
                            isServant ? 'object-contain p-0.5' : 'object-cover',
                          )}
                          onError={event => {
                            // 智能兜底：钥从回退到官方3星小图标，角色回退到官方角色头像
                            event.currentTarget.src = resolveAssetUrl(
                              isServant
                                ? 'extracted_assets/servants/icons/2310001.png'
                                : 'extracted_assets/avatars/1084.png',
                            )
                          }}
                        />
                      </div>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5">
                          <span class="truncate text-xs font-semibold text-foreground">{rec.item_name}</span>
                          <Show when={isServant}>
                            <span class="shrink-0 scale-90 origin-left rounded border border-separator/50 bg-surface-secondary px-1 py-0.2 font-sans text-[10px] text-muted-foreground/80">
                              钥从
                            </span>
                          </Show>
                        </div>
                        <div class="font-mono text-[10px] text-muted">{rec.draw_time || '时间未记录'}</div>
                      </div>
                    </div>

                    <div class="flex shrink-0 items-center gap-1.5">
                      <Show when={isSSR}>
                        <span class="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-500 shadow-xs">
                          SSR
                        </span>
                      </Show>
                      <Show when={isSR}>
                        <span class="rounded border border-purple-500/30 bg-purple-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-400">
                          SR
                        </span>
                      </Show>
                      <Show when={!isSSR && !isSR}>
                        <span class="rounded border border-blue-500/20 bg-blue-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-400">
                          R
                        </span>
                      </Show>
                    </div>
                  </div>
                )
              }}
            </For>
          </Show>
        </div>
      </Card>
    </Section>
  )
}
