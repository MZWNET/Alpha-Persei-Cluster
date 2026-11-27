import type { HeroEntry } from '../../../api/heroes'
import { createEffect, createSignal } from 'solid-js'
import { resolveAssetUrl } from '../../../api/client'
import { cn } from '../../../lib/classes'

export function HeroPortrait(props: { hero: HeroEntry; portraitUrl: string; height?: '410px' | '460px' }) {
  const [portraitFailed, setPortraitFailed] = createSignal(false)

  // 切换角色后恢复立绘尝试，避免上一位角色的失败回退残留
  createEffect(
    () => props.portraitUrl,
    () => {
      setPortraitFailed(false)
    },
  )

  return (
    <div
      class={cn(
        'relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-separator/50 bg-surface-secondary/40 p-2 shadow-inner',
        props.height === '460px' ? 'h-[460px]' : 'h-[410px]',
      )}
    >
      <img
        src={portraitFailed() ? resolveAssetUrl(props.hero.avatar) : props.portraitUrl}
        alt={props.hero.official_name}
        class="max-h-[380px] w-auto max-w-full select-none object-contain drop-shadow-md transition-transform duration-[var(--duration-slow)] hover:scale-105 md:max-h-[420px]"
        onError={() => setPortraitFailed(true)}
      />
      <span class="absolute bottom-2 left-3 font-mono text-[11px] font-medium tracking-wide text-muted/70">
        NO.{props.hero.id} · {props.hero.official_name}
      </span>
    </div>
  )
}
