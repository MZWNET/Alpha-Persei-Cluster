import type { HeroEquipSlot, HeroFullDetail } from '../../../api/heroes'
import { ChevronRight, Info, ShieldOff, Sparkles } from '@lucide/solid'
import { For, Show, createSignal } from 'solid-js'
import { resolveAssetUrl } from '../../../api/client'
import { Badge } from '../../../components/ui/Badge'
import { cn } from '../../../lib/classes'
import { equipStarStyle, slotRoman } from '../catalog'

export function EquipTab(props: { detail: HeroFullDetail }) {
  const [selectedPos, setSelectedPos] = createSignal(1)

  const slots = () => props.detail.equips.slots
  const selectedSlot = () => slots().find(s => s.pos === selectedPos()) ?? slots()[0]!
  const isSlotEquipped = (slot: HeroEquipSlot) =>
    Boolean(slot.equipped && slot.star > 0 && slot.suit_name !== '未激活刻印')

  return (
    <div class="space-y-3">
      <div class="flex flex-col justify-between gap-2 rounded-xl border border-separator/60 bg-surface-secondary/40 p-3 sm:flex-row sm:items-center">
        <div class="flex flex-wrap items-center gap-2">
          <Sparkles class="size-4 shrink-0 text-warning" />
          <span class="text-xs font-bold text-foreground">当前生效套装效果:</span>
          <Show
            when={props.detail.equips.is_omega}
            fallback={<span class="font-mono text-[10px] text-muted">(同套装穿戴 3 件生效)</span>}
          >
            <span class="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-warning">
              ★ Ω 阶特权 · 套装门槛 -1 (2件生效 · 最多可同时激活3套)
            </span>
          </Show>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <Show
            when={props.detail.equips.active_suits.length > 0}
            fallback={
              <span class="text-xs text-muted">
                {props.detail.equips.is_omega
                  ? '暂无生效套装 (Ω 阶任意套装穿戴 2 件即可生效)'
                  : '暂无生效套装 (同套装需穿戴 3 件生效)'}
              </span>
            }
          >
            <For each={props.detail.equips.active_suits}>
              {suit => (
                <Badge
                  tone={suit.includes('Ω') ? 'warning' : 'accent'}
                  class={cn(
                    'h-6 px-2 text-xs font-semibold',
                    suit.includes('Ω') && 'border border-amber-500/40 text-warning',
                  )}
                >
                  {suit}
                </Badge>
              )}
            </For>
          </Show>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div class="max-h-[360px] space-y-2 overflow-y-auto pr-1 cp-scroll md:col-span-6">
          <For each={slots()}>
            {slot => {
              const isSelected = () => selectedSlot().pos === slot.pos
              const isEquipped = isSlotEquipped(slot)
              const style = equipStarStyle(slot.star)

              return (
                <div
                  onClick={() => setSelectedPos(slot.pos)}
                  class={cn(
                    'flex cursor-pointer items-center justify-between rounded-xl border p-2.5 transition-colors duration-[var(--duration-fast)]',
                    isSelected()
                      ? isEquipped
                        ? style.activeRing
                        : 'border-separator bg-surface-secondary/50 shadow-xs ring-1 ring-separator'
                      : isEquipped
                        ? cn('border-separator/70 bg-surface', style.hover)
                        : 'border-separator/40 bg-surface/40 hover:border-separator/70 hover:bg-surface-secondary/20',
                  )}
                >
                  <div class="flex min-w-0 items-center gap-3">
                    <Show
                      when={isEquipped}
                      fallback={
                        <div class="relative flex size-12 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-separator/60 bg-surface-secondary/30 p-0.5">
                          <span class="font-mono text-xs font-bold text-muted/60">{slotRoman(slot.pos)}</span>
                        </div>
                      }
                    >
                      <div
                        class={cn(
                          'relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 p-0.5 shadow-xs',
                          style.border,
                          style.bg,
                        )}
                      >
                        <img
                          src={resolveAssetUrl(slot.icon)}
                          alt={slot.suit_name}
                          class="size-full object-contain"
                          onError={e => {
                            e.currentTarget.style.display = 'none'
                          }}
                        />
                        <span class={cn('absolute bottom-0 right-0 rounded-tl px-1 text-[9px] font-bold', style.badge)}>
                          {slot.star}★
                        </span>
                      </div>
                    </Show>
                    <div class="min-w-0">
                      <span class={cn('truncate text-xs font-bold', isEquipped ? 'text-foreground' : 'text-muted')}>
                        槽位 {slot.pos} · {isEquipped ? slot.suit_name : '未激活'}
                      </span>
                      <div class="mt-0.5 font-mono text-[11px] text-muted">
                        {isEquipped ? `Lv.${slot.level} · ${slot.enchants.length} / 4 赋能` : '未装备刻印'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    class={cn(
                      'size-4 text-muted transition-transform duration-[var(--duration-fast)]',
                      isSelected() && 'translate-x-0.5 text-warning',
                    )}
                  />
                </div>
              )
            }}
          </For>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-separator bg-surface-secondary/20 p-3.5 md:col-span-6">
          <div>
            <div class="mb-3 flex items-center justify-between border-b border-separator/40 pb-2.5">
              <div class="flex items-center gap-2">
                <h4 class="text-xs font-bold text-foreground">槽位 {selectedSlot().pos} · 赋能词条明细</h4>
                <Show when={isSlotEquipped(selectedSlot())}>
                  <Badge tone="warning" class="h-5 px-1.5 text-[10px] font-semibold">
                    {selectedSlot().enchants.length} / 4 词条
                  </Badge>
                </Show>
              </div>
              <span class="max-w-[140px] truncate text-[11px] text-muted">
                {isSlotEquipped(selectedSlot()) ? selectedSlot().suit_name : '未装备刻印'}
              </span>
            </div>

            <Show
              when={isSlotEquipped(selectedSlot())}
              fallback={
                <div class="flex flex-col items-center justify-center space-y-2 py-12 text-center">
                  <div class="mb-1 flex size-10 items-center justify-center rounded-full border border-dashed border-separator/70 bg-surface-secondary/40 text-muted/60">
                    <ShieldOff class="size-5" />
                  </div>
                  <div class="text-xs font-semibold text-foreground">该槽位暂未穿戴刻印</div>
                  <div class="max-w-[200px] text-[11px] text-muted">
                    穿戴刻印后，将在此展示该刻印携带的最多 4 条洗练赋能词条
                  </div>
                </div>
              }
            >
              <div class="space-y-2">
                <For each={selectedSlot().enchants}>
                  {(enchant, idx) => (
                    <div class="flex items-center justify-between rounded-lg border border-separator/60 bg-surface px-3 py-2 text-xs transition-colors duration-[var(--duration-fast)] hover:border-warning/30">
                      <div class="flex min-w-0 items-center gap-2.5">
                        <div class="flex size-7 shrink-0 items-center justify-center rounded border border-separator/50 bg-surface-secondary p-0.5">
                          <img
                            src={resolveAssetUrl(enchant.icon)}
                            alt={enchant.name}
                            class="size-full object-contain"
                            onError={e => {
                              e.currentTarget.style.display = 'none'
                            }}
                          />
                        </div>
                        <div class="flex min-w-0 items-center gap-2">
                          <span class="truncate font-medium text-foreground">{enchant.name}</span>
                          <span class="rounded border border-separator/40 bg-surface-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted">
                            词条 {idx() + 1}
                          </span>
                        </div>
                      </div>
                      <span class="shrink-0 font-mono font-bold text-warning">Lv.{enchant.level}</span>
                    </div>
                  )}
                </For>

                <For each={emptyEnchantSlots(selectedSlot().enchants.length)}>
                  {slotNum => (
                    <div class="flex items-center justify-between rounded-lg border border-dashed border-separator/50 bg-surface/30 px-3 py-2 text-xs text-muted">
                      <div class="flex items-center gap-2.5">
                        <div class="flex size-7 shrink-0 items-center justify-center rounded border border-dashed border-separator/50 font-mono text-[10px] text-muted/60">
                          {slotNum}
                        </div>
                        <span class="text-muted/70">赋能词条槽位 {slotNum}</span>
                      </div>
                      <span class="font-mono text-[10px] text-muted/50">未洗练</span>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </div>

          <div class="mt-3 flex items-center gap-1.5 border-t border-separator/30 pt-2 text-[11px] text-muted/70">
            <Info class="size-3.5 shrink-0" />
            <span>单个刻印最高可洗练携带 4 个赋能词条（不含刻印固有词条）</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function emptyEnchantSlots(filled: number): number[] {
  return Array.from({ length: Math.max(0, 4 - filled) }, (_, i) => filled + i + 1)
}
