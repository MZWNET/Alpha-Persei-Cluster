import { Layers, Lock, ShieldCheck, Sparkles } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { Section } from '../../components/layout/Section'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'

interface PresetCard {
  key: string
  icon: 'sparkles' | 'layers' | 'shield' | 'lock'
  title: string
  chip: string
  chipTone: 'accent' | 'success' | 'default'
  iconColor: string
  hoverBorder: string
  desc: (isVer311: boolean) => string
  disabled: (isVer311: boolean) => boolean
}

const presetCards: PresetCard[] = [
  {
    key: 'theme44_pioneer',
    icon: 'sparkles',
    title: 'Build 311 预设方案',
    chip: '311适用',
    chipTone: 'accent',
    iconColor: 'text-accent',
    hoverBorder: 'hover:border-accent/50',
    desc: isVer311 => (isVer311 ? '全自选锚定90 + 全自选扩充70 + 常驻/钥从' : '需在版本管理中切换至 Build 311'),
    disabled: isVer311 => !isVer311,
  },
  {
    key: 'all_versions_combo',
    icon: 'layers',
    title: '双版本通用方案',
    chip: '双端兼容',
    chipTone: 'accent',
    iconColor: 'text-accent',
    hoverBorder: 'hover:border-accent/50',
    desc: () => '311双自选 + 229现役限定 10 卡池全开',
    disabled: () => false,
  },
  {
    key: 'classic_safe',
    icon: 'shield',
    title: 'Build 229 预设方案',
    chip: '229适用',
    chipTone: 'success',
    iconColor: 'text-success',
    hoverBorder: 'hover:border-success/50',
    desc: () => '星仪90/70 + 托特70 + 诗蔻蒂70纯净基线',
    disabled: () => false,
  },
  {
    key: 'minimal',
    icon: 'lock',
    title: '最小运行集',
    chip: '稳态',
    chipTone: 'default',
    iconColor: 'text-muted',
    hoverBorder: 'hover:border-separator',
    desc: () => '自选精准 + 常驻角色 + 钥从',
    disabled: () => false,
  },
]

const presetIcons = {
  sparkles: Sparkles,
  layers: Layers,
  shield: ShieldCheck,
  lock: Lock,
}

export function VersionPresets(props: {
  currentVersion: string
  isVer311: boolean
  isPioneer311Active: boolean
  isBaseline229Active: boolean
  totalActivePoolsCount: number
  presetLoading: boolean
  onApplyPreset: (presetKey: string) => void
}) {
  return (
    <Section
      title="版本自适应与卡池预设方案"
      description="针对 Build 229 与 Build 311 双客户端环境调配卡池组合，支持方案切换与状态同步"
      actions={
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs text-muted">当前服务端资源:</span>
          <Badge tone={props.isVer311 ? 'accent' : 'success'} class="font-mono font-bold">
            Build {props.currentVersion}
          </Badge>
        </div>
      }
    >
      <Card class="space-y-3 p-4">
        <Show when={props.isVer311 && !props.isPioneer311Active}>
          <Alert tone="warning" title="检测到当前为 Build 311 资源环境，但全自选卡池未在架" class="py-2.5">
            <span class="text-xs">
              311 客户端探测主界面优先展示全自选锚定（#5030601）与全自选扩充（#5030301）。可通过下方【Build 311
              预设方案】或【双版本通用方案】批量上架。
            </span>
          </Alert>
        </Show>

        <Show when={props.isVer311 && props.isPioneer311Active}>
          <Alert tone="success" class="py-2">
            <span class="text-xs">
              <span class="font-bold">Build 311 全自选已就绪：</span>
              已成功在架 90 抽大保底自选（#5030601）与 70 抽小保底自选（#5030301），客户端可无缝选定 26 位 S
              级修正者并保底必中！
            </span>
          </Alert>
        </Show>

        <Show when={!props.isVer311}>
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <div class="flex items-center gap-1.5">
              <ShieldCheck class="size-3.5 text-success" />
              <span>
                当前运行于 <strong>Build 229 环境</strong>（基线卡池状态：
                {props.isBaseline229Active ? '正常在架' : '调配中'}）。开启双版本通用方案时，311 卡池受 Theme 44
                边界隔离保护，229 客户端自动稳态隐藏，双端互不干扰。
              </span>
            </div>
          </div>
        </Show>

        <Show when={props.totalActivePoolsCount > 8}>
          <Alert tone="warning" title="主界面 Banner 轮播降噪与旧端兼容建议" class="py-2.5">
            <span class="text-xs leading-relaxed text-muted">
              当前共有 <span class="font-mono font-bold text-foreground">{props.totalActivePoolsCount}</span>{' '}
              个在架卡池。客户端主界面左下角广告轮播会自动读取在架卡池； 若运行于 <strong>229 等老版本客户端</strong>
              ，部分历史卡池因包体内缺少对应海报图片可能会导致主界面<strong>轮播大白屏</strong>，且 311
              客户端会生成较多轮播指示圆点。建议根据需求关闭非必要的历史卡池，或使用下方【Build 311 预设方案】/【Build
              229 预设方案】保持界面整洁。
            </span>
          </Alert>
        </Show>

        <div class="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-4">
          <For each={presetCards}>
            {preset => {
              const Icon = presetIcons[preset.icon]
              const isDisabled = props.presetLoading || preset.disabled(props.isVer311)
              return (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => props.onApplyPreset(preset.key)}
                  class={cn(
                    'group rounded-xl border border-separator bg-surface-secondary/40 p-3 text-start transition-all',
                    isDisabled
                      ? 'cursor-not-allowed border-dashed bg-surface-secondary/20 opacity-50'
                      : `cursor-pointer hover:bg-surface hover:shadow-sm ${preset.hoverBorder}`,
                  )}
                >
                  <div class="mb-1 flex items-center justify-between">
                    <span
                      class={cn('flex items-center gap-1.5 text-xs font-bold text-foreground group-hover:text-accent')}
                    >
                      <Icon class={cn('size-3.5', preset.iconColor)} />
                      {preset.title}
                    </span>
                    <Badge tone={preset.chipTone} class="text-[10px]">
                      {preset.chip}
                    </Badge>
                  </div>
                  <div class="line-clamp-1 text-[11px] text-muted">{preset.desc(props.isVer311)}</div>
                </button>
              )
            }}
          </For>
        </div>
      </Card>
    </Section>
  )
}
