import type { HeroFullDetail, HeroTransitionSkill } from '../../../api/heroes'
import { ChevronRight, Zap } from '@lucide/solid'
import { For, Show, createSignal } from 'solid-js'
import { resolveAssetUrl } from '../../../api/client'
import { cn } from '../../../lib/classes'

function SkillIcon(props: { skill: HeroTransitionSkill }) {
  return (
    <div class="flex h-8.5 w-7 items-center justify-center overflow-hidden rounded border border-separator/50 bg-surface/90 p-0.5 shadow-2xs">
      <img
        src={resolveAssetUrl(props.skill.icon)}
        alt={props.skill.name}
        title={props.skill.name}
        class="size-full object-contain"
        onError={e => {
          e.currentTarget.style.display = 'none'
        }}
      />
    </div>
  )
}

export function TransitionTab(props: { detail: HeroFullDetail }) {
  const [selectedSlotId, setSelectedSlotId] = createSignal(1)

  const transitions = () => props.detail.transitions
  const selectedSlot = () => transitions().find(t => t.slot_id === selectedSlotId()) ?? transitions()[0]!

  return (
    <div class="grid grid-cols-1 gap-4 md:grid-cols-12">
      <div class="max-h-[410px] space-y-2 overflow-y-auto pr-1 cp-scroll md:col-span-6">
        <For each={transitions()}>
          {slot => {
            const isSelected = () => selectedSlot().slot_id === slot.slot_id
            return (
              <div
                onClick={() => setSelectedSlotId(slot.slot_id)}
                class={cn(
                  'flex cursor-pointer items-center justify-between rounded-xl border p-2.5 transition-colors duration-[var(--duration-fast)]',
                  isSelected()
                    ? 'border-accent bg-accent/10 shadow-xs ring-1 ring-accent/40'
                    : 'border-separator/70 bg-surface hover:border-accent/40 hover:bg-surface-secondary/40',
                )}
              >
                <div class="flex min-w-0 items-center gap-3">
                  <div class="flex h-11 w-[68px] shrink-0 items-center justify-center rounded-lg border border-separator/70 bg-surface-secondary/70 p-1">
                    <Show
                      when={slot.skills.length >= 2}
                      fallback={
                        <Show
                          when={slot.skills.length === 1}
                          fallback={
                            <div class="flex h-8.5 w-7 items-center justify-center rounded border border-dashed border-separator/50">
                              <Zap class="size-4 text-muted/30" />
                            </div>
                          }
                        >
                          <SkillIcon skill={slot.skills[0]!} />
                        </Show>
                      }
                    >
                      <div class="flex size-full items-center justify-center gap-1">
                        <SkillIcon skill={slot.skills[0]!} />
                        <SkillIcon skill={slot.skills[1]!} />
                      </div>
                    </Show>
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-foreground">{slot.slot_name}</div>
                    <div class="mt-0.5 font-mono text-[11px] text-muted">总等级: Lv.{slot.total_level}</div>
                  </div>
                </div>
                <ChevronRight
                  class={cn(
                    'size-4 text-muted transition-transform duration-[var(--duration-fast)]',
                    isSelected() && 'translate-x-0.5 text-accent',
                  )}
                />
              </div>
            )
          }}
        </For>
      </div>

      <div class="rounded-xl border border-separator bg-surface-secondary/20 p-3.5 md:col-span-6">
        <div class="mb-3 flex items-center justify-between border-b border-separator/40 pb-2">
          <h4 class="text-xs font-bold text-foreground">{selectedSlot().slot_name} · 跃迁能力强化</h4>
          <span class="font-mono text-[11px] text-accent">总等级 Lv.{selectedSlot().total_level || 0}</span>
        </div>
        <div class="space-y-2">
          <Show
            when={selectedSlot().skills.length > 0}
            fallback={<div class="py-8 text-center text-xs text-muted">当前槽位未配置跃迁技能</div>}
          >
            <For each={selectedSlot().skills}>
              {sk => (
                <div class="flex items-center justify-between rounded-lg border border-separator/60 bg-surface px-3 py-2 text-xs">
                  <div class="flex items-center gap-2.5">
                    <div class="flex h-10 w-8 shrink-0 items-center justify-center rounded border border-separator/50 bg-surface-secondary p-0.5 shadow-2xs">
                      <img
                        src={resolveAssetUrl(sk.icon)}
                        alt={sk.name}
                        class="size-full object-contain"
                        onError={e => {
                          e.currentTarget.style.display = 'none'
                        }}
                      />
                    </div>
                    <span class="font-medium text-foreground">{sk.name}</span>
                  </div>
                  <span class="font-mono font-bold text-accent">Lv.{sk.level}</span>
                </div>
              )}
            </For>
          </Show>
        </div>
      </div>
    </div>
  )
}
