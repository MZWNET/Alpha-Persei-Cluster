import { Info, Trophy } from '@lucide/solid'
import { For, Show, createSignal } from 'solid-js'
import { Badge } from '../../../components/ui/Badge'
import { Card } from '../../../components/ui/Card'
import { cn } from '../../../lib/classes'
import { ProviderLogo } from '../../ai-chat/providerBrand'
import { contributors, maxScore } from './data'

export default function ModelContributorsChart() {
  const [selectedModel, setSelectedModel] = createSignal(contributors[0]!)

  return (
    <Card class="p-6 border border-separator/60 bg-surface shadow-sm space-y-6">
      {/* 顶部标题区：包含 AA 榜风格右上角徽章 */}
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-separator pb-4">
        <div>
          <div class="flex items-center gap-2">
            <Trophy class="size-5 text-amber-500" />
            <h3 class="text-base font-bold text-foreground tracking-tight">项目构建参与者 (Model Contributors Hall)</h3>
            <Badge tone="accent" class="font-mono text-xs">
              {contributors.length} Models
            </Badge>
          </div>
          <p class="text-xs text-muted mt-1 leading-relaxed">
            本项目全链路逆向、双端协议适配、WinUI 3 启动中枢及 Web 控制台的构建参与模型参与者，依贡献和使用排名。
          </p>
        </div>
      </div>

      {/* 交互探针高亮详情卡片 */}
      <div class="p-4 rounded-xl border border-separator/60 bg-surface-secondary/30 transition-all">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 flex-wrap">
            <span
              class="inline-flex items-center justify-center size-6 rounded-md font-mono text-xs font-bold text-white shadow-xs"
              style={{ 'background-color': selectedModel().barColor }}
            >
              #{selectedModel().rank}
            </span>
            <span class="font-bold text-foreground text-sm font-sans tracking-tight">{selectedModel().name}</span>
            <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface border border-separator/60 text-xs text-foreground/80">
              <ProviderLogo
                model={selectedModel().name}
                provider={selectedModel().vendor}
                class="size-3.5 object-contain"
              />
              <span class="font-medium text-[11px]">{selectedModel().vendorName}</span>
            </div>
          </div>
          <div class="flex items-center gap-2 self-start sm:self-auto">
            <span class="text-xs text-muted font-sans">出力指数:</span>
            <span class="font-mono font-bold text-sm" style={{ color: selectedModel().barColor }}>
              {selectedModel().score}%
            </span>
          </div>
        </div>

        <div class="mt-2.5 flex items-start gap-1.5 text-xs text-muted leading-relaxed">
          <Info class="size-3.5 text-muted/70 shrink-0 mt-0.5" />
          <span>{selectedModel().achievement}</span>
        </div>
      </div>

      {/* 核心柱状图容器 (支持宽幅平滑横向滚动，确保 26 根柱子排列整齐) */}
      <div class="relative overflow-x-auto pb-4 pt-1">
        <div class="min-w-[1360px] select-none py-2 pl-12 pr-6">
          {/* 图表主区域：高 230px，带细虚线参考线与 Y 轴刻度 */}
          <div class="relative h-[230px]">
            {/* 6 条标准水平虚线参考线 (对应 50, 40, 30, 20, 10, 0) */}
            <div class="absolute inset-0 pointer-events-none flex flex-col justify-between pt-2 pb-0">
              <For each={[50, 40, 30, 20, 10]}>
                {mark => (
                  <div class="w-full flex items-center gap-2">
                    <span class="text-[10px] font-mono text-muted/50 w-5 text-right">{mark}</span>
                    <div class="flex-1 border-b border-dashed border-separator/35" />
                  </div>
                )}
              </For>
              <div class="w-full flex items-center gap-2">
                <span class="text-[10px] font-mono text-muted/50 w-5 text-right">0</span>
                <div class="flex-1 border-b border-separator/60" />
              </div>
            </div>

            {/* 26 根柱子主体 (严格靠底对齐) */}
            <div class="relative h-full flex items-end justify-between pl-7">
              <For each={contributors}>
                {item => {
                  const isSelected = () => selectedModel().rank === item.rank
                  return (
                    <button
                      type="button"
                      onClick={() => setSelectedModel(item)}
                      aria-pressed={isSelected() ? 'true' : 'false'}
                      aria-label={`${item.name}，出力指数 ${item.score}%`}
                      class="group relative flex flex-col items-center justify-end h-full w-[46px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-md"
                    >
                      <div
                        class={cn(
                          'w-[34px] rounded-t-md transition-all duration-[var(--duration-fast)] flex flex-col items-center justify-start pt-1.5',
                          isSelected()
                            ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface scale-[1.03] shadow-md z-10'
                            : 'hover:opacity-90 hover:scale-[1.02]',
                        )}
                        style={{
                          height: `${(item.score / maxScore) * 100}%`,
                          'background-color': item.barColor,
                        }}
                      >
                        {/* 柱体内靠上的白色加粗数值读数 */}
                        <span
                          class="text-xs font-bold font-mono select-none drop-shadow-xs"
                          style={{ color: item.textColor }}
                        >
                          {item.score}
                        </span>
                      </div>
                    </button>
                  )
                }}
              </For>
            </div>
          </div>

          {/* 柱子底座与原装厂商 Logo 图标行 (使用项目中统一原装官方品牌资产) */}
          <div class="flex items-center justify-between pl-7 pt-2.5 pb-1">
            <For each={contributors}>
              {item => {
                const isSelected = () => selectedModel().rank === item.rank
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedModel(item)}
                    title={`${item.vendorName}: ${item.name}`}
                    aria-label={`选择 ${item.name}`}
                    class="w-[46px] flex items-center justify-center cursor-pointer transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-md"
                  >
                    <ProviderLogo
                      model={item.name}
                      provider={item.vendor}
                      class={cn(
                        'size-5 shrink-0 object-contain transition-all',
                        isSelected() ? 'scale-110 drop-shadow-xs' : 'opacity-85 hover:opacity-100',
                      )}
                    />
                  </button>
                )
              }}
            </For>
          </div>

          {/* 模型名称文本行：向左下倾斜 50°，以右上角为轴锚定在 Logo 正下方，绝不上窜遮挡柱子 */}
          <div class="flex items-start justify-between pl-7 h-[130px] pt-1.5 overflow-visible">
            <For each={contributors}>
              {item => {
                const isSelected = () => selectedModel().rank === item.rank
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedModel(item)}
                    class="w-[46px] relative flex justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-md"
                  >
                    <div
                      class="absolute top-1 right-[23px] origin-top-right transition-transform"
                      style={{ transform: 'rotate(-50deg)' }}
                    >
                      <div class="text-right whitespace-nowrap leading-[1.25]">
                        <div
                          class={cn(
                            'text-[11px] font-semibold font-sans tracking-tight transition-colors',
                            isSelected()
                              ? 'text-accent font-bold underline decoration-accent/60 underline-offset-2'
                              : 'text-foreground/90 hover:text-foreground',
                          )}
                        >
                          {item.line1}
                        </div>
                        <Show when={item.line2}>
                          <div
                            class={cn(
                              'text-[10px] font-medium font-sans tracking-tight transition-colors',
                              isSelected() ? 'text-accent/90' : 'text-muted hover:text-muted-foreground',
                            )}
                          >
                            {item.line2}
                          </div>
                        </Show>
                      </div>
                    </div>
                  </button>
                )
              }}
            </For>
          </div>
        </div>
      </div>
    </Card>
  )
}
