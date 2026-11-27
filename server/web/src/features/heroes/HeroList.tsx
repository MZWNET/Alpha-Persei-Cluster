import type { HeroEntry } from '../../api/heroes'
import type { FilterType, SortField, SortOrder } from './catalog'
import { ChevronRight, Heart, Search, Star } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { SearchInput } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { visibleHeroes } from './catalog'

const filterTabs: Array<{ id: FilterType; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'unlocked', label: '已拥有' },
  { id: 'oath', label: '誓约' },
  { id: 'favorite', label: '收藏' },
]

const sortFields: Array<{ id: SortField; label: string }> = [
  { id: 'pinyin', label: '首字母' },
  { id: 'level', label: '等级' },
  { id: 'star', label: '品阶' },
]

function gradeBadgeClass(gradeName: string): string {
  if (gradeName === 'Ω') return 'bg-success/15 text-success border border-success/30'
  if (gradeName === 'SSS') return 'bg-amber-500/15 text-amber-500'
  if (gradeName === 'SS') return 'bg-purple-500/15 text-purple-400'
  return 'bg-surface-secondary text-muted'
}

function filterCount(
  heroes: HeroEntry[],
  statsOwned: number | undefined,
  statsOath: number | undefined,
  statsFavorite: number | undefined,
  id: FilterType,
): number {
  if (id === 'unlocked') return statsOwned ?? heroes.filter(h => h.unlocked).length
  if (id === 'oath') return statsOath ?? heroes.filter(h => h.is_oath).length
  if (id === 'favorite') return statsFavorite ?? heroes.filter(h => h.is_favorite).length
  return heroes.length
}

