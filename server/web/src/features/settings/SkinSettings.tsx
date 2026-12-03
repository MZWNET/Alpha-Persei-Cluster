import type { SkinConfig } from '../../state/skin'
import { For, Show, createSignal } from 'solid-js'
import { useToast } from '../../components/feedback/Toast'
import { Section } from '../../components/layout/Section'
import { Button } from '../../components/ui/Button'
import { Card, CardContent } from '../../components/ui/Card'
import { Select } from '../../components/ui/Field'
import { backdropOptions, borderStyleOptions, skinPresets, skinRanges, useSkin } from '../../state/skin'

const sliders: {
  key: keyof typeof skinRanges
  label: string
  unit: string
}[] = [
  { key: 'radiusPx', label: '圆角半径', unit: 'px' },
  { key: 'surfaceOpacity', label: '卡片不透明度', unit: '%' },
  { key: 'cardBlurPx', label: '卡片模糊', unit: 'px' },
  { key: 'wallpaperBlurPx', label: '背景模糊', unit: 'px' },
  { key: 'wallpaperDim', label: '背景遮罩', unit: '%' },
]

export function SkinSettings() {
  const { skin, wallpaperUrl, update, applyPreset, setWallpaper, clearWallpaper } = useSkin()
  const toast = useToast()
  const [uploading, setUploading] = createSignal(false)
  const upload = async (event: Event & { currentTarget: HTMLInputElement }) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > 25 * 1024 * 1024) {
      toast('warning', '请选择 25MB 以内的图片')
      return
    }
    setUploading(true)
    try {
      await setWallpaper(file)
      toast('success', '本地背景壁纸已保存')
    } catch {
      toast('danger', '保存背景壁纸失败')
    } finally {
      setUploading(false)
    }
  }
  return (
    <Section title="外观与皮肤工作室" description="自定义全局皮肤、强调色、卡片材质与本地背景" class="lg:col-span-3">
      <Card class="h-full">
        <CardContent class="space-y-5 p-5">
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <For each={skinPresets}>
              {preset => (
                <button
                  type="button"
                  aria-pressed={skin().presetId === preset.config.presetId ? 'true' : 'false'}
                  onClick={() => applyPreset(preset.config)}
                  class="rounded-lg border border-separator p-3 text-left text-sm hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 aria-pressed:border-accent"
                >
                  <span
                    class="mr-2 inline-block size-3 rounded-full"
                    style={{ 'background-color': preset.config.accentHex }}
                  />
                  {preset.name}
                </button>
              )}
            </For>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="flex items-center justify-between gap-2 text-sm">
              强调色
              <input
                type="color"
                value={skin().accentHex}
                onInput={event => update({ accentHex: event.currentTarget.value })}
              />
            </label>
            <label class="flex items-center justify-between gap-2 text-sm">
              卡片描边
              <Select
                class="w-auto"
                options={borderStyleOptions}
                value={skin().borderStyle}
                onValueChange={value => update({ borderStyle: value as SkinConfig['borderStyle'] })}
              />
            </label>
            <label class="flex items-center justify-between gap-2 text-sm">
              背景
              <Select
                class="w-auto"
                options={backdropOptions.filter(option => option.value !== 'wallpaper' || wallpaperUrl())}
                value={skin().backdropType}
                onValueChange={value => update({ backdropType: value as SkinConfig['backdropType'] })}
              />
            </label>
            <div class="flex flex-wrap items-center gap-3">
              <label class="cursor-pointer rounded-md border border-separator bg-surface px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-accent/40">
                {uploading() ? '导入中…' : '导入本地壁纸'}
                <input
                  class="sr-only"
                  type="file"
                  accept="image/*"
                  disabled={uploading()}
                  onChange={event => void upload(event)}
                />
              </label>
              <Show when={wallpaperUrl()}>
                <Button
                  variant="ghost"
                  onClick={() =>
                    void clearWallpaper()
                      .then(() => toast('info', '已移除本地壁纸'))
                      .catch(() => toast('danger', '移除壁纸失败'))
                  }
                >
                  清除壁纸
                </Button>
              </Show>
            </div>
            <For each={sliders}>
              {slider => (
                <label class="space-y-1 text-sm">
                  <span class="flex justify-between">
                    <span>{slider.label}</span>
                    <span>
                      {skin()[slider.key]}
                      {slider.unit}
                    </span>
                  </span>
                  <input
                    class="w-full accent-accent"
                    type="range"
                    min={skinRanges[slider.key].min}
                    max={skinRanges[slider.key].max}
                    value={skin()[slider.key]}
                    onInput={event => update({ [slider.key]: Number(event.currentTarget.value) })}
                  />
                </label>
              )}
            </For>
          </div>
          <Button variant="secondary" onClick={() => applyPreset(skinPresets[0]!.config)}>
            还原默认皮肤
          </Button>
        </CardContent>
      </Card>
    </Section>
  )
}
