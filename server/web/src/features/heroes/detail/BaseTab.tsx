import type { HeroEntry, HeroFullDetail } from '../../../api/heroes'
import type { StarInfo } from '../catalog'
import type { JSX } from '@solidjs/web'
import { resolveAssetUrl } from '../../../api/client'
import { HeroPortrait } from './HeroPortrait'

function InfoRow(props: { label: string; children: JSX.Element }) {
  return (
    <div class="flex items-center justify-between text-xs">
      <span class="text-muted">{props.label}</span>
      {props.children}
    </div>
  )
}

export function BaseTab(props: { hero: HeroEntry; detail: HeroFullDetail; portraitUrl: string; starInfo: StarInfo }) {
  const base = () => props.detail.base

  return (
    <div class="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
      <div class="md:col-span-5">
        <HeroPortrait hero={props.hero} portraitUrl={props.portraitUrl} />
      </div>

      <div class="space-y-3 md:col-span-7">
        <div class="space-y-2.5 rounded-xl border border-separator bg-surface p-3.5">
          <h3 class="flex items-center justify-between text-xs font-bold text-foreground">
            <span>修正者品阶与等阶</span>
            <span class="font-mono text-muted">★ {base().star}</span>
          </h3>
          <InfoRow label="当前品阶">
            <div class="flex items-center gap-1.5">
              <span class="font-mono text-sm font-bold text-accent">{props.starInfo.gradeName}</span>
              <span class="text-muted">({props.starInfo.phaseText})</span>
            </div>
          </InfoRow>
          <InfoRow label="招募状态">
            <span class="font-medium">
              {base().unlocked ? (
                <span class="font-semibold text-success">已招募同步</span>
              ) : (
                <span class="text-muted">未招募</span>
              )}
            </span>
          </InfoRow>
          <InfoRow label="角色等级">
            <span class="font-mono text-sm font-bold text-foreground">Lv.{base().level} / 80</span>
          </InfoRow>
        </div>

        <div class="space-y-2.5 rounded-xl border border-separator bg-surface p-3.5">
          <h3 class="text-xs font-bold text-foreground">权钥与武器模组</h3>
          <InfoRow label="权钥等级">
            <span class="font-mono text-sm font-bold text-foreground">
              Lv.{base().weapon_level} / 60
              <span class="ml-1 font-normal text-[11px] text-muted">({base().weapon_break} 阶突破)</span>
            </span>
          </InfoRow>
          <InfoRow label="模组等级">
            {base().module_supported ? (
              base().module_level > 0 ? (
                <span class="font-mono font-bold text-accent">Lv.{base().module_level} / 3</span>
              ) : (
                <span class="font-medium text-warning">未激活 (Lv.0 / 3)</span>
              )
            ) : (
              <span class="text-muted">不支持模组</span>
            )}
          </InfoRow>
        </div>

        <div class="space-y-2.5 rounded-xl border border-separator bg-surface p-3.5">
          <h3 class="text-xs font-bold text-foreground">阵营与神系属性</h3>
          <InfoRow label="所属神系">
            <div class="flex w-14 shrink-0 items-center justify-start gap-2 font-medium">
              <div class="flex size-5 shrink-0 items-center justify-center rounded border border-zinc-700/60 bg-zinc-800 p-0.5 shadow-2xs">
                <img
                  src={resolveAssetUrl(props.hero.race_icon)}
                  alt={props.hero.race_name}
                  class="size-full object-contain"
                />
              </div>
              <span class="whitespace-nowrap tracking-wide">{props.hero.race_name}</span>
            </div>
          </InfoRow>
          <InfoRow label="主战属性">
            <div class="flex w-14 shrink-0 items-center justify-start gap-2 font-medium">
              <div class="flex size-5 shrink-0 items-center justify-center rounded border border-separator/60 bg-surface-secondary p-0.5 shadow-2xs">
                <img
                  src={resolveAssetUrl(props.hero.element_icon)}
                  alt={props.hero.element_name}
                  class="size-full object-contain"
                />
              </div>
              <span class="whitespace-nowrap tracking-wide">{props.hero.element_name}</span>
            </div>
          </InfoRow>
        </div>
      </div>
    </div>
  )
}
