import type { HeroEntry, HeroFullDetail } from '../../../api/heroes'
import { CheckCircle2, Sparkles } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { cn } from '../../../lib/classes'
import { HeroPortrait } from './HeroPortrait'

export function AstrolabeTab(props: { hero: HeroEntry; detail: HeroFullDetail; portraitUrl: string }) {
  const astrolabe = () => props.detail.astrolabe

  return (
    <div class="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
      <div class="md:col-span-5">
        <HeroPortrait hero={props.hero} portraitUrl={props.portraitUrl} />
      </div>

      <div class="space-y-3 md:col-span-7">
        <div class="rounded-xl border border-accent/40 bg-accent/5 p-3 ring-1 ring-accent/30">
          <div class="mb-2 flex items-center gap-2">
            <Sparkles class="size-4 text-accent" />
            <span class="text-xs font-bold text-foreground">当前已激活神格 (3颗)</span>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <Show
              when={astrolabe().active.length > 0}
              fallback={<div class="col-span-3 py-2 text-center text-xs text-muted">暂无激活神格</div>}
            >
              <For each={astrolabe().active}>
                {node => (
                  <div class="flex flex-col items-center justify-center rounded-lg border border-accent/50 bg-surface p-2 text-center shadow-xs">
                    <span class="text-xs font-bold text-accent">{node.name}</span>
                    <span class="mt-0.5 font-mono text-[10px] text-muted">共鸣激活</span>
                  </div>
                )}
              </For>
            </Show>
          </div>
        </div>

        <div class="rounded-xl border border-separator/70 bg-surface p-3.5">
          <h4 class="mb-2.5 text-xs font-bold text-muted">全部 9 颗神格共鸣节点</h4>
          <div class="grid grid-cols-3 gap-2">
            <For each={astrolabe().all_nodes}>
              {node => {
                const isActive = () => astrolabe().active.some(a => a.id === node.id)
                return (
                  <div
                    class={cn(
                      'flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition-colors duration-[var(--duration-fast)]',
                      isActive()
                        ? 'border-accent bg-accent/10 font-bold text-accent ring-1 ring-accent/30'
                        : 'border-separator/60 bg-surface-secondary/30 text-muted',
                    )}
                  >
                    <span class="truncate">{node.name}</span>
                    <Show when={isActive()}>
                      <CheckCircle2 class="ml-1 size-3 shrink-0 text-accent" />
                    </Show>
                  </div>
                )
              }}
            </For>
          </div>
        </div>
      </div>
    </div>
  )
}
