import type { LeaderboardItem, LeaderboardSource, LeaderboardsData } from '../../api/aiChat'
import type { LucideIcon } from '@lucide/solid'
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Drama,
  ExternalLink,
  Gauge,
  RefreshCw,
  Scroll,
  Search,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from '@lucide/solid'
import { Dynamic } from '@solidjs/web'
import { For, Show, createMemo, createSignal } from 'solid-js'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'
import { ProviderLogo } from './providerBrand'

const providerFilters = [
  { id: 'all', label: '全部' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Claude' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'glm', label: '智谱/GLM' },
  { id: 'ollama', label: '开源/本地' },
]

const sourceIcons = {
  eqbench_creative: BookOpen,
  eqbench_longform: Scroll,
  lmsys_arena: Swords,
  artificial_analysis: Zap,
  aa_quality: Brain,
  aa_speed: Gauge,
  openrouter_rp: Drama,
  composite_average: Sparkles,
} satisfies Record<string, LucideIcon>

export function Leaderboards(props: {
  data: LeaderboardsData | null
  activeSourceId: string
  onSourceChange: (id: string) => void
  errors: string[]
  isRefreshing: boolean
  onRefresh: () => void
  onApplyModel: (item: LeaderboardItem) => void
  currentModel: string
}) {
  const [providerFilter, setProviderFilter] = createSignal('all')
  const [search, setSearch] = createSignal('')

  const currentSource = createMemo(() => {
    const sources = props.data?.sources || []
    return sources.find(s => s.id === props.activeSourceId)
  })

  const filteredItems = createMemo(() => {
    const src = currentSource()
    if (!src?.items) return []
    return src.items.filter(it => {
      if (providerFilter() !== 'all') {
        if (providerFilter() === 'glm') {
          const isGlm =
            it.provider === 'glm' ||
            it.model.toLowerCase().includes('glm') ||
            it.model.toLowerCase().includes('ox-alpha')
          if (!isGlm) return false
        } else if (it.provider !== providerFilter()) {
          return false
        }
      }
      const q = search().trim().toLowerCase()
      if (q) {
        const matchName = it.model.toLowerCase().includes(q)
        const matchTag = (it.tags || []).some(t => t.toLowerCase().includes(q))
        const matchOxAlphaAlias =
          it.model.toLowerCase().includes('ox-alpha') &&
          ('glm 5.3 flash'.includes(q) || '智谱'.includes(q) || 'glm'.includes(q))
        if (!matchName && !matchTag && !matchOxAlphaAlias) return false
      }
      return true
    })
  })

  const maxScore = createMemo(() => {
    const src = currentSource()
    if (!src?.items) return 100
    return Math.max(...src.items.map(i => i.score || 0), 100)
  })

  const isCurrentModel = (item: LeaderboardItem) =>
    props.currentModel.toLowerCase() === item.model.toLowerCase() ||
    (props.currentModel.toLowerCase() === 'glm-5.3-flash' && item.model.toLowerCase() === 'ox-alpha')

  return (
    <Card class="flex flex-col space-y-5 overflow-hidden rounded-2xl p-6 shadow-none">
      {/* 顶栏信息与动作 */}
      <div class="flex flex-col gap-3 border-b border-separator/60 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <div class="grid size-8 place-items-center rounded-xl bg-amber-500/15 text-amber-500">
              <Trophy class="size-4" />
            </div>
            <h3 class="text-base font-bold tracking-tight text-foreground">模型评测与目录</h3>
            <span class="rounded-md bg-muted/20 px-1.5 py-0.5 text-[11px] font-normal text-muted">公开数据</span>
          </div>
          <p class="text-xs leading-relaxed text-muted">
            查看写作评测、Arena 文本排名与 OpenRouter 模型目录，各来源单独记录更新时间。
          </p>
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-2">
          <Show when={props.data?.updated_at}>
            <span class="font-mono text-[11px] text-muted">最近获取新数据：{props.data?.updated_at}</span>
          </Show>
          <Show when={currentSource()?.url}>
            <a
              href={currentSource()?.url}
              target="_blank"
              rel="noreferrer"
              class="inline-flex items-center gap-1 rounded-lg border border-accent/20 bg-accent/10 px-2.5 py-1 text-xs text-accent transition-colors hover:underline"
            >
              <ExternalLink class="size-3" />
              来源网站
            </a>
          </Show>
          <Button
            size="sm"
            variant="secondary"
            class="rounded-xl text-xs"
            disabled={props.isRefreshing}
            onClick={props.onRefresh}
          >
            <RefreshCw class={cn('size-3.5', props.isRefreshing && 'animate-spin')} />
            {props.isRefreshing ? '拉取中...' : '重新同步数据'}
          </Button>
        </div>
      </div>

      <Show when={props.errors.length > 0}>
        <div role="status" class="space-y-1 text-xs text-warning">
          <For each={props.errors}>{message => <p>{message}</p>}</For>
        </div>
      </Show>

      {/* 数据源切换 Tab 胶囊 */}
      <Show when={(props.data?.sources || []).length > 0}>
        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-1.5 rounded-xl border border-separator/70 bg-surface-secondary/50 p-1">
            <For each={props.data?.sources || []}>
              {src => {
                const active = () => props.activeSourceId === src.id
                const isComposite = src.id === 'composite_average'
                const Icon = sourceIcons[src.id as keyof typeof sourceIcons]
                return (
                  <button
                    type="button"
                    onClick={() => {
                      props.onSourceChange(src.id)
                      setSearch('')
                    }}
                    class={cn(
                      'flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium',
                      active()
                        ? isComposite
                          ? 'bg-amber-600 font-semibold text-white shadow-xs'
                          : 'bg-accent font-semibold text-accent-foreground shadow-xs'
                        : isComposite
                          ? 'font-semibold text-amber-600 hover:bg-amber-500/10 dark:text-amber-400'
                          : 'text-muted hover:bg-surface/80 hover:text-foreground',
                    )}
                  >
                    <Show when={Icon}>{icon => <Dynamic component={icon()} class="size-3.5" />}</Show>
                    <span>{src.name}</span>
                    <span
                      class={cn(
                        'rounded-full px-1 text-[10px]',
                        active() ? 'bg-white/20 text-white' : 'bg-muted/20 text-muted',
                      )}
                    >
                      {src.items?.length || 0}
                    </span>
                  </button>
                )
              }}
            </For>
          </div>

          {/* 当前数据源说明栏 / 娱乐自嗨榜免责声明横幅 */}
          <Show when={currentSource()} fallback={null}>
            <Show
              when={currentSource()?.id === 'composite_average'}
              fallback={<SourceIntro source={currentSource()!} />}
            >
              <div class="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                <AlertTriangle class="mt-0.5 size-5 shrink-0 text-amber-500" />
                <div class="space-y-1">
                  <div class="flex items-center gap-2 text-sm font-bold">
                    <span>🎲 综合平均天梯 · 娱乐参考</span>
                    <span class="rounded bg-amber-500/20 px-1.5 py-0.2 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      无任何官方参考价值
                    </span>
                  </div>
                  <p class="text-amber-800/90 dark:text-amber-300/90">
                    汇总 EQ-Bench 与 Arena 中的 {currentSource()?.items?.length || 0}{' '}
                    款模型，未上榜按第46名折算平均名次。 OpenRouter 目录和未接入的 AA 数据不参与计算。
                  </p>
                </div>
              </div>
            </Show>
          </Show>

          {/* 过滤工具条：厂商过滤与搜索 */}
          <div class="flex flex-col justify-between gap-2.5 pt-1 sm:flex-row sm:items-center">
            <div class="flex flex-wrap items-center gap-1">
              <span class="mr-1 text-xs font-medium text-muted">厂商筛选:</span>
              <For each={providerFilters}>
                {f => (
                  <button
                    type="button"
                    onClick={() => setProviderFilter(f.id)}
                    class={cn(
                      'cursor-pointer rounded-md border px-2 py-0.5 text-xs font-medium',
                      providerFilter() === f.id
                        ? 'border-accent bg-accent/15 font-semibold text-accent'
                        : 'border-separator/60 bg-surface-secondary/40 text-muted hover:text-foreground',
                    )}
                  >
                    {f.label}
                  </button>
                )}
              </For>
            </div>

            <div class="relative flex items-center">
              <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted" />
              <input
                type="text"
                value={search()}
                onInput={e => setSearch(e.currentTarget.value)}
                placeholder="搜索模型名称 / 特色标签..."
                class="w-56 rounded-xl border border-separator/80 bg-surface-secondary/60 py-1 pl-8 pr-3 font-mono text-xs text-foreground placeholder:text-muted/70 outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* 榜单表格展示 */}
          <Show when={currentSource()?.items}>
            <div class="overflow-hidden rounded-xl border border-separator/80 bg-background/50">
              <div class="overflow-x-auto">
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-separator/80 bg-surface-secondary/70 text-[11px] font-medium text-muted">
                      <th class="w-14 px-3 py-2.5 text-center">
                        {currentSource()?.id === 'composite_average'
                          ? '综合'
                          : currentSource()?.id === 'openrouter_rp'
                            ? '序号'
                            : '排名'}
                      </th>
                      <th class="px-3 py-2.5">模型名称</th>
                      <th class="w-24 px-3 py-2.5">服务厂商</th>
                      <th class="w-40 px-3 py-2.5">
                        {currentSource()?.id === 'composite_average' ? '平均名次' : currentSource()?.metric_name}
                      </th>
                      <th class="px-3 py-2.5">
                        {currentSource()?.id === 'composite_average'
                          ? '上榜频次 / 真实在榜均名 / 特色标签'
                          : '专项指标 / 特色标签'}
                      </th>
                      <th class="w-28 px-3 py-2.5 text-right">快捷操作</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-separator/40 font-sans">
                    <For each={filteredItems()}>
                      {item => (
                        <LeaderboardRow
                          item={item}
                          isCurrent={isCurrentModel(item)}
                          maxScore={maxScore()}
                          onApply={() => props.onApplyModel(item)}
                        />
                      )}
                    </For>
                    <Show when={filteredItems().length === 0}>
                      <tr>
                        <td colspan={6} class="py-8 text-center text-xs text-muted">
                          {currentSource()?.status === 'unavailable'
                            ? '尚未接入实时数据'
                            : (currentSource()?.items || []).length === 0
                              ? '尚无榜单数据，请点击重新同步数据'
                              : '未找到符合当前筛选条件的模型'}
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>
            </div>
          </Show>
        </div>
      </Show>
    </Card>
  )
}

function SourceIntro(props: { source: LeaderboardSource }) {
  return (
    <div class="flex flex-col justify-between gap-2 rounded-xl border border-separator/50 bg-surface-secondary/40 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center">
      <div class="space-y-0.5">
        <span class="mr-2 font-semibold text-foreground">【{props.source.name}】</span>
        <span class="text-muted">{props.source.description}</span>
        <p class="mt-1 text-[11px] text-muted">
          {props.source.updated_at ? `数据获取时间：${props.source.updated_at}` : '尚无数据'}
          {props.source.status === 'cached' && ' · 本地缓存'}
          {props.source.error && ` · ${props.source.error}`}
        </p>
      </div>
      <span class="shrink-0 font-mono text-[11px] font-medium text-accent">核心指标：{props.source.metric_name}</span>
    </div>
  )
}

function LeaderboardRow(props: { item: LeaderboardItem; isCurrent: boolean; maxScore: number; onApply: () => void }) {
  const item = () => props.item

  const providerPill = () =>
    cn(
      'inline-block rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase',
      item().provider === 'openai' && 'bg-blue-500/15 text-blue-500',
      item().provider === 'anthropic' && 'bg-amber-500/15 text-amber-500',
      item().provider === 'gemini' && 'bg-emerald-500/15 text-emerald-500',
      item().provider === 'deepseek' && 'bg-cyan-500/15 text-cyan-500',
      item().provider === 'ollama' && 'bg-purple-500/15 text-purple-500',
      item().provider === 'custom' && 'bg-neutral-500/15 text-neutral-400',
    )

  return (
    <tr class={cn('transition-colors hover:bg-surface-secondary/40', props.isCurrent && 'bg-accent/5 font-medium')}>
      {/* 排名徽章 */}
      <td class="px-3 py-2.5 text-center">
        <Show
          when={item().rank > 3}
          fallback={
            <Show
              when={item().rank === 1}
              fallback={
                <Show
                  when={item().rank === 2}
                  fallback={
                    <span class="inline-grid size-6 place-items-center rounded-full bg-amber-700/20 text-xs font-bold text-amber-600">
                      🥉
                    </span>
                  }
                >
                  <span class="inline-grid size-6 place-items-center rounded-full bg-slate-400/20 text-xs font-bold text-slate-300">
                    🥈
                  </span>
                </Show>
              }
            >
              <span class="inline-grid size-6 place-items-center rounded-full bg-amber-500/20 text-xs font-bold text-amber-500">
                🥇
              </span>
            </Show>
          }
        >
          <span class="font-mono text-[11px] text-muted">#{item().rank}</span>
        </Show>
      </td>

      {/* 模型名称 + 统一厂商图标 */}
      <td class="px-3 py-2.5 font-mono font-medium text-foreground">
        <div class="flex flex-wrap items-center gap-2">
          <ProviderLogo provider={item().provider} model={item().model} />
          <span class="font-semibold">{item().model}</span>
          <Show when={item().model.trim() === 'gpt-5.6'}>
            <span class="rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.2 font-sans text-[9px] font-semibold tracking-tight text-emerald-600 dark:text-emerald-400">
              → 默认指向 sol
            </span>
          </Show>
          <Show when={item().model.toLowerCase().includes('ox-alpha')}>
            <span class="flex items-center gap-1 rounded border border-teal-500/30 bg-teal-500/15 px-1.5 py-0.2 font-sans text-[9px] font-semibold tracking-tight text-teal-600 dark:text-teal-400">
              <span>智谱GLM</span>
              <span class="opacity-60">·</span>
              <span>更名 GLM 5.3 Flash</span>
            </span>
          </Show>
          <Show when={item().model.toLowerCase() === 'glm-5.3-flash'}>
            <span class="rounded border border-teal-500/30 bg-teal-500/15 px-1.5 py-0.2 font-sans text-[9px] font-semibold tracking-tight text-teal-600 dark:text-teal-400">
              原名 OX-ALPHA
            </span>
          </Show>
        </div>
      </td>

      {/* 厂商胶囊 */}
      <td class="px-3 py-2.5">
        <span class={providerPill()}>{item().provider}</span>
      </td>

      {/* 核心跑分与进度条 */}
      <td class="px-3 py-2.5">
        <div class="space-y-1">
          <div class="flex items-center justify-between font-mono text-[11px]">
            <span class="font-bold text-foreground">{item().metric_val}</span>
            <Show when={item().sub_score && item().sub_score !== item().metric_val}>
              <span class="text-[10px] text-muted">{item().sub_score}</span>
            </Show>
          </div>
          <Show when={item().score != null}>
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-separator/50">
              <div
                class={cn(
                  'h-full rounded-full',
                  item().rank <= 3 ? 'bg-amber-500' : item().rank <= 10 ? 'bg-accent' : 'bg-muted/80',
                )}
                style={{ width: `${Math.min(100, Math.max(15, ((item().score || 0) / props.maxScore) * 100))}%` }}
              />
            </div>
          </Show>
        </div>
      </td>

      {/* 专项指标与特色标签 */}
      <td class="px-3 py-2.5">
        <div class="flex flex-wrap items-center gap-1.5">
          <Show when={item().details}>
            <For each={Object.entries(item().details || {})}>
              {([key, value]) => (
                <Show when={value !== undefined && value !== null && value !== ''}>
                  <DetailChip field={key} value={String(value)} />
                </Show>
              )}
            </For>
          </Show>
          <For each={(item().tags || []).filter(tag => !(tag.includes('sol') && item().model.trim() !== 'gpt-5.6'))}>
            {tag => <TagChip tag={tag} />}
          </For>
        </div>
      </td>

      {/* 快捷采用操作 */}
      <td class="px-3 py-2.5 text-right">
        <Button
          size="sm"
          variant={props.isCurrent ? 'secondary' : 'primary'}
          class={cn(
            'h-7 rounded-lg px-2.5 text-[11px] font-medium',
            props.isCurrent ? 'border border-accent/40 text-accent' : '',
          )}
          onClick={props.onApply}
        >
          {props.isCurrent ? '重新装配' : '🚀 采用此模型'}
        </Button>
      </td>
    </tr>
  )
}

const detailLabels: Record<string, string> = {
  appearances: '',
  on_chart_avg: '在榜均位: ',
  ttft: 'TTFT: ',
  tps: 'TPS: ',
  price: '',
  length: '长度: ',
  vocab: '词汇: ',
  win_rate: '胜率: ',
  context: '上下文: ',
}

const amberFields: Record<string, true> = { appearances: true }

function DetailChip(props: { field: string; value: string }) {
  return (
    <span
      class={cn(
        'rounded px-1.5 py-0.5 font-mono text-[10px]',
        amberFields[props.field]
          ? 'border border-amber-500/30 bg-amber-500/15 font-semibold text-amber-600 dark:text-amber-400'
          : 'bg-surface-secondary text-muted',
      )}
    >
      {detailLabels[props.field] ?? ''}
      {props.value}
    </span>
  )
}

function TagChip(props: { tag: string }) {
  const style = () => {
    const isMultimodal = props.tag === '多模态支持'
    const isGlm = props.tag.includes('GLM') || props.tag.includes('智谱')
    const isSol = props.tag === '指向 sol'
    const isFullHouse = props.tag.includes('大满贯')
    const isFrequent = props.tag.includes('常客')
    if (isMultimodal)
      return 'flex items-center gap-0.5 border border-purple-500/30 bg-purple-500/15 font-semibold text-purple-600 dark:text-purple-300'
    if (isGlm) return 'border border-teal-500/30 bg-teal-500/15 font-semibold text-teal-600 dark:text-teal-400'
    if (isSol) return 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
    if (isFullHouse)
      return 'border border-amber-500/30 bg-amber-500/15 font-semibold text-amber-600 dark:text-amber-400'
    if (isFrequent) return 'border border-blue-500/30 bg-blue-500/15 font-semibold text-blue-600 dark:text-blue-400'
    return 'border border-accent/20 bg-accent/10 text-accent'
  }

  return (
    <span class={cn('rounded px-1.5 py-0.2 font-sans text-[10px] font-medium', style())}>
      <Show when={props.tag === '多模态支持'}>
        <Sparkles class="mr-0.5 inline size-2.5" />
      </Show>
      {props.tag}
    </span>
  )
}
