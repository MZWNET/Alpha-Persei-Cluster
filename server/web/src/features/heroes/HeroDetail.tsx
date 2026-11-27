import type { HeroEntry, HeroFullDetail } from '../../api/heroes'
import { Heart, Star } from '@lucide/solid'
import { Show, createMemo } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Tabs } from '../../components/ui/Tabs'
import { heroSubTabs, initialGradeFor, starInfoFor } from './catalog'
import { AstrolabeTab } from './detail/AstrolabeTab'
import { BaseTab } from './detail/BaseTab'
import { ChipsTab } from './detail/ChipsTab'
import { EquipTab } from './detail/EquipTab'
import { OathTab } from './detail/OathTab'
import { ServantTab } from './detail/ServantTab'
import { SkillsTab } from './detail/SkillsTab'
import { TransitionTab } from './detail/TransitionTab'

export function HeroDetail(props: {
  hero: HeroEntry
  detail: HeroFullDetail
  activeSubTab: string
  onSubTabChange: (id: string) => void
  onPreviewServant: (servant: {
    name: string
    portrait: string
    star?: number
    desc?: string
    race_name?: string
  }) => void
}) {
  const hero = () => props.hero
  const detail = () => props.detail

  const starInfo = createMemo(() => starInfoFor(hero()))
  const initialGrade = createMemo(() => initialGradeFor(hero().id))

  const portraitUrl = () => resolveAssetUrl(detail().portrait || `extracted_assets/portraits/${hero().id}.png`)

  return (
    <Card class="p-5 shadow-xs">
      <div class="flex items-center justify-between gap-4 border-b border-separator pb-4">
        <div class="flex min-w-0 items-center gap-4">
          <div class="relative size-16 shrink-0 overflow-hidden rounded-full bg-surface-secondary shadow-xs ring-2 ring-separator/50">
            <img
              src={resolveAssetUrl(hero().avatar)}
              alt={hero().name}
              class="size-full rounded-full object-cover"
              onError={e => {
                e.currentTarget.style.display = 'none'
              }}
            />
            <Show when={hero().is_oath}>
              <span
                class="absolute bottom-0 right-0 flex size-4.5 items-center justify-center rounded-full bg-rose-500 shadow-xs ring-2 ring-surface"
                title={`已誓约 Lv.${hero().oath_level || 1}`}
              >
                <Heart class="size-2.5 fill-white text-white" />
              </span>
            </Show>
          </div>

          <div class="flex min-w-0 flex-col justify-center gap-1.5">
            <div class="flex min-w-0 items-center gap-2.5">
              <Show
                when={hero().is_oath && hero().custom_name}
                fallback={
                  <h2 class="truncate text-xl font-bold tracking-tight text-foreground">{hero().official_name}</h2>
                }
              >
                <h2 class="truncate text-xl font-bold tracking-tight text-rose-500">{hero().custom_name}</h2>
                <span class="truncate text-xs font-normal text-muted">({hero().official_name})</span>
                <Badge tone="danger" class="h-5 gap-1 px-1.5 text-[11px]">
                  <Heart class="size-2.5 fill-rose-500 text-rose-500" />
                  誓约
                </Badge>
              </Show>

              <Badge tone="warning" class="h-5 min-w-5 px-1.5 font-mono text-[11px] font-bold">
                {initialGrade()}
              </Badge>

              <Show when={hero().is_favorite}>
                <Badge tone="warning" class="h-5 gap-1 px-1.5 text-[11px]">
                  <Star class="size-2.5 fill-amber-400 text-amber-400" />
                  特别关注
                </Badge>
              </Show>
            </div>

            <div class="flex items-center gap-2 text-xs">
              <div class="flex items-center gap-1.5 rounded-md border border-zinc-700/60 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-100 shadow-2xs">
                <img src={resolveAssetUrl(hero().race_icon)} alt={hero().race_name} class="size-3.5 object-contain" />
                <span>{hero().race_name}</span>
              </div>
              <div class="flex items-center gap-1.5 rounded-md border border-separator/60 bg-surface-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                <img
                  src={resolveAssetUrl(hero().element_icon)}
                  alt={hero().element_name}
                  class="size-3.5 object-contain"
                />
                <span>{hero().element_name}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="flex min-w-[64px] shrink-0 flex-col items-center justify-center pl-4">
          <div class="flex h-9 items-center justify-center px-1">
            <img
              src={resolveAssetUrl(starInfo().iconPath)}
              alt={starInfo().gradeName}
              class="h-8.5 object-contain drop-shadow-xs"
              onError={e => {
                e.currentTarget.style.display = 'none'
              }}
            />
          </div>
          <span class="mt-0.5 whitespace-nowrap text-[11px] font-medium text-muted">{starInfo().phaseText}</span>
        </div>
      </div>

      <div class="mt-4">
        <Tabs items={heroSubTabs} active={props.activeSubTab} onChange={props.onSubTabChange} />

        <div class="mt-4">
          <Show when={props.activeSubTab === 'base'}>
            <BaseTab hero={hero()} detail={detail()} portraitUrl={portraitUrl()} starInfo={starInfo()} />
          </Show>
          <Show when={props.activeSubTab === 'skills'}>
            <SkillsTab hero={hero()} detail={detail()} portraitUrl={portraitUrl()} />
          </Show>
          <Show when={props.activeSubTab === 'servant'}>
            <ServantTab hero={hero()} detail={detail()} onPreview={props.onPreviewServant} />
          </Show>
          <Show when={props.activeSubTab === 'equip'}>
            <EquipTab detail={detail()} />
          </Show>
          <Show when={props.activeSubTab === 'transition'}>
            <TransitionTab detail={detail()} />
          </Show>
          <Show when={props.activeSubTab === 'chips'}>
            <ChipsTab hero={hero()} detail={detail()} portraitUrl={portraitUrl()} />
          </Show>
          <Show when={props.activeSubTab === 'oath'}>
            <OathTab hero={hero()} detail={detail()} portraitUrl={portraitUrl()} />
          </Show>
          <Show when={props.activeSubTab === 'astrolabe'}>
            <AstrolabeTab hero={hero()} detail={detail()} portraitUrl={portraitUrl()} />
          </Show>
        </div>
      </div>
    </Card>
  )
}
