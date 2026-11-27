import type { HeroEntry, HeroFullDetail, HeroServantDetail } from '../../../api/heroes'
import { CheckCircle2, Info, Mail, Maximize2, Plus, Shield, ShieldOff, Sparkles } from '@lucide/solid'
import { Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js'
import { resolveAssetUrl } from '../../../api/client'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { cn } from '../../../lib/classes'
import { addToMailDraft } from '../../../lib/mailDraft'
import { sleepingServantsByRace } from '../catalog'

const shardItemId = 41201
const shardIconFile = '41201.png'
const shardQualityFrame = 'Item_yellow.png'
const shardCount = 30

function ServantPortrait(props: { servant: HeroServantDetail; accent: 'blue' | 'amber'; onPreview: () => void }) {
  const [iconFallback, setIconFallback] = createSignal(false)

  // 切换角色后恢复立绘尝试，避免上一位钥从的失败回退残留
  createEffect(
    () => props.servant.portrait,
    () => {
      setIconFallback(false)
    },
  )

  return (
    <div
      onClick={() => props.onPreview()}
      title="点击鉴赏钥从高精立绘大图"
      class="group relative flex h-[460px] w-full cursor-pointer select-none items-center justify-center overflow-hidden rounded-xl border border-separator/50 bg-surface-secondary/30 p-2 shadow-inner"
    >
      <Show
        when={props.servant.portrait && !iconFallback()}
        fallback={
          <div class="flex flex-col items-center justify-center text-muted">
            <Shield class="mb-2 size-12 opacity-30" />
            <span class="text-xs">未配置钥从立绘</span>
          </div>
        }
      >
        <img
          src={resolveAssetUrl(props.servant.portrait)}
          alt={props.servant.name}
          class="max-h-[420px] w-auto max-w-full select-none object-contain drop-shadow-md transition-transform duration-[var(--duration-slow)] group-hover:scale-105"
          onError={() => setIconFallback(true)}
        />
      </Show>
      <div class="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-surface/60" />
      <div class="absolute inset-x-3 bottom-2 flex items-center justify-between">
        <span class={cn('font-mono text-[11px] font-medium', props.accent === 'blue' ? 'text-accent' : 'text-warning')}>
          {props.accent === 'blue' ? 'UNIVERSAL' : 'EXCLUSIVE'} · {props.servant.name}
        </span>
        <span class="flex items-center gap-0.5 text-[10px] text-muted opacity-0 transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100">
          <Maximize2 class="size-3" />
          点击查看大图
        </span>
      </div>
    </div>
  )
}

interface ExclusiveServantView {
  id: number
  name: string
  portrait: string
  stage?: number
  owned?: boolean
  desc?: string
  race_id?: number
  race_name?: string
}

export function ServantTab(props: {
  hero: HeroEntry
  detail: HeroFullDetail
  onPreview: (servant: { name: string; portrait: string; star?: number; desc?: string; race_name?: string }) => void
}) {
  const [feedback, setFeedback] = createSignal<string | null>(null)
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined

  onSettled(() => () => clearTimeout(feedbackTimer))

  const servant = () => props.detail.servant
  const isEquipped = () => Boolean(servant().equipped && servant().id > 0)
  const isUniversal = () => Boolean(isEquipped() && servant().is_universal)
  const hasPlusTwo = () => props.hero.star >= 500 || props.detail.base.star >= 500

  const exclusiveServant = createMemo<ExclusiveServantView | null>(() => servant().exclusive_servant ?? null)

  const isEquippedExclusive = createMemo(
    () => isEquipped() && !isUniversal() && Boolean(exclusiveServant()?.id) && servant().id === exclusiveServant()!.id,
  )

  const isExclusiveOwned = createMemo(() => isEquippedExclusive() || Boolean(exclusiveServant()?.owned))

  const exclusiveStage = createMemo(() =>
    isEquippedExclusive() ? servant().stage || 1 : (exclusiveServant()?.stage ?? 0),
  )

  const sleepingChild = createMemo(() => {
    const raceId = props.hero.race_id || servant().race_id || exclusiveServant()?.race_id || 1
    return sleepingServantsByRace[raceId] ?? sleepingServantsByRace[1]!
  })

  const handleAddToDraft = (item: {
    id: number
    name: string
    rare: number
    icon_file: string
    quality_frame: string
    count: number
  }) => {
    if (!addToMailDraft(item)) return
    setFeedback(`${item.name} × ${item.count} 已加入邮件待发！`)
    clearTimeout(feedbackTimer)
    feedbackTimer = setTimeout(setFeedback, 3000, null)
  }

  const previewCurrent = () => {
    props.onPreview({
      name: servant().name,
      portrait: servant().portrait,
      star: 5,
      desc: servant().effect_desc || servant().desc || '',
      race_name: servant().race_name || props.hero.race_name,
    })
  }

  const previewExclusive = () => {
    const ex = exclusiveServant()
    if (!ex) return
    props.onPreview({
      name: ex.name,
      portrait: ex.portrait,
      star: 5,
      desc: ex.desc || '',
      race_name: ex.race_name || props.hero.race_name,
    })
  }

  const ExclusiveCard = () => (
    <Show when={exclusiveServant()}>
      {ex => (
        <div
          onClick={previewExclusive}
          title="点击鉴赏专属钥从高精立绘大图"
          class="group relative cursor-pointer select-none space-y-2 rounded-xl border border-amber-500/30 bg-surface-secondary/25 p-3.5 transition-colors duration-[var(--duration-fast)] hover:border-amber-500/60 hover:bg-amber-500/10"
        >
          <div class="flex items-center justify-between">
            <span class="flex items-center gap-1.5 text-xs font-semibold text-warning">
              <Sparkles class="size-3.5 animate-pulse" />
              官方推荐专属钥从
            </span>
            <div class="flex items-center gap-1.5">
              <Badge tone="warning" class="h-5 font-bold text-[10px]">
                5星专属
              </Badge>
              <span class="flex items-center gap-0.5 text-[10px] text-muted opacity-70 transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100">
                <Maximize2 class="size-3" />
                点击大图
              </span>
            </div>
          </div>
          <div class="flex items-center gap-3">
            <Show when={ex().portrait}>
              <div class="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-amber-500/40 bg-surface-secondary/60 p-1 shadow-xs transition-transform duration-[var(--duration-fast)] group-hover:scale-105">
                <img
                  src={resolveAssetUrl(ex().portrait)}
                  alt={ex().name}
                  class="max-h-full max-w-full object-contain drop-shadow-sm"
                  onError={e => {
                    e.currentTarget.src = resolveAssetUrl(`extracted_assets/servants/icons/${ex().id}.png`)
                  }}
                />
              </div>
            </Show>
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="truncate text-sm font-bold text-foreground transition-colors duration-[var(--duration-fast)] group-hover:text-warning">
                {ex().name}
              </div>
              <Show when={ex().desc}>
                <p class="line-clamp-2 text-[11px] leading-relaxed text-muted">{ex().desc}</p>
              </Show>
            </div>
          </div>
        </div>
      )}
    </Show>
  )

  const MailShortcutBlock = () => {
    const statusText = () => (isExclusiveOwned() ? `专属持有 · ${exclusiveStage()} 阶` : '专属状态 · 未持有')

    return (
      <div class="space-y-2.5 rounded-xl border border-separator/60 bg-surface-secondary/25 p-3.5">
        <div class="flex items-center justify-between">
          <span class="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Mail class="size-3.5 text-accent" />
            战备物资调配
          </span>
          <Show when={feedback()} fallback={<span class="font-mono text-[10px] text-muted">{statusText()}</span>}>
            <span class="flex items-center gap-1 text-[11px] font-bold text-success animate-pulse">
              <CheckCircle2 class="size-3" />
              {feedback()}
            </span>
          </Show>
        </div>

        <Show
          when={isExclusiveOwned() && exclusiveStage() >= 5}
          fallback={
            <div class="space-y-2">
              <Show
                when={isExclusiveOwned()}
                fallback={
                  <div class="flex items-center justify-between text-[11px] text-muted">
                    <span>尚未持有专属钥从，可唤醒本神系「沉睡之子」真名契约</span>
                    <span class="font-medium text-warning">{sleepingChild().race_name}神系</span>
                  </div>
                }
              >
                <div class="flex items-center justify-between text-[11px] text-muted">
                  <span>专属钥从同调进阶需要消耗「神识凝晶」</span>
                  <span class="font-medium text-warning">当前 {exclusiveStage()} 阶</span>
                </div>
              </Show>
              <Button
                size="sm"
                variant="secondary"
                class="h-9 w-full justify-between rounded-lg border border-amber-500/35 bg-amber-500/15 px-3 text-xs font-medium text-warning hover:bg-amber-500/25"
                onClick={() => {
                  if (isExclusiveOwned()) {
                    handleAddToDraft({
                      id: shardItemId,
                      name: '神识凝晶',
                      rare: 5,
                      icon_file: shardIconFile,
                      quality_frame: shardQualityFrame,
                      count: shardCount,
                    })
                  } else {
                    const child = sleepingChild()
                    handleAddToDraft({
                      id: child.id,
                      name: child.name,
                      rare: 5,
                      icon_file: `${child.id}.png`,
                      quality_frame: shardQualityFrame,
                      count: 1,
                    })
                  }
                }}
              >
                <span class="flex items-center gap-2.5">
                  <span class="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded border border-amber-500/40 bg-surface-secondary/60">
                    <Show
                      when={isExclusiveOwned()}
                      fallback={
                        <img
                          src={resolveAssetUrl(`extracted_assets/items/${sleepingChild().id}.png`)}
                          alt={sleepingChild().name}
                          class="size-5 object-contain"
                        />
                      }
                    >
                      <img
                        src={resolveAssetUrl(`extracted_assets/items/${shardIconFile}`)}
                        alt="神识凝晶"
                        class="size-5 object-contain"
                      />
                    </Show>
                  </span>
                  <Show when={isExclusiveOwned()} fallback={<span>快捷添附: {sleepingChild().name} × 1 至邮件</span>}>
                    <span>快捷添附: 神识凝晶 × 30 至邮件</span>
                  </Show>
                </span>
                <Plus class="size-4 shrink-0 opacity-80" />
              </Button>
            </div>
          }
        >
          <div class="flex items-center justify-between rounded-lg border border-success/30 bg-success/10 p-2.5 text-xs">
            <div class="flex items-center gap-2 font-medium text-success">
              <CheckCircle2 class="size-4 shrink-0" />
              <span>已契约满阶专属钥从 · 权能已达极致，无需额外补给</span>
            </div>
            <Badge tone="success" class="h-5 font-bold text-[10px]">
              5阶巅峰
            </Badge>
          </div>
        </Show>
      </div>
    )
  }

  return (
    <Show
      when={isEquipped()}
      fallback={
        <div class="grid grid-cols-1 items-stretch gap-4 md:grid-cols-12">
          <div class="relative flex h-[460px] w-full flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-separator/60 bg-surface-secondary/20 p-6 text-center shadow-inner md:col-span-5">
            <div class="relative mb-4 flex items-center justify-center">
              <div class="absolute size-24 animate-pulse rounded-full bg-muted/5" />
              <div class="z-10 flex size-20 items-center justify-center rounded-2xl border border-dashed border-muted/30 bg-surface-secondary/60 shadow-inner">
                <ShieldOff class="size-10 text-muted/50" />
              </div>
            </div>
            <div class="z-10 space-y-1">
              <div class="text-base font-bold tracking-wide text-foreground/80">未装载武装钥从</div>
              <p class="mx-auto max-w-[220px] text-xs leading-relaxed text-muted">
                当前权钥核心槽位空置，尚未唤醒或同步任何武装钥从
              </p>
            </div>
            <div class="z-10 mt-5 flex flex-wrap items-center justify-center gap-2">
              <Badge class="font-mono text-[11px] text-muted">SLOT EMPTY</Badge>
              <Badge class="text-[11px] text-muted">0 阶无共鸣</Badge>
            </div>
            <span class="absolute bottom-2 left-3 font-mono text-[11px] text-muted/40">STATUS · UNBOUND</span>
          </div>

          <div class="md:col-span-7">
            <div class="flex min-h-[460px] flex-col justify-between space-y-4 rounded-xl border border-separator bg-surface p-5">
              <div class="space-y-3.5">
                <div class="flex items-center justify-between border-b border-separator/40 pb-3">
                  <div>
                    <span class="text-[11px] text-muted">权钥核心同调</span>
                    <h3 class="text-base font-bold text-muted">未装配武装钥从</h3>
                  </div>
                  <Badge class="font-mono">槽位空置</Badge>
                </div>
                <div class="flex items-center justify-between rounded-lg border border-separator/30 bg-surface-secondary/40 px-3 py-2 text-xs">
                  <span class="font-medium text-muted">当前同调等阶</span>
                  <span class="font-mono text-sm font-bold text-muted">0 阶 (未激活)</span>
                </div>
                <div class="space-y-1.5 rounded-lg border border-separator/60 bg-surface-secondary/30 p-3 text-xs">
                  <div class="flex items-center gap-1.5 font-semibold text-foreground">
                    <Info class="size-3.5 text-accent" />
                    <span>武装钥从装载说明</span>
                  </div>
                  <p class="leading-relaxed text-muted">
                    武装钥从是修正者权钥的核心载体。装载专属钥从或对应神系的通用钥从后，将直接提升基础神能并激活专属权能与同调技能词条。
                  </p>
                </div>
              </div>
              <div class="space-y-3 pt-2">
                <ExclusiveCard />
                <MailShortcutBlock />
              </div>
            </div>
          </div>
        </div>
      }
    >
      <div class="grid grid-cols-1 items-stretch gap-4 md:grid-cols-12">
        <ServantPortrait servant={servant()} accent={isUniversal() ? 'blue' : 'amber'} onPreview={previewCurrent} />

        <div class="md:col-span-7">
          <div class="flex min-h-[460px] flex-col justify-between space-y-4 rounded-xl border border-separator bg-surface p-5">
            <div class="space-y-3.5">
              <div class="flex items-center justify-between border-b border-separator/40 pb-3">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-[11px] text-muted">装备武装钥从</span>
                    <Show
                      when={isUniversal()}
                      fallback={
                        <Badge tone="warning" class="h-5 font-bold text-[10px]">
                          5星专属
                        </Badge>
                      }
                    >
                      <Badge tone="accent" class="h-5 font-bold text-[10px]">
                        5星通用钥从
                      </Badge>
                    </Show>
                  </div>
                  <h3 class="mt-0.5 text-base font-bold text-foreground">{servant().name}</h3>
                </div>
                <Badge tone="warning" class="font-mono">
                  ID: {servant().id || 'N/A'}
                </Badge>
              </div>

              <div class="flex items-center justify-between py-1 text-xs">
                <span class="font-medium text-muted">钥从等阶</span>
                <div class="flex items-center gap-1.5">
                  <span class="font-mono text-base font-bold text-foreground">{servant().stage} 阶</span>
                  <Show when={hasPlusTwo()}>
                    <span class="inline-flex animate-pulse items-center rounded-md border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-warning shadow-xs">
                      +2
                    </span>
                  </Show>
                </div>
              </div>

              <div class="space-y-1.5 rounded-lg border border-separator/60 bg-surface-secondary/30 p-3 text-xs">
                <div class="flex items-center gap-1.5 font-semibold text-foreground">
                  <Sparkles class={cn('size-3.5', isUniversal() ? 'text-accent' : 'text-warning')} />
                  <Show when={isUniversal()} fallback={<span>专属神识同调机制</span>}>
                    <span>神系通用权能共鸣</span>
                  </Show>
                </div>
                <p class="leading-relaxed text-muted">
                  {servant().effect_desc ||
                    servant().desc ||
                    (isUniversal()
                      ? '神系通用武装钥从，为同系修正者提供全局权能共振与属性增强。'
                      : '武装钥从直接承载专精战斗权能，强化核心技能循环与神能共鸣。')}
                </p>
                <Show
                  when={hasPlusTwo()}
                  fallback={
                    <p class="text-muted">
                      提示：当角色超越至 SSS 阶或更高品阶时，{isUniversal() ? '通用钥从也将激活' : '钥从将自动激活'}额外
                      +2 阶同调权能。
                    </p>
                  }
                >
                  <p class="font-medium text-warning">
                    ★ 当前角色已超越至 SSS/Ω 阶级，
                    {isUniversal() ? '通用钥从同步享受等阶额外' : '触发同调潜能爆发，钥从等阶获得额外'}{' '}
                    <strong class="underline">+2 阶</strong> 同调加成！
                  </p>
                </Show>
              </div>
            </div>

            <div class="space-y-3 pt-2">
              <ExclusiveCard />
              <MailShortcutBlock />
            </div>
          </div>
        </div>
      </div>
    </Show>
  )
}