export function HeroList(props: {
  heroes: HeroEntry[]
  stats: { owned_count: number; oath_count: number; favorite_count: number } | null
  keyword: string
  filterType: FilterType
  sortField: SortField
  sortOrder: SortOrder
  selectedHeroId: number | null
  onKeywordInput: (value: string) => void
  onFilterChange: (value: FilterType) => void
  onSortFieldChange: (value: SortField) => void
  onToggleSortOrder: () => void
  onSelect: (heroId: number) => void
}) {
  const filtered = () => visibleHeroes(props.heroes, props.filterType, props.keyword, props.sortField, props.sortOrder)

  return (
    <div class="space-y-3">
      <Card class="space-y-3 p-3.5 shadow-xs">
        <SearchInput
          aria-label="搜索修正者"
          class="w-full"
          placeholder="搜索角色名 / 称号 / 拼音 / ID / 属性"
          value={props.keyword}
          onValueChange={props.onKeywordInput}
        />

        <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
          <For each={filterTabs}>
            {tab => (
              <button
                type="button"
                onClick={() => props.onFilterChange(tab.id)}
                class={cn(
                  'cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors duration-[var(--duration-fast)]',
                  props.filterType === tab.id
                    ? 'bg-accent font-semibold text-accent-foreground shadow-xs'
                    : 'bg-surface-secondary/70 text-muted hover:bg-surface-secondary hover:text-foreground',
                )}
              >
                {tab.label} (
                {filterCount(
                  props.heroes,
                  props.stats?.owned_count,
                  props.stats?.oath_count,
                  props.stats?.favorite_count,
                  tab.id,
                )}
                )
              </button>
            )}
          </For>
        </div>

        <div class="flex items-center justify-between gap-2 border-t border-separator/40 pt-2 text-xs">
          <div class="flex items-center gap-1 text-muted">
            <span class="shrink-0 text-[11px]">排序:</span>
            <For each={sortFields}>
              {field => (
                <button
                  type="button"
                  onClick={() => props.onSortFieldChange(field.id)}
                  class={cn(
                    'cursor-pointer rounded px-1.5 py-0.5 text-xs transition-colors duration-[var(--duration-fast)]',
                    props.sortField === field.id
                      ? 'bg-accent/20 font-semibold text-accent'
                      : 'text-muted hover:text-foreground',
                  )}
                >
                  {field.label}
                </button>
              )}
            </For>
          </div>

          <Button
            size="sm"
            variant="secondary"
            class="h-6.5 gap-1 border-separator/60 px-2 text-xs"
            onClick={() => props.onToggleSortOrder()}
          >
            {props.sortOrder === 'asc' ? (
              <>
                <span class="text-accent">↑</span>
                <span>升序</span>
              </>
            ) : (
              <>
                <span class="text-accent">↓</span>
                <span>降序</span>
              </>
            )}
          </Button>
        </div>
      </Card>

      <Show
        when={filtered().length > 0}
        fallback={
          <EmptyState
            icon={<Search class="size-8" />}
            title="未找到匹配的修正者"
            description="请尝试更换搜索关键字或重置分类筛选"
            class="py-12"
          />
        }
      >
        <div class="max-h-[510px] space-y-2 overflow-y-auto pr-1 cp-scroll">
          <For each={filtered()}>
            {hero => {
              const isSelected = () => props.selectedHeroId === hero.id
              return (
                <div
                  onClick={() => props.onSelect(hero.id)}
                  class={cn(
                    'group relative flex cursor-pointer items-center justify-between rounded-xl border p-2.5 transition-colors duration-[var(--duration-fast)]',
                    isSelected()
                      ? 'border-accent bg-accent/10 shadow-sm ring-1 ring-accent/30'
                      : 'border-separator bg-surface hover:border-accent/40 hover:bg-surface-secondary/30',
                    !hero.unlocked && 'opacity-70 hover:opacity-100',
                  )}
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <div class="relative shrink-0">
                      <Avatar
                        src={resolveAssetUrl(hero.avatar)}
                        name={hero.name}
                        size="lg"
                        class="size-11 ring-1 ring-separator/60"
                      />
                      <Show when={hero.is_oath}>
                        <span
                          class="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-rose-500 shadow-xs ring-1 ring-background"
                          title={`已誓约 Lv.${hero.oath_level || 1}`}
                        >
                          <Heart class="size-2.5 fill-white text-white" />
                        </span>
                      </Show>
                      <Show when={hero.is_favorite && !hero.is_oath}>
                        <span
                          class="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-amber-500 shadow-xs ring-1 ring-background"
                          title="特别关注"
                        >
                          <Star class="size-2.5 fill-white text-white" />
                        </span>
                      </Show>
                    </div>

                    <div class="min-w-0">
                      <div class="flex min-w-0 items-center gap-1.5">
                        <Show
                          when={hero.is_oath && hero.custom_name}
                          fallback={
                            <span class="truncate text-sm font-semibold text-foreground">{hero.official_name}</span>
                          }
                        >
                          <span class="truncate text-sm font-bold text-rose-500">{hero.custom_name}</span>
                          <span class="truncate text-[11px] text-muted">({hero.official_name})</span>
                        </Show>
                        <img
                          src={resolveAssetUrl(hero.element_icon)}
                          alt={hero.element_name}
                          title={`${hero.element_name}属性`}
                          class="size-4 shrink-0 object-contain drop-shadow-xs"
                          onError={e => {
                            e.currentTarget.style.display = 'none'
                          }}
                        />
                      </div>

                      <div class="mt-1 flex items-center gap-1.5 text-xs">
                        <Show
                          when={hero.unlocked}
                          fallback={<span class="text-[11px] text-muted">未招募 · 初始 {hero.grade_name}</span>}
                        >
                          <span class="font-medium text-muted">Lv.{hero.level}</span>
                          <span
                            class={cn(
                              'rounded px-1.5 py-0.2 font-mono text-[10px] font-bold',
                              gradeBadgeClass(hero.grade_name),
                            )}
                          >
                            {hero.grade_name}
                          </span>
                        </Show>
                        <Show when={hero.is_favorite && hero.is_oath}>
                          <span title="特别关注">
                            <Star class="size-3 shrink-0 fill-amber-400 text-amber-400" />
                          </span>
                        </Show>
                      </div>
                    </div>
                  </div>

                  <div class="flex shrink-0 items-center gap-2 pl-2">
                    <div
                      class="flex size-9 items-center justify-center rounded-lg border border-zinc-700/60 bg-zinc-800 p-1.5 shadow-xs transition-transform duration-[var(--duration-fast)] group-hover:scale-105"
                      title={`${hero.race_name}神系`}
                    >
                      <img
                        src={resolveAssetUrl(hero.race_icon)}
                        alt={hero.race_name}
                        class="size-full object-contain opacity-90 drop-shadow-xs transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100"
                        onError={e => {
                          e.currentTarget.style.display = 'none'
                        }}
                      />
                    </div>
                    <ChevronRight
                      class={cn(
                        'size-4 text-muted transition-transform duration-[var(--duration-fast)]',
                        isSelected() && 'translate-x-0.5 text-accent',
                      )}
                    />
                  </div>
                </div>
              )
            }}
          </For>
        </div>
      </Show>

      <div class="flex items-center justify-between px-1 text-[11px] text-muted">
        <span>
          已显示 {filtered().length} / {props.heroes.length} 位修正者
        </span>
        <Show when={props.keyword}>
          <button
            type="button"
            onClick={() => props.onKeywordInput('')}
            class="cursor-pointer text-accent hover:underline"
          >
            清空搜索
          </button>
        </Show>
      </div>
    </div>
  )
}
