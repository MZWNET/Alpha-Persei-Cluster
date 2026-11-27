import { Show } from 'solid-js'
import { resolveAssetUrl } from '../../api/client'
import { Badge } from '../../components/ui/Badge'
import { Dialog } from '../../components/ui/Dialog'

export interface ServantPreview {
  name: string
  portrait: string
  star?: number
  desc?: string
  race_name?: string
}

export function ServantPreviewDialog(props: { preview: ServantPreview | null; onClose: () => void }) {
  // 原生 <dialog> 已处理 ESC 关闭（onClose 回调同步状态）
  return (
    <Dialog open={props.preview !== null} onClose={props.onClose} size="lg">
      <Show when={props.preview}>
        {preview => (
          <div class="flex flex-col items-center gap-4">
            <div class="flex w-full items-center justify-between">
              <div class="flex items-center gap-2.5">
                <div class="flex items-center gap-2">
                  <h3 class="text-base font-bold text-foreground">{preview().name}</h3>
                  <Badge tone="warning" class="h-5 font-bold text-[10px]">
                    5星专属
                  </Badge>
                </div>
                <span class="text-[11px] text-muted">
                  {preview().race_name ? `${preview().race_name}神系` : '武装钥从'} · 全身高精立绘鉴赏
                </span>
              </div>
            </div>
            <img
              src={resolveAssetUrl(preview().portrait)}
              alt={preview().name}
              class="max-h-[420px] w-auto max-w-full select-none object-contain drop-shadow-md"
            />
            <Show when={preview().desc}>
              <div class="w-full rounded-xl border border-separator/40 bg-surface-secondary/50 px-4 py-2.5 text-center shadow-inner">
                <p class="text-xs italic leading-relaxed text-muted/90">"{preview().desc}"</p>
              </div>
            </Show>
          </div>
        )}
      </Show>
    </Dialog>
  )
}
