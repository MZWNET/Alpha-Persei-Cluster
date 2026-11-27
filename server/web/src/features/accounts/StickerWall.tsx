import type { StickerWall as StickerWallData } from '../../api/account'
import { ChevronLeft, ChevronRight, Eye, EyeOff, Layers, SlidersHorizontal, X } from '@lucide/solid'
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { cn } from '../../lib/classes'
import { findStickerById, getStickerFlavorText, stickerLayout, wallViewport } from './stickerData'

export function StickerWallSection(props: { walls: StickerWallData[]; profileUid: number | null }) {
  const [currentWallIndex, setCurrentWallIndex] = createSignal(0)
  const [selectedStickerId, setSelectedStickerId] = createSignal<number | null>(null)
  const [hoveredStickerId, setHoveredStickerId] = createSignal<number | null>(null)
  const [showStickerLedger, setShowStickerLedger] = createSignal(false)
  const wallPageByUid = new Map<number, number>()

  const rememberedWallIndex = () => {
    const pageId = props.profileUid == null ? undefined : wallPageByUid.get(props.profileUid)
    if (pageId == null) return -1
    return props.walls.findIndex(wall => wall.page_id === pageId)
  }
  const activeWallIndex = () => props.walls.findIndex(wall => wall.is_active)
  const clampedWallIndex = () =>
    props.walls.length > 0 ? Math.min(Math.max(currentWallIndex(), 0), props.walls.length - 1) : 0

  // Resolve from page_id during render as well as in the effect. This avoids one
  // frame of the old numeric index when the server moves the active wall to front.
  const visibleWallIndex = () =>
    props.walls.length > 0
      ? rememberedWallIndex() >= 0
        ? rememberedWallIndex()
        : activeWallIndex() >= 0
          ? activeWallIndex()
          : clampedWallIndex()
      : 0

  const currentWall = () => props.walls[visibleWallIndex()] || props.walls[0]
  const viewport = () => wallViewport(currentWall()!)

  const inspectedStickerId = () => hoveredStickerId() ?? selectedStickerId()
  const inspectedSticker = createMemo(() => findStickerById(currentWall()?.stickers || [], inspectedStickerId()))

  // Profile responses can replace the wall list while the old index is still
  // selected. Preserve an explicitly browsed page for the same UID; otherwise
  // prefer the server's active page and clamp so the slider never points at a
  // blank pane.
  createEffect(
    () => [props.profileUid, props.walls] as const,
    ([, walls]) => {
      if (props.profileUid == null || walls.length === 0) {
        setCurrentWallIndex(0)
        setSelectedStickerId(null)
        setHoveredStickerId(null)
        return
      }
      setSelectedStickerId(null)
      setHoveredStickerId(null)
    },
  )

  const rememberWall = (index: number) => {
    const uid = props.profileUid
    const wall = props.walls[index]
    if (uid != null && wall) {
      wallPageByUid.set(uid, wall.page_id)
    }
  }

  const handlePrevWall = () => {
    setSelectedStickerId(null)
    setHoveredStickerId(null)
    const nextIndex =
      props.walls.length > 0 ? (visibleWallIndex() > 0 ? visibleWallIndex() - 1 : props.walls.length - 1) : 0
    rememberWall(nextIndex)
    setCurrentWallIndex(nextIndex)
  }

  const handleNextWall = () => {
    setSelectedStickerId(null)
    setHoveredStickerId(null)
    const nextIndex = props.walls.length > 0 && visibleWallIndex() < props.walls.length - 1 ? visibleWallIndex() + 1 : 0
    rememberWall(nextIndex)
    setCurrentWallIndex(nextIndex)
  }

  return (
    <Section title="个性化展示">
      <Card class="flex flex-col justify-between p-5">
        <CardHeader class="flex flex-col gap-1.5 border-b border-separator/70 pb-3">
          <div class="flex w-full flex-wrap items-center justify-between gap-2">
            <div class="flex min-w-0 flex-wrap items-center gap-2">
              <Layers class="size-4 shrink-0 text-accent" />
              <span class="whitespace-nowrap text-sm font-bold text-foreground">贴纸墙</span>
              <Badge tone="accent" class="h-6.5 shrink-0 text-[11px]">
                {currentWall()?.page_name}
              </Badge>
              <Show when={currentWall()?.is_active}>
                <Badge tone="success" class="h-6.5 shrink-0 text-[11px]">
                  当前佩戴
                </Badge>
              </Show>
            </div>

            <div class="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
              <div class="flex h-6.5 shrink-0 items-center rounded-lg border border-separator/70 bg-surface-secondary/50 p-0.5">
                <Button
                  size="sm"
                  variant="ghost"
                  class="h-5.5 gap-0.5 px-1.5 text-xs text-muted hover:text-foreground"
                  onClick={handlePrevWall}
                >
                  <ChevronLeft class="size-3" />
                  <span>上一卷</span>
                </Button>
                <span class="whitespace-nowrap px-1.5 font-mono text-[11px] font-medium text-muted">
                  {visibleWallIndex() + 1}/{props.walls.length}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  class="h-5.5 gap-0.5 px-1.5 text-xs text-muted hover:text-foreground"
                  onClick={handleNextWall}
                >
                  <span>下一卷</span>
                  <ChevronRight class="size-3" />
                </Button>
              </div>

              <Badge
                tone={(currentWall()?.stickers.length || 0) > 0 ? 'success' : 'default'}
                class="h-6.5 shrink-0 text-[11px]"
              >
                {currentWall()?.stickers.length || 0} 枚贴纸
              </Badge>

              <Button
                size="sm"
                variant="ghost"
                class="h-6.5 shrink-0 gap-1 px-2 text-xs text-muted hover:text-foreground"
                onClick={() => setShowStickerLedger(prev => !prev)}
              >
                {showStickerLedger() ? <EyeOff class="size-3.5" /> : <Eye class="size-3.5" />}
                <span>{showStickerLedger() ? '收起' : '清单'}</span>
              </Button>
            </div>
          </div>

          <div class="mt-0.5 truncate text-[11px] text-muted">
            {currentWall()?.page_desc || '错综复杂的秘密都市，暂得安宁的栖息之所。'}
          </div>
        </CardHeader>

        <CardContent class="space-y-3 pt-4">
          <div
            onClick={() => setSelectedStickerId(null)}
            class="group/viewport relative w-full cursor-default select-none overflow-hidden rounded-xl border border-separator/60 bg-surface-secondary/20 shadow-md"
            style={{ 'aspect-ratio': `${viewport().width} / ${viewport().height}` }}
          >
            <button
              type="button"
              onClick={handlePrevWall}
              class="absolute left-2.5 top-1/2 z-30 flex size-8.5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-black/60 text-white opacity-60 shadow-xl backdrop-blur-md transition-all duration-[var(--duration-base)] hover:scale-110 hover:opacity-100 active:scale-95"
              title="切换至上一贴纸墙"
            >
              <ChevronLeft class="size-5" />
            </button>

            <button
              type="button"
              onClick={handleNextWall}
              class="absolute right-2.5 top-1/2 z-30 flex size-8.5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-black/60 text-white opacity-60 shadow-xl backdrop-blur-md transition-all duration-[var(--duration-base)] hover:scale-110 hover:opacity-100 active:scale-95"
              title="切换至下一贴纸墙"
            >
              <ChevronRight class="size-5" />
            </button>

            <div
              class="flex h-full w-full transition-transform duration-300 ease-out"
              style={{ transform: `translateX(-${visibleWallIndex() * 100}%)` }}
            >
              <For each={props.walls}>
                {wall => (
                  <div class="relative h-full w-full shrink-0 select-none overflow-hidden">
                    <img
                      src={resolveAssetUrl(`extracted_assets/stickers/backgrounds/${wall.page_id}.png`)}
                      alt={wall.page_name}
                      class="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
                      onError={e => {
                        const target = e.currentTarget
                        if (target.dataset['fallbackApplied'] === 'true') return
                        target.dataset['fallbackApplied'] = 'true'
                        target.src = resolveAssetUrl('extracted_assets/stickers/backgrounds/4007.png')
                      }}
                    />

                    <Show when={Number(wall.foreground) === 11001}>
                      <img
                        src={resolveAssetUrl('extracted_assets/stickers/foregrounds/stickerfg_l_11001.png')}
                        alt=""
                        aria-hidden="true"
                        class="pointer-events-none absolute inset-0 z-20 h-full w-full select-none object-cover"
                      />
                    </Show>

                    <For each={wall.stickers || []}>
                      {(stk, idx) => {
                        const layout = () => stickerLayout(stk)
                        const isSelected = () => selectedStickerId() === stk.id
                        const isHovered = () => hoveredStickerId() === stk.id
                        const isInspected = () => inspectedStickerId() === stk.id
                        return (
                          <div
                            class="group/sticker absolute cursor-pointer select-none transition-transform duration-150"
                            style={{
                              left: `${layout().leftPct}%`,
                              bottom: `${layout().bottomPct}%`,
                              width: `${layout().widthPct}%`,
                              'z-index': isInspected() ? 40 : stk.layer || idx() + 1,
                              transform: `translate(-50%, 50%) rotate(${layout().rotateDeg}deg)`,
                              'transform-origin': 'center center',
                            }}
                            onMouseEnter={() => setHoveredStickerId(stk.id)}
                            onMouseLeave={() => setHoveredStickerId(prev => (prev === stk.id ? null : prev))}
                            onClick={e => {
                              e.stopPropagation()
                              setSelectedStickerId(isSelected() ? null : stk.id)
                            }}
                          >
                            <div class="relative w-full">
                              <img
                                src={resolveAssetUrl(`extracted_assets/stickers/items/${stk.id}.png`)}
                                alt={stk.name}
                                class={cn(
                                  'pointer-events-none h-auto w-full transition-all duration-[var(--duration-base)]',
                                  isSelected()
                                    ? 'scale-105 filter drop-shadow-[0_0_14px_rgba(56,189,248,0.95)]'
                                    : isHovered()
                                      ? 'scale-105 filter drop-shadow-[0_0_12px_rgba(255,255,255,0.85)]'
                                      : 'drop-shadow-[0_6px_12px_rgba(0,0,0,0.55)] group-hover/sticker:scale-105',
                                )}
                                onError={e => {
                                  e.currentTarget.style.display = 'none'
                                }}
                              />

                              <Show when={isSelected() || isHovered()}>
                                <div
                                  class={cn(
                                    'absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full font-mono text-[10px] font-bold text-white shadow-xl ring-2 ring-white transition-all duration-150',
                                    isSelected()
                                      ? 'animate-pulse bg-cyan-500 scale-110 shadow-cyan-500/50'
                                      : 'bg-neutral-800/90',
                                  )}
                                  style={{ transform: `rotate(${-layout().rotateDeg}deg)` }}
                                >
                                  #{stk.layer}
                                </div>
                              </Show>
                            </div>
                          </div>
                        )
                      }}
                    </For>

                    <Show when={!wall.stickers || wall.stickers.length === 0}>
                      <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div class="rounded-full border border-white/10 bg-black/40 px-3 py-1 text-xs text-white/70 backdrop-blur-xs">
                          此画卷暂未装贴贴纸
                        </div>
                      </div>
                    </Show>
                  </div>
                )}
              </For>
            </div>

            <div
              class={cn(
                'absolute inset-x-2.5 bottom-2.5 z-30 flex items-center justify-between gap-3 rounded-xl border border-white/20 bg-black/45 px-3 py-2 text-white shadow-xl backdrop-blur-md transition-all duration-[var(--duration-base)] sm:inset-x-3.5',
                inspectedSticker()
                  ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
                  : 'pointer-events-none translate-y-2 scale-98 opacity-0',
              )}
              onClick={e => e.stopPropagation()}
            >
              <div class="flex min-w-0 shrink-0 items-center gap-2.5">
                <Show when={inspectedSticker()}>
                  {sticker => (
                    <div class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/20 bg-white/10 p-0.5">
                      <img
                        src={resolveAssetUrl(`extracted_assets/stickers/items/${sticker().id}.png`)}
                        alt={sticker().name}
                        class="size-full object-contain drop-shadow-sm"
                        onError={e => {
                          e.currentTarget.style.display = 'none'
                        }}
                      />
                    </div>
                  )}
                </Show>
                <div class="flex min-w-0 flex-col">
                  <div class="flex items-center gap-1.5">
                    <span class="max-w-[120px] truncate text-xs font-bold text-white">{inspectedSticker()?.name}</span>
                    <span class="rounded border border-white/30 bg-white/20 px-1 py-0.2 font-mono text-[9px] font-medium text-white">
                      #{inspectedSticker()?.layer}
                    </span>
                  </div>
                  <div class="flex items-center gap-2 font-mono text-[9px] text-white/80">
                    <span>
                      ({inspectedSticker()?.location_x}, {inspectedSticker()?.location_y})
                    </span>
                    <span>{((inspectedSticker()?.scale || 5000) / 5000).toFixed(1)}x</span>
                  </div>
                </div>
              </div>

              <Show when={inspectedSticker()?.desc} fallback={<div class="flex-1" />}>
                <div class="hidden min-w-0 flex-1 items-center border-l border-white/15 px-2 md:flex">
                  <p class="line-clamp-1 text-[11px] italic leading-snug text-white/95">
                    “{getStickerFlavorText(inspectedSticker()!.desc)}”
                  </p>
                </div>
              </Show>

              <div class="flex shrink-0 items-center gap-1.5">
                {selectedStickerId() === inspectedSticker()?.id ? (
                  <button
                    type="button"
                    onClick={() => setSelectedStickerId(null)}
                    class="flex cursor-pointer items-center gap-1 rounded-md border border-white/30 bg-white/20 px-2 py-0.5 text-[10px] font-medium text-white transition-colors hover:bg-white/30"
                    title="取消贴纸锁定"
                  >
                    <span>已锁定</span>
                    <X class="size-3" />
                  </button>
                ) : (
                  <span class="hidden font-mono text-[10px] text-white/60 sm:inline">点击锁定</span>
                )}
              </div>
            </div>

            <div
              class={cn(
                'pointer-events-none absolute inset-x-0 bottom-2 z-20 flex items-center justify-center gap-1.5 transition-opacity duration-[var(--duration-base)]',
                inspectedSticker() ? 'opacity-0' : 'opacity-100',
              )}
            >
              <For each={props.walls}>
                {(_, idx) => (
                  <div
                    class={cn(
                      'rounded-full transition-all duration-[var(--duration-base)]',
                      visibleWallIndex() === idx()
                        ? 'h-1.5 w-5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]'
                        : 'size-1.5 bg-white/40',
                    )}
                  />
                )}
              </For>
            </div>
          </div>

          <Show when={showStickerLedger()}>
            <div class="space-y-2 rounded-xl border border-separator/70 bg-surface-secondary/40 p-3">
              <div class="flex items-center justify-between text-xs font-semibold text-foreground">
                <span class="flex items-center gap-1.5">
                  <SlidersHorizontal class="size-3.5 text-accent" />
                  <span>{currentWall()?.page_name} - 贴纸图层空间明细</span>
                </span>
                <span class="text-[11px] text-muted">
                  {(currentWall()?.stickers.length || 0) > 0 ? '点击条目高亮贴纸' : '暂无贴纸数据'}
                </span>
              </div>

              <Show
                when={(currentWall()?.stickers.length || 0) > 0}
                fallback={
                  <div class="py-4 text-center text-xs text-muted">当前画卷暂未装贴贴纸，可切换至其他画卷浏览</div>
                }
              >
                <div class="cp-scroll max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  <For each={currentWall()?.stickers || []}>
                    {stk => {
                      const isSelected = () => selectedStickerId() === stk.id
                      return (
                        <div
                          onClick={() => setSelectedStickerId(isSelected() ? null : stk.id)}
                          class={cn(
                            'flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition-all',
                            isSelected()
                              ? 'border-cyan-500/50 bg-cyan-950/40 text-cyan-200'
                              : 'border-separator/50 bg-surface/60 text-foreground hover:bg-surface-secondary',
                          )}
                        >
                          <div class="flex items-center gap-2">
                            <span class="rounded bg-surface-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted">
                              #{stk.layer}
                            </span>
                            <span class="font-medium">{stk.name}</span>
                            <span class="font-mono text-[10px] text-muted">({stk.id})</span>
                          </div>
                          <div class="flex items-center gap-3 font-mono text-[11px] text-muted">
                            <span>X: {stk.location_x}</span>
                            <span>Y: {stk.location_y}</span>
                            <span>{(((stk.scale || 5000) / 10000) * 2).toFixed(1)}x</span>
                          </div>
                        </div>
                      )
                    }}
                  </For>
                </div>
              </Show>
            </div>
          </Show>
        </CardContent>
      </Card>
    </Section>
  )
}
