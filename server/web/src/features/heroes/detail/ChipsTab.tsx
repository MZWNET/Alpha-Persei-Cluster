import type { HeroChipItem, HeroEntry, HeroFullDetail } from '../../../api/heroes'
import { CheckCircle2, Cpu } from '@lucide/solid'
import { For, Show, createMemo } from 'solid-js'
import { resolveAssetUrl } from '../../../api/client'
import { Badge } from '../../../components/ui/Badge'
import { HeroPortrait } from './HeroPortrait'

function roleTone(roleTypeName: string): 'accent' | 'warning' | 'default' {
  if (roleTypeName.includes('专属')) return 'accent'
  if (roleTypeName.includes('终结') || roleTypeName.includes('特化')) return 'warning'
  return 'default'
}

function ChipCard(props: { chip: HeroChipItem }) {
  const isEquipped = () => Boolean(props.chip.equipped ?? props.chip.id > 0)

  return (
    <Show
      when={isEquipped()}
      fallback={
        <div class="relative flex min-h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-separator/70 bg-surface/20 p-4 text-center transition-colors duration-[var(--duration-fast)] hover:border-separator">
          <div class="mb-2 flex size-10 items-center justify-center rounded-full border border-dashed border-separator/80 text-muted/40">
            <Cpu class="size-5" />
          </div>
          <span class="text-xs font-semibold text-muted/70">槽位 {props.chip.slot_id} · 未装配芯片</span>
          <span class="mt-1 font-mono text-[10px] tracking-wider text-muted/40">SLOT VACANT</span>
        </div>
      }
    >
      <div class="group relative flex flex-col justify-between rounded-xl border border-separator/80 bg-surface p-3.5 shadow-sm transition-colors duration-[var(--duration-fast)] hover:border-accent/40">
        <div>
          <div class="mb-2.5 flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <span class="font-mono text-[11px] font-medium text-muted/80">槽位 {props.chip.slot_id}</span>
              <Show when={props.chip.role_type_name}>
                <Badge tone={roleTone(props.chip.role_type_name || '')} class="h-4.5 px-1.5 text-[10px] font-bold">
                  {props.chip.role_type_name}
                </Badge>
              </Show>
            </div>
            <Badge tone="success" class="h-4.5 gap-1 px-1.5 text-[10px] font-bold">
              <CheckCircle2 class="size-3" />
              已激活
            </Badge>
          </div>

          <div class="flex items-center gap-3">
            <div class="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-accent/20 bg-surface-secondary/80 p-1 shadow-inner transition-colors duration-[var(--duration-fast)] group-hover:border-accent/50">
              <Show when={props.chip.icon} fallback={<Cpu class="size-5 text-accent" />}>
                <img
                  src={resolveAssetUrl(props.chip.icon || '')}
                  alt={props.chip.name}
                  class="size-full select-none object-contain drop-shadow transition-transform duration-[var(--duration-fast)] group-hover:scale-110"
                  onError={e => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              </Show>
            </div>
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-bold tracking-tight text-foreground transition-colors duration-[var(--duration-fast)] group-hover:text-accent">
                {props.chip.name}
              </div>
              <div class="mt-0.5 font-mono text-[10px] text-muted">ID: {props.chip.id}</div>
            </div>
          </div>
        </div>

        <div class="mt-2.5 whitespace-pre-line rounded-lg border border-separator/40 bg-surface-secondary/50 p-2 text-[11px] font-normal leading-relaxed text-muted select-text">
          {props.chip.desc || '专属战术逻辑芯片，持续优化战斗行动决策。'}
        </div>
      </div>
    </Show>
  )
}

export function ChipsTab(props: { hero: HeroEntry; detail: HeroFullDetail; portraitUrl: string }) {
  const chipsList = () => props.detail.chips
  const equippedCount = createMemo(() => chipsList().filter(c => Boolean(c.equipped ?? c.id > 0)).length)

  return (
    <div class="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
      <div class="md:col-span-5">
        <HeroPortrait hero={props.hero} portraitUrl={props.portraitUrl} height="460px" />
      </div>

      <div class="space-y-3 md:col-span-7">
        <div class="flex items-center justify-between rounded-xl border border-separator/60 bg-surface-secondary/30 p-3">
          <div>
            <div class="flex items-center gap-2 text-xs font-bold text-foreground">
              <Cpu class="size-4 text-accent" />
              <span>管理芯片系统 (AI 战术模块)</span>
            </div>
            <p class="mt-0.5 text-[11px] text-muted">
              管理芯片为修正者提供作为队友时的核心战斗决策、AI 逻辑与技能循环优化。
            </p>
          </div>
          <Badge tone={equippedCount() > 0 ? 'success' : 'default'} class="shrink-0 font-mono text-xs font-semibold">
            已装配 {equippedCount()} / {chipsList().length} 槽位
          </Badge>
        </div>

        <div class="max-h-[400px] overflow-y-auto pr-1 cp-scroll">
          <Show
            when={chipsList().length > 0}
            fallback={
              <div class="rounded-xl border border-dashed border-separator py-12 text-center text-xs text-muted">
                当前修正者暂未搭载管理芯片
              </div>
            }
          >
            <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
              <For each={chipsList()}>{chip => <ChipCard chip={chip} />}</For>
            </div>
          </Show>
        </div>
      </div>
    </div>
  )
}
