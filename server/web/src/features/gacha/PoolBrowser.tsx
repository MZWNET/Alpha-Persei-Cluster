import type { GachaPoolEntry } from '../../api/gacha'
import type { PoolFilterState } from './catalog'
import { ShieldAlert, ShieldCheck, Sparkles, Zap } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Checkbox'
import { SearchInput, Select } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { defaultPoolFilter, isPoolLocked } from './catalog'

const gradeOptions = [
  { value: 'all', label: '全部评级' },
  { value: 'A', label: 'Grade A' },
  { value: 'B', label: 'Grade B' },
  { value: 'C', label: 'Grade C' },
]

const statusOptions = [
  { value: 'all', label: '全部状态' },
  { value: 'active', label: '仅在架' },
  { value: 'inactive', label: '仅未在架' },
]

const versionOptions = [
  { value: 'all', label: '全部版本' },
  { value: '311', label: 'Build 311 卡池' },
  { value: '229', label: 'Build 229 卡池' },
  { value: 'legacy', label: '历史旧池' },
]

export function PoolBrowser(props: {
  title: string
  description: string
  pools: GachaPoolEntry[]
  filteredPools: GachaPoolEntry[]
  filter: PoolFilterState
  activeInCat: number
  totalActive: number
  isVer311: boolean
  operatingPid: number | null
  onFilterChange: (filter: PoolFilterState) => void
  onToggle: (poolId: number, enabled: boolean) => void
}) {
  const isPoolActive = (pool: GachaPoolEntry) => {
    if (isPoolLocked(pool, props.isVer311)) return false
    return Boolean(pool.enabled || pool.active)
  }

  const filterDirty = () =>
    props.filter.keyword !== '' ||
    props.filter.grade !== 'all' ||
    props.filter.status !== 'all' ||
    props.filter.version !== 'all'

  return (
    <Section
      title={props.title}
      description={props.description}
      actions={
        <div class="flex items-center gap-2">
          <Badge tone={props.activeInCat > 0 ? 'accent' : 'danger'}>本类在架: {props.activeInCat} 个</Badge>
          <Badge tone={props.totalActive > 8 ? 'warning' : 'success'}>全服总在架: {props.totalActive} 个</Badge>
          <Badge tone="default">编目: {props.pools.length} 个</Badge>
        </div>
      }
      class="min-h-0 flex flex-1 flex-col"
    >
      <Card class="flex min-h-0 flex-1 flex-col space-y-4 p-4">
        <div class="flex shrink-0 flex-wrap items-center gap-2.5">
          <SearchInput
            aria-label="搜索角色或卡池名"
            class="min-w-[180px] flex-1"
            value={props.filter.keyword}
            onValueChange={keyword => props.onFilterChange({ ...props.filter, keyword })}
            placeholder="搜索角色或卡池名..."
          />

          <Select
            aria-label="按安全评级筛选"
            class="w-[125px]"
            options={gradeOptions}
            value={props.filter.grade}
            onValueChange={grade => props.onFilterChange({ ...props.filter, grade: grade as PoolFilterState['grade'] })}
          />

          <Select
            aria-label="按在架状态筛选"
            class="w-[115px]"
            options={statusOptions}
            value={props.filter.status}
            onValueChange={status =>
              props.onFilterChange({ ...props.filter, status: status as PoolFilterState['status'] })
            }
          />

          <Select
            aria-label="按版本来源筛选"
            class="w-[125px]"
            options={versionOptions}
            value={props.filter.version}
            onValueChange={version =>
              props.onFilterChange({ ...props.filter, version: version as PoolFilterState['version'] })
            }
          />

          <Show when={filterDirty()}>
            <Button
              size="sm"
              variant="ghost"
              class="h-8 px-2 text-xs text-muted hover:text-foreground"
              onClick={() => props.onFilterChange({ ...defaultPoolFilter })}
            >
              重置
            </Button>
          </Show>
        </div>

        <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted">
          <span>
            合法编目 <span class="font-mono font-semibold text-foreground">{props.pools.length}</span> 个 · 命中{' '}
            <span class="font-mono font-semibold text-foreground">{props.filteredPools.length}</span> 个
          </span>
          <span class="text-[11px] text-muted">至少保留 1 个在架卡池</span>
        </div>

        <div class="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          <Show
            when={props.filteredPools.length > 0}
            fallback={<div class="p-8 text-center text-sm text-muted">未找到匹配的卡池条目</div>}
          >
            <For each={props.filteredPools}>
              {pool => {
                const lockedByVersion = isPoolLocked(pool, props.isVer311)
                const active = isPoolActive(pool)
                const busy = props.operatingPid === pool.id
                const is311Selectable = pool.id === 5030601 || pool.id === 5030301

                return (
                  <div
                    class={cn(
                      'flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors',
                      lockedByVersion
                        ? 'border-separator/40 bg-surface-secondary/20 opacity-60'
                        : is311Selectable && active
                          ? 'border-secondary/40 bg-secondary/5 shadow-xs ring-1 ring-secondary/20'
                          : active
                            ? 'border-accent/30 bg-accent/5 shadow-xs'
                            : 'border-separator bg-surface hover:bg-surface-secondary/30',
                    )}
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <Show
                        when={pool.hero_id && pool.hero_id > 0}
                        fallback={
                          <Show
                            when={is311Selectable}
                            fallback={
                              <div class="flex size-9 shrink-0 items-center justify-center rounded-full border border-accent/20 bg-accent/10 text-accent">
                                <Sparkles class="size-4" />
                              </div>
                            }
                          >
                            <div class="flex size-9 shrink-0 items-center justify-center rounded-full border border-secondary/30 bg-secondary/15 text-secondary shadow-xs">
                              <Sparkles class="size-4" />
                            </div>
                          </Show>
                        }
                      >
                        <img
                          src={resolveAssetUrl(`extracted_assets/avatars/${pool.hero_id}.png`)}
                          alt={pool.hero_name}
                          class="size-9 shrink-0 rounded-full border border-separator bg-surface-secondary object-cover shadow-xs"
                          onError={event => {
                            event.currentTarget.src = resolveAssetUrl('extracted_assets/avatars/1053.png')
                          }}
                        />
                      </Show>

                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="truncate text-sm font-semibold text-foreground">
                            {pool.hero_name || pool.pool_name}
                          </span>
                          <Show when={is311Selectable}>
                            <Badge tone={lockedByVersion ? 'default' : 'accent'} class="text-[10px] font-bold">
                              Build 311 · 全自选
                            </Badge>
                          </Show>
                          <Badge tone="default" class="text-[10px]">
                            {pool.type_label}
                          </Badge>
                          <Show when={pool.grade === 'A'}>
                            <span class="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-success">
                              <ShieldCheck class="size-3" /> Grade A
                            </span>
                          </Show>
                          <Show when={pool.grade === 'B'}>
                            <span class="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-accent">
                              Grade B
                            </span>
                          </Show>
                          <Show when={pool.grade === 'C'}>
                            <span class="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-warning">
                              <ShieldAlert class="size-3" /> Grade C
                            </span>
                          </Show>
                        </div>
                        <Show when={pool.pool_name}>
                          <div class="mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-muted">
                            <span>{pool.pool_name}</span>
                            <Show when={Boolean(pool.activity_id && pool.activity_id > 0)}>
                              <>
                                <span>·</span>
                                <span class="inline-flex items-center gap-0.5 font-sans text-warning">
                                  <Zap class="size-3" /> 活动: {pool.activity_id}
                                </span>
                              </>
                            </Show>
                          </div>
                        </Show>
                        <Show when={is311Selectable}>
                          <div
                            class={cn(
                              'mt-0.5 flex items-center gap-1 text-[11px] font-medium',
                              lockedByVersion ? 'text-muted' : 'text-accent',
                            )}
                          >
                            <Sparkles class="size-3" />
                            <span>
                              {lockedByVersion
                                ? 'Build 311 专属全自选卡池 · 当前 Build 229 基线下已锁定禁发'
                                : '支持 26 位 S 级修正者全自选 · 独立保底序列'}
                            </span>
                          </div>
                        </Show>
                      </div>
                    </div>

                    <div class="flex shrink-0 items-center gap-2.5">
                      <Show
                        when={!lockedByVersion}
                        fallback={
                          <Badge tone="default" class="text-[10px] font-medium text-muted">
                            229锁定 (需311)
                          </Badge>
                        }
                      >
                        <Show
                          when={active}
                          fallback={
                            <Badge tone="default" class="text-[10px] text-muted">
                              未开放
                            </Badge>
                          }
                        >
                          <Badge tone={is311Selectable ? 'accent' : 'success'} class="text-[10px] font-semibold">
                            在架中
                          </Badge>
                        </Show>
                      </Show>
                      <Switch
                        checked={active}
                        label={lockedByVersion ? `卡池 ${pool.id} (229模式锁定禁用)` : `开启卡池 ${pool.id}`}
                        disabled={busy || lockedByVersion}
                        onCheckedChange={val => props.onToggle(pool.id, val)}
                      />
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
