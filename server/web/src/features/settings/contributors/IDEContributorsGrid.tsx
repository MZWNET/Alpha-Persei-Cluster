import type { ToolCategory } from './data'
import type { LucideIcon } from '@lucide/solid'
import { Wrench } from '@lucide/solid'
import { Dynamic } from '@solidjs/web'
import { For, createMemo, createSignal } from 'solid-js'
import { Badge } from '../../../components/ui/Badge'
import { Card } from '../../../components/ui/Card'
import { cn } from '../../../lib/classes'
import { tools } from './data'

type FilterType = 'all' | ToolCategory

const filters: Array<{ id: FilterType; label: string; count: number }> = [
  { id: 'all', label: '全部', count: 20 },
  { id: 'reverse', label: '逆向与调试', count: 6 },
  { id: 'engine', label: '应用与引擎', count: 4 },
  { id: 'agent', label: '智能体工作台', count: 10 },
]

function ToolCard(props: {
  icon: LucideIcon
  name: string
  categoryLabel: string
  role: string
  tagColor: string
  iconColor: string
}) {
  return (
    <div class="group relative flex flex-col justify-between p-3.5 rounded-xl border border-separator/60 bg-surface-secondary/25 hover:bg-surface-secondary/70 transition-all duration-[var(--duration-fast)] hover:border-accent/40 hover:shadow-xs">
      <div>
        <div class="flex items-center justify-between gap-2 mb-2">
          <div class="size-8 rounded-lg flex items-center justify-center bg-surface border border-separator/60 transition-transform group-hover:scale-105 shadow-xs">
            <Dynamic component={props.icon} class={cn('size-4', props.iconColor)} />
          </div>
          <span class={cn('text-[10px] font-medium px-2 py-0.5 rounded-md border', props.tagColor)}>
            {props.categoryLabel}
          </span>
        </div>

        <div class="font-bold text-foreground text-sm font-sans tracking-tight line-clamp-1 mb-1 group-hover:text-accent transition-colors">
          {props.name}
        </div>

        <p class="text-[11px] text-muted leading-relaxed line-clamp-3">{props.role}</p>
      </div>

      <div class="mt-3 pt-2 border-t border-separator/40 flex items-center justify-between text-[10px] text-muted/80">
        <span class="font-mono">BUILD TOOL</span>
        <span class="text-emerald-500 font-medium">✓ 已认证</span>
      </div>
    </div>
  )
}

export default function IDEContributorsGrid() {
  const [filter, setFilter] = createSignal<FilterType>('all')

  const filteredTools = createMemo(() => {
    const current = filter()
    if (current === 'all') return tools
    return tools.filter(tool => tool.category === current)
  })

  return (
    <Card class="p-6 border border-separator/60 bg-surface shadow-sm space-y-6">
      {/* 顶部标题栏与筛选器 */}
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-separator pb-4">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <Wrench class="size-5 text-accent" />
            <h3 class="text-base font-bold text-foreground tracking-tight">
              参与构建的 IDE 与工程工具链 (IDEs & Engineering Toolchains)
            </h3>
            <Badge tone="accent" class="font-mono text-xs">
              20 Tools
            </Badge>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-secondary border border-separator text-muted">
              排名不分先后
            </span>
          </div>
          <p class="text-xs text-muted mt-1 leading-relaxed">
            本项目从底层协议逆向、汇编断点调试、引擎资产解包、WinUI 原生构建到多智能体自主结对开发所依仗的核心工具环境。
          </p>
        </div>

        {/* 分类筛选标签 */}
        <div
          role="group"
          aria-label="工具分类筛选"
          class="flex items-center gap-1.5 p-1 rounded-xl bg-surface-secondary/70 border border-separator/50 self-start sm:self-auto shrink-0"
        >
          <For each={filters}>
            {item => (
              <button
                type="button"
                aria-pressed={filter() === item.id ? 'true' : 'false'}
                onClick={() => setFilter(item.id)}
                class={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                  filter() === item.id
                    ? 'bg-surface text-foreground font-bold shadow-xs border border-separator/60'
                    : 'text-muted hover:text-foreground',
                )}
              >
                {item.label} ({item.count})
              </button>
            )}
          </For>
        </div>
      </div>

      {/* 20 款工具卡片矩阵 */}
      <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
        <For each={filteredTools()}>
          {tool => (
            <ToolCard
              icon={tool.icon}
              name={tool.name}
              categoryLabel={tool.categoryLabel}
              role={tool.role}
              tagColor={tool.tagColor}
              iconColor={tool.iconColor}
            />
          )}
        </For>
      </div>
    </Card>
  )
}
