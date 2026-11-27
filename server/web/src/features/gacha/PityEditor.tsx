import type { PityGroupState } from '../../api/gacha'
import type { CategoryMeta } from './catalog'
import { AlertCircle, CheckCircle2, Lock, ShieldAlert, ShieldCheck, Sparkles } from '@lucide/solid'
import { Show, createEffect, createSignal } from 'solid-js'
import { IconBadge } from '../../components/layout/IconBadge'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Checkbox'
import { cn } from '../../lib/classes'
import { clampPity, pityBarTone, pityPercent } from './catalog'

export function PityEditor(props: {
  meta: CategoryMeta
  pityState: PityGroupState
  softPityStart: number
  modelText: string
  activeUid: number
  hasPioneer90: boolean
  hasPioneer70: boolean
  saving: boolean
  onSave: (count: number, guaranteed: boolean) => void
}) {
  const [tuningPity, setTuningPity] = createSignal(45)
  const [tuningGuaranteed, setTuningGuaranteed] = createSignal(true)

  createEffect(
    () => [props.meta.seriesKey, props.pityState.since_ssr, props.pityState.is_up_guaranteed] as const,
    ([_series, sinceSsr, isUpGuaranteed]) => {
      setTuningPity(sinceSsr)
      setTuningGuaranteed(isUpGuaranteed === 1)
    },
  )

  const barTone = () => pityBarTone(props.pityState.since_ssr, props.softPityStart, props.meta.pityCap)
  const barToneClass = () =>
    ({
      warning: 'bg-warning',
      danger: 'bg-danger',
      accent: 'bg-accent',
      success: 'bg-success',
      default: 'bg-accent',
    })[barTone()]

  return (
    <Section
      title="保底状态微调"
      description={`${props.meta.title}独立保底状态机与动态调配`}
      actions={
        <Badge tone="accent" class="font-mono">
          封顶 {props.meta.pityCap} 抽
        </Badge>
      }
      class="flex-none flex-col"
    >
      <Card class="space-y-2.5 overflow-hidden p-4">
        <div class="space-y-2 rounded-xl border border-separator bg-surface-secondary/40 p-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-muted">垫刀进度水位</span>
            <span class="font-mono text-xs font-bold text-accent">
              {pityPercent(props.pityState.since_ssr, props.meta.pityCap)}%
            </span>
          </div>
          <div class="flex items-baseline gap-1.5">
            <span class="font-mono text-3xl font-extrabold tabular-nums text-foreground">
              {props.pityState.since_ssr}
            </span>
            <span class="font-mono text-xs text-muted">/ {props.meta.pityCap} 抽</span>
          </div>

          <div class="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
            <div
              class={cn('h-full rounded-full transition-all duration-300', barToneClass())}
              style={{
                width: `${Math.min(100, Math.max(0, (props.pityState.since_ssr / props.meta.pityCap) * 100))}%`,
              }}
            />
          </div>

          <div class="pt-0.5 text-[11px] leading-relaxed text-muted">
            软保底区间{' '}
            <span class="font-mono font-semibold text-foreground">
              {props.softPityStart} ~ {props.meta.softPityEnd}
            </span>{' '}
            抽。第 {props.meta.pityCap} 抽硬保底。
          </div>

          <Show when={props.meta.id === 'precision_70'}>
            <div class="flex items-center justify-between border-t border-separator pt-1.5 text-xs">
              <span class="flex items-center gap-1 text-muted">
                <ShieldAlert class="size-3.5 shrink-0 text-warning" />
                大保底状态
              </span>
              <span
                class={cn(
                  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-medium',
                  props.pityState.is_up_guaranteed === 1
                    ? 'border border-accent/30 bg-accent/15 font-semibold text-accent'
                    : 'bg-surface-secondary text-muted',
                )}
              >
                {props.pityState.is_up_guaranteed === 1 ? (
                  <>
                    <CheckCircle2 class="size-3 text-accent" />
                    已触发大保底 (下次出金 100% 必出 UP)
                  </>
                ) : (
                  <>
                    <AlertCircle class="size-3 text-muted" />
                    未触发大保底 (当前 50/50 概率)
                  </>
                )}
              </span>
            </div>
          </Show>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-foreground">设置垫抽数 (0 ~ {props.meta.pityCap})</span>
            <span class="font-mono text-xs text-muted">
              调节预览: <strong class="text-accent">{tuningPity()}</strong> 抽
            </span>
          </div>
          <div class="flex items-center gap-3">
            <input
              type="range"
              aria-label="垫抽数滑块"
              min={0}
              max={props.meta.pityCap}
              step={1}
              value={tuningPity()}
              onInput={event => setTuningPity(Number(event.currentTarget.value))}
              class="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-surface-secondary accent-accent outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            />

            <input
              type="number"
              min={0}
              max={props.meta.pityCap}
              value={String(tuningPity())}
              onChange={event => setTuningPity(clampPity(Number(event.currentTarget.value) || 0, props.meta.pityCap))}
              class="w-20 shrink-0 rounded-lg border border-separator bg-surface px-2 py-1.5 text-center font-mono font-bold outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            />

            <Button
              size="sm"
              disabled={props.saving}
              class="shrink-0 font-medium"
              onClick={() => props.onSave(clampPity(tuningPity(), props.meta.pityCap), tuningGuaranteed())}
            >
              {props.saving ? '保存中...' : '保存落库'}
            </Button>
          </div>
        </div>

        <Show when={props.meta.id === 'precision_70'}>
          <div class="space-y-1 rounded-xl border border-separator bg-surface p-2.5">
            <div class="flex items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-2">
                <IconBadge
                  icon={tuningGuaranteed() ? ShieldCheck : Lock}
                  tone={tuningGuaranteed() ? 'accent' : 'default'}
                  size="sm"
                />
                <div>
                  <div class="text-xs font-semibold">大保底防歪锁定</div>
                  <div class="text-[11px] text-muted">开启后跳过 50/50 概率，下次出金 100% 必出当期 UP 修正者</div>
                </div>
              </div>
              <Switch checked={tuningGuaranteed()} label="大保底防歪锁定" onCheckedChange={setTuningGuaranteed} />
            </div>
          </div>
        </Show>

        <Show when={props.meta.id === 'precision_90'}>
          <div class="space-y-1 rounded-xl border border-separator p-2.5 text-[11px] text-muted">
            <div class="flex items-center gap-1.5 font-semibold text-foreground">
              <CheckCircle2 class="size-3.5 text-accent" /> 90 抽保底规则
            </div>
            <div>{props.modelText}</div>
            <Show when={props.hasPioneer90}>
              <div class="border-t border-separator/60 pt-1 font-medium text-secondary">
                ★ 当前已在架 311 全自选锚定探测池（#5030601），在 311 客户端内自由自选目标，垫抽数严格计入
                hero_precision_90 序列，绝不污染常驻池！
              </div>
            </Show>
          </div>
        </Show>

        <Show when={props.meta.id === 'precision_70' && props.hasPioneer70}>
          <div class="space-y-1 rounded-xl border border-secondary/30 bg-secondary/5 p-2.5 text-[11px] text-muted">
            <div class="flex items-center gap-1.5 font-semibold text-secondary">
              <Sparkles class="size-3.5 text-secondary" /> 311 全自选扩充探测在架中
            </div>
            <div>
              已在架全自选扩充探测池（#5030301），支持 26 位 S 级修正者自由选定，抽数与防歪锁与当期限定 70 池严格共享。
            </div>
          </div>
        </Show>

        <Show when={!props.meta.isOpenAllocation}>
          <div class="space-y-1 rounded-xl border border-separator p-2.5 text-[11px] text-muted">
            <div class="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck class="size-3.5 text-success" /> 官方原生自由自选
            </div>
            <div>常驻与钥从池已由游戏客户端原生完整支持自由自选，真机运行 100% 零报错。</div>
          </div>
        </Show>
      </Card>
    </Section>
  )
}
