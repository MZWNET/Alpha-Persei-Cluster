import type { HeroEntry, HeroFullDetail } from '../../../api/heroes'
import { BookOpen, Heart, Sparkles } from '@lucide/solid'
import { Show } from 'solid-js'
import { Badge } from '../../../components/ui/Badge'
import { Progress } from '../../../components/ui/Progress'
import { cn } from '../../../lib/classes'
import { HeroPortrait } from './HeroPortrait'

export function OathTab(props: { hero: HeroEntry; detail: HeroFullDetail; portraitUrl: string }) {
  const oath = () => props.detail.oath
  const likeExp = () => oath().like_total_exp ?? 1000
  const trustUnlocked = () => Boolean(oath().has_trust) && (oath().trust_level ?? 0) > 0

  return (
    <div class="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
      <div class="md:col-span-5">
        <HeroPortrait hero={props.hero} portraitUrl={props.portraitUrl} />
      </div>

      <div class="space-y-3 md:col-span-7">
        <div
          class={cn(
            'rounded-xl border p-4 transition-colors duration-[var(--duration-fast)]',
            oath().is_oath
              ? 'border-rose-500/40 bg-rose-500/5 ring-1 ring-rose-500/30'
              : 'border-separator/60 bg-surface',
          )}
        >
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <Heart class={cn('size-5', oath().is_oath ? 'fill-rose-500 text-rose-500' : 'text-muted')} />
              <div>
                <h3 class="text-sm font-bold">心链誓约仪式</h3>
                <span class="text-[11px] text-muted">
                  {oath().is_oath ? `已缔结誓约 · 誓约进阶 Lv.${oath().oath_level || 1} / 3` : '尚未缔结誓约'}
                </span>
              </div>
            </div>
            <Show when={oath().is_oath} fallback={<Badge>未誓约</Badge>}>
              <Badge tone="danger" class="font-bold">
                已誓约
              </Badge>
            </Show>
          </div>

          <Show when={oath().is_oath}>
            <div class="mt-3 rounded-lg border border-rose-500/20 bg-rose-500/10 p-2.5">
              <span class="text-[11px] font-medium text-rose-400">管理员专属爱称</span>
              <div class="mt-0.5 text-base font-extrabold text-rose-500">
                {oath().nick || props.hero.custom_name || props.hero.official_name}
              </div>
            </div>
          </Show>
        </div>

        <div class="space-y-2.5 rounded-xl border border-separator/70 bg-surface p-4 text-xs">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 font-bold text-foreground">
              <Sparkles class="size-4 text-pink-400" />
              <span>一阶 · 基础档案好感</span>
            </div>
            <div class="flex items-center gap-1.5">
              <span class="text-[11px] text-muted">{oath().like_title || '好感度五级'}</span>
              <Badge tone="accent" class="font-mono text-[11px] font-bold">
                Lv.{oath().like_level || 5} · {oath().like_roman || 'Ⅴ'}阶
              </Badge>
            </div>
          </div>
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-muted">累积好感度</span>
              <span class="font-mono font-semibold text-foreground">{likeExp()} / 1000 EXP</span>
            </div>
            <Progress value={(likeExp() / 1000) * 100} tone="danger" />
            <div class="flex justify-between pt-0.5 text-[10px] text-muted/70">
              <span>初始 Ⅰ 阶</span>
              <span>
                {likeExp() >= 1000
                  ? '已达一阶极值 (1000/1000)'
                  : `距下一阶还需 ${Math.max(0, (oath().like_exp_max || 100) - (oath().like_exp || 0))} EXP`}
              </span>
              <span>满级 Ⅴ 阶</span>
            </div>
          </div>
        </div>

        <div class="space-y-2.5 rounded-xl border border-separator/70 bg-surface p-4 text-xs">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 font-bold text-foreground">
              <Heart class="size-4 text-amber-400" />
              <span>二阶 · 专属交心体系</span>
            </div>
            <Show when={oath().has_trust} fallback={<Badge class="text-[11px]">未实装交心</Badge>}>
              <Show
                when={trustUnlocked()}
                fallback={
                  <Badge tone="warning" class="text-[11px] font-semibold">
                    {likeExp() >= 1000 ? '一阶满级 · 待完成交心突破' : '交心待开启 (未解锁)'}
                  </Badge>
                }
              >
                <div class="flex items-center gap-1.5">
                  <span class="rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                    心境：{oath().mood_name || '平静'} ({oath().mood_buff || '+10%'})
                  </span>
                  <Badge tone="warning" class="text-[11px] font-bold">
                    【{oath().trust_title || '同好'}】 Lv.{oath().trust_level}
                  </Badge>
                </div>
              </Show>
            </Show>
          </div>

          <Show
            when={oath().has_trust}
            fallback={
              <div class="rounded-lg border border-separator/40 bg-surface-secondary/40 p-2.5 text-[11px] leading-relaxed text-muted">
                该修正者暂未开放专属交心系统，修正者好感极致为一阶 Ⅴ 阶满级。
              </div>
            }
          >
            <Show
              when={trustUnlocked()}
              fallback={
                <div class="flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-[11px] leading-relaxed text-amber-200/90">
                  <span>
                    {likeExp() >= 1000
                      ? '该修正者已开放交心！当前一阶好感已圆满，完成专属突破任务后即可缔结【同好】。'
                      : '该修正者拥有专属交心系统，请先提升一阶好感到 Ⅴ 阶满级以开启交心。'}
                  </span>
                  <Show when={(oath().trust_exp || 0) > 0}>
                    <span class="ml-2 whitespace-nowrap font-mono text-xs font-bold text-amber-400">
                      蓄积交心值: {oath().trust_exp}
                    </span>
                  </Show>
                </div>
              }
            >
              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="text-muted">交心升级进度</span>
                  <span class="font-mono font-semibold text-foreground">
                    {(oath().trust_level ?? 0) >= 5
                      ? '已达最高等阶 · 至交'
                      : `${oath().trust_exp || 0} / ${oath().trust_exp_max || 1500} EXP`}
                  </span>
                </div>
                <Progress
                  value={
                    (oath().trust_level ?? 0) >= 5
                      ? 100
                      : ((oath().trust_exp || 0) / (oath().trust_exp_max || 1500)) * 100
                  }
                  tone="warning"
                />
                <div class="flex justify-between pt-0.5 text-[10px] text-muted/70">
                  <span>同好 (Lv.1)</span>
                  <span>亲友</span>
                  <span>挚友</span>
                  <span>知己</span>
                  <span>至交 (Lv.5)</span>
                </div>
              </div>
            </Show>
          </Show>
        </div>

        <div class="space-y-2 rounded-xl border border-separator/70 bg-surface p-4 text-xs">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 font-bold text-foreground">
              <BookOpen class="size-4 text-sky-400" />
              <span>心链剧情进度</span>
            </div>
            <span class="font-mono font-bold text-foreground">
              已解锁 {oath().plot_progress} / {oath().plot_max || 5} 幕
            </span>
          </div>
          <Progress value={(oath().plot_progress / (oath().plot_max || 5)) * 100} tone="accent" />
        </div>
      </div>
    </div>
  )
}
