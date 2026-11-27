import type { HeroEntry, HeroFullDetail, HeroSkillItem } from '../../../api/heroes'
import { For, Show } from 'solid-js'
import { resolveAssetUrl } from '../../../api/client'
import { Badge } from '../../../components/ui/Badge'
import { cn } from '../../../lib/classes'
import { HeroPortrait } from './HeroPortrait'

function skillTone(skill: HeroSkillItem, isDodge: boolean): 'default' | 'accent' {
  if (isDodge) return 'default'
  return skill.type === '奥义' ? 'accent' : 'default'
}

export function SkillsTab(props: { hero: HeroEntry; detail: HeroFullDetail; portraitUrl: string }) {
  const skills = () => props.detail.skills

  return (
    <div class="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
      <div class="md:col-span-5">
        <HeroPortrait hero={props.hero} portraitUrl={props.portraitUrl} />
      </div>

      <div class="max-h-[410px] space-y-2 overflow-y-auto pr-1 cp-scroll md:col-span-7">
        <For each={skills()}>
          {(skill, idx) => {
            const isDodge = () => skill.is_dodge || skill.type === '闪避' || idx() === 5
            const addLv = () => skill.add_level || 0
            const totalLv = () => skill.total_level ?? skill.level + addLv()

            return (
              <div class="flex items-center justify-between rounded-xl border border-separator/70 bg-surface p-2.5 transition-colors duration-[var(--duration-fast)] hover:bg-surface-secondary/40">
                <div class="flex min-w-0 items-center gap-3">
                  <div class="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-separator/80 bg-zinc-900 p-0.5 shadow-xs">
                    <img
                      src={resolveAssetUrl(skill.icon)}
                      alt={skill.name}
                      class="size-full object-contain"
                      onError={e => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="truncate text-xs font-bold text-foreground">{skill.name}</span>
                      <Badge tone={skillTone(skill, isDodge())} class="h-4.5 px-1.5 text-[10px]">
                        {skill.type}
                      </Badge>
                    </div>
                    <div class="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-muted">
                      <Show
                        when={isDodge()}
                        fallback={
                          <>
                            <span>
                              强化等级: <strong class="text-foreground">Lv.{totalLv()}</strong>
                              <Show when={addLv() > 0}>
                                <span class="ml-1 text-[10px] font-semibold text-amber-500">
                                  ({skill.level} + {addLv()})
                                </span>
                              </Show>
                            </span>
                            <span>·</span>
                            <span>
                              属性强化:{' '}
                              <strong
                                class={cn(skill.intensify > 0 ? 'font-bold text-accent' : 'font-normal text-muted')}
                              >
                                +{skill.intensify}
                              </strong>
                            </span>
                          </>
                        }
                      >
                        <span>
                          强化等级: <strong class="text-foreground">Lv.1</strong>
                          <span class="ml-1.5 font-sans text-[10px] text-muted/70">(默认 1 级 · 不可强化)</span>
                        </span>
                      </Show>
                    </div>
                  </div>
                </div>
              </div>
            )
          }}
        </For>
      </div>
    </div>
  )
}
