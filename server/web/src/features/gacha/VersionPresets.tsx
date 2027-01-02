import { Layers, Lock, ShieldCheck, Sparkles } from '@lucide/solid'
import { For } from 'solid-js'
import { Section } from '../../components/layout/Section'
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
  desc: string
}

const presetCards: PresetCard[] = [
  {
    key: 'theme44_pioneer',
    icon: 'sparkles',
    title: '全自选先锋方案',
    chip: '全自选',
    chipTone: 'accent',
    iconColor: 'text-accent',
    hoverBorder: 'hover:border-accent/50',
    desc: '全自选锚定90 + 全自选扩充70 + 常驻/钥从',
  },
  {
    key: 'all_versions_combo',
    icon: 'layers',
    title: '全限定组合方案',
    chip: '全开',
    chipTone: 'accent',
    iconColor: 'text-accent',
    hoverBorder: 'hover:border-accent/50',
    desc: '双全自选 + 现役限定 10 卡池全开',
  },
  {
    key: 'classic_safe',
    icon: 'shield',
    title: '经典基线预设',
    chip: '精简',
    chipTone: 'success',
    iconColor: 'text-success',
    hoverBorder: 'hover:border-success/50',
    desc: '星仪90/70 + 托特70 + 诗蔻蒂70',
  },
  {
    key: 'standard_clean',
    icon: 'lock',
    title: '最小运行集',
    chip: '稳态',
    chipTone: 'default',
    iconColor: 'text-muted',
    hoverBorder: 'hover:border-separator',
    desc: '自选精准 + 常驻角色 + 钥从',
  },
]

const presetIcons = {
  sparkles: Sparkles,
  layers: Layers,
  shield: ShieldCheck,
  lock: Lock,
}

export function VersionPresets(props: { presetLoading: boolean; onApplyPreset: (presetKey: string) => void }) {
  return (
    <Section title="卡池预设方案" description="一键切换常用卡池组合，配置即时生效">
      <Card class="p-4">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <For each={presetCards}>
            {preset => {
              const Icon = presetIcons[preset.icon]
              return (
                <button
                  type="button"
                  disabled={props.presetLoading}
                  onClick={() => props.onApplyPreset(preset.key)}
                  class={cn(
                    'group rounded-xl border border-separator bg-surface-secondary/40 p-3 text-start transition-all',
                    props.presetLoading
                      ? 'cursor-not-allowed border-dashed bg-surface-secondary/20 opacity-50'
                      : `cursor-pointer hover:bg-surface hover:shadow-sm ${preset.hoverBorder}`,
                  )}
                >
                  <div class="mb-1 flex items-center justify-between">
                    <span class="flex items-center gap-1.5 text-xs font-bold text-foreground group-hover:text-accent">
                      <Icon class={cn('size-3.5', preset.iconColor)} />
                      {preset.title}
                    </span>
                    <Badge tone={preset.chipTone} class="text-[10px]">
                      {preset.chip}
                    </Badge>
                  </div>
                  <div class="line-clamp-1 text-[11px] text-muted">{preset.desc}</div>
                </button>
              )
            }}
          </For>
        </div>
      </Card>
    </Section>
  )
}
