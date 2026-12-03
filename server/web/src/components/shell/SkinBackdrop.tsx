import { Show } from 'solid-js'
import { useSkin } from '../../state/skin'

const backgrounds: Record<string, string> = {
  aurora:
    'radial-gradient(at 15% 15%, #06b6d4 0%, transparent 65%), radial-gradient(at 85% 80%, #10b981 0%, transparent 65%)',
  sunset:
    'radial-gradient(at 15% 15%, #f43f5e 0%, transparent 65%), radial-gradient(at 85% 80%, #a855f7 0%, transparent 65%)',
  mesh_indigo:
    'radial-gradient(at 15% 15%, #6366f1 0%, transparent 65%), radial-gradient(at 85% 80%, #f59e0b 0%, transparent 65%)',
  grid: 'radial-gradient(var(--color-muted) 1px, transparent 1px)',
}
export function SkinBackdrop() {
  const { skin, wallpaperUrl } = useSkin()
  return (
    <Show when={skin().backdropType !== 'none'}>
      <div aria-hidden="true" class="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          class="absolute -inset-6 bg-cover bg-center"
          style={{
            'background-image':
              skin().backdropType === 'wallpaper' ? `url("${wallpaperUrl() || ''}")` : backgrounds[skin().backdropType],
            'background-size': skin().backdropType === 'grid' ? '22px 22px' : 'cover',
            filter: `blur(${skin().wallpaperBlurPx}px)`,
          }}
        />
        <div
          class="absolute inset-0"
          style={{
            'background-color': `color-mix(in srgb, var(--color-background) ${skin().wallpaperDim}%, transparent)`,
          }}
        />
      </div>
    </Show>
  )
}
