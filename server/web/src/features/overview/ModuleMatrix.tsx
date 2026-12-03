import type { ModuleLayer, OverviewStatusData } from '../../api/overview'
import { createSignal, For, Show } from 'solid-js'
import { Section } from '../../components/layout/Section'
import { StatusDot } from '../../components/layout/StatusDot'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Field'
import { Tabs } from '../../components/ui/Tabs'
import { getModules } from './overviewData'

const layerLabels: { id: ModuleLayer | 'all'; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'gateway', label: '网关与分发' },
  { id: 'core_data', label: '中枢与存档' },
  { id: 'economy', label: '养成与经济' },
  { id: 'gameplay', label: '主线与挑战' },
  { id: 'activities', label: '活动与沙盘' },
  { id: 'ai_suite', label: 'AI 与成就' },
]

export function ModuleMatrix(props: { status: OverviewStatusData | null; isOnline: boolean }) {
  const [layer, setLayer] = createSignal<ModuleLayer | 'all'>('all')
  const [query, setQuery] = createSignal('')
  const modules = () => getModules(props.status, props.isOnline)
  const filtered = () => {
    const keyword = query().trim().toLowerCase()
    return modules().filter(
      mod =>
        (layer() === 'all' || mod.layer === layer()) &&
        `${mod.name} ${mod.code} ${mod.desc}`.toLowerCase().includes(keyword),
    )
  }

  return (
    <Section
      title="服务模块运行挂载状态"
      description="V5 离线单机全领域子系统挂载矩阵"
      class="lg:col-span-3"
      actions={
        <Badge tone={props.isOnline ? 'success' : 'accent'}>
          {props.isOnline
            ? `已加载 ${modules().filter(mod => mod.runtime_state === 'loaded' || mod.runtime_state === 'serving').length} / ${modules().length}`
            : '未启动'}
        </Badge>
      }
    >
      <Card class="h-full space-y-3 p-5">
        <Input
          type="search"
          aria-label="筛选服务模块"
          placeholder={`搜索 ${modules().length} 个服务模块（如 rogueteam、summer、ai）`}
          value={query()}
          onInput={event => setQuery(event.currentTarget.value)}
        />
        <Tabs
          items={layerLabels.map(tab => ({
            id: tab.id,
            label: `${tab.label} ${tab.id === 'all' ? modules().length : modules().filter(mod => mod.layer === tab.id).length}`,
          }))}
          active={layer()}
          onChange={id => setLayer(id as ModuleLayer | 'all')}
        />
        <div class="max-h-[390px] overflow-y-auto pr-1 cp-scroll">
          <Show
            when={filtered().length}
            fallback={
              <EmptyState
                title={props.isOnline ? '未匹配到符合条件的服务模块' : 'server未启动'}
                {...(props.isOnline ? {} : { description: '服务启动后显示各模块加载状态' })}
              />
            }
          >
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <For each={filtered()}>
                {mod => (
                  <div
                    title={`${mod.name}\n${mod.code}\n${mod.desc}`}
                    class="flex items-center justify-between rounded-xl border border-separator/60 bg-surface-secondary/40 p-2.5 transition-colors hover:bg-surface-secondary/80"
                  >
                    <div class="flex min-w-0 items-center gap-2.5">
                      <StatusDot tone={mod.tone} pulse={props.isOnline && mod.tone === 'success'} />
                      <div class="min-w-0">
                        <div class="truncate font-mono text-xs font-semibold text-foreground">{mod.name}</div>
                        <div class="mt-0.5 truncate text-[11px] text-muted">{mod.code}</div>
                        <div class="truncate text-[10px] text-muted/80">{mod.desc}</div>
                      </div>
                    </div>
                    <Badge tone={mod.tone} class="ml-2 shrink-0">
                      {mod.status}
                    </Badge>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>
      </Card>
    </Section>
  )
}
