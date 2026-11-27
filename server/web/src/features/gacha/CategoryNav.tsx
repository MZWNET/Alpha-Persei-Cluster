import type { PityGroupState } from '../../api/gacha'
import type { CategoryMeta } from './catalog'
import { For, Show } from 'solid-js'
import { IconBadge } from '../../components/layout/IconBadge'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'
import { pityBarTone } from './catalog'

export function CategoryNav(props: {
  categories: CategoryMeta[]
  pityStates: Record<string, PityGroupState>
  poolsBySeries: (seriesKey: string) => number
  selectedCat: string
  softPityStart: (category: CategoryMeta) => number
  onSelect: (catId: CategoryMeta['id']) => void
}) {
  const barToneClass = (tone: string) =>
    ({ warning: 'bg-warning', danger: 'bg-danger', accent: 'bg-accent', default: 'bg-accent' })[tone]

  return (
    <Section title="卡池分类中枢" description="点击切换四大卡池分类管理工作台">
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <For each={props.categories}>
          {cat => {
            const isSelected = () => props.selectedCat === cat.id
            const pState = () =>
              props.pityStates[cat.seriesKey] || {
                since_ssr: 0,
                pity_cap: cat.pityCap,
                is_up_guaranteed: 0,
              }
            const actCount = () => props.poolsBySeries(cat.seriesKey)

            return (
              <button
                type="button"
                class="block w-full text-start outline-none transition-transform active:scale-[0.99]"
                onClick={() => props.onSelect(cat.id)}
              >
                <Card
                  class={cn(
                    'h-full border p-4 transition-all duration-200',
                    isSelected()
                      ? 'border-accent bg-surface shadow-md ring-2 ring-accent'
                      : 'border-separator bg-surface/80 hover:bg-surface',
                  )}
                >
                  <div class="flex flex-row items-start justify-between gap-2 p-0 pb-2">
                    <div class="flex min-w-0 items-center gap-2.5">
                      <IconBadge icon={cat.icon} tone={isSelected() ? cat.tone : 'default'} size="sm" />
                      <div class="min-w-0">
                        <div class="font-mono text-[11px] text-muted">{cat.subTag}</div>
                        <div class="truncate text-sm font-semibold tracking-tight">{cat.title}</div>
                      </div>
                    </div>
                    <Show when={isSelected()}>
                      <Badge tone="accent" class="text-[10px]">
                        当前选中
                      </Badge>
                    </Show>
                  </div>

                  <div class="space-y-2.5 border-t border-separator p-0 pt-2">
                    <div class="flex items-baseline justify-between gap-2">
                      <span class="text-xs text-muted">当前保底水位</span>
                      <div class="font-mono text-base font-bold tabular-nums text-foreground">
                        {pState().since_ssr} <span class="text-xs font-normal text-muted">/ {cat.pityCap} 抽</span>
                      </div>
                    </div>

                    <div class="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                      <div
                        class={cn(
                          'h-full rounded-full transition-all duration-300',
                          barToneClass(pityBarTone(pState().since_ssr, props.softPityStart(cat), cat.pityCap)),
                        )}
                        style={{
                          width: `${Math.min(100, Math.max(0, (pState().since_ssr / cat.pityCap) * 100))}%`,
                        }}
                      />
                    </div>

                    <div class="flex items-center justify-between pt-1 text-[11px] text-muted">
                      <span>
                        在架卡池: <span class="font-semibold text-foreground">{actCount()}</span> 个
                      </span>
                      {cat.isOpenAllocation ? (
                        <span class="font-medium text-accent">开放调配</span>
                      ) : (
                        <span class="text-muted">稳态受控</span>
                      )}
                    </div>
                  </div>
                </Card>
              </button>
            )
          }}
        </For>
      </div>
    </Section>
  )
}
