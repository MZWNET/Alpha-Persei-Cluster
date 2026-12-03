import type { SaveEntry } from '../../api/saves'
import { Pencil, Trash2 } from '@lucide/solid'
import { For } from 'solid-js'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'

export function SaveCatalog(props: {
  saves: SaveEntry[]
  selectedSave: string
  busy: boolean
  deleting: boolean
  catalogLoading: boolean
  onSelect: (filename: string) => void
  onRequestDelete: (save: SaveEntry) => void
  onRequestRename: (save: SaveEntry) => void
  class?: string
}) {
  return (
    <div class={cn('grid gap-3 lg:grid-cols-2', props.class)}>
      <For each={props.saves}>
        {save => {
          const selected = () => props.selectedSave === save.filename
          const protectedSave = () => save.filename.toLowerCase() === 'account.db'
          return (
            <Card class={cn('p-4', selected() && 'ring-2 ring-accent')}>
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="min-w-0">
                  <h3 class="break-all font-semibold text-foreground">{save.name}</h3>
                  <p class="text-sm text-muted">
                    {save.nick} · Lv.{save.level} · UID {save.uid}
                  </p>
                  <p class="text-xs text-muted">
                    {protectedSave() ? '默认主存档 · ' : ''}
                    {save.mounted ? '游戏当前挂载 · ' : ''}
                    {save.port ? `网关 ${save.port}` : '等待选区扫描登记'}
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <Button disabled={selected()} onClick={() => props.onSelect(save.filename)}>
                    {selected() ? '管理中' : '管理此存档'}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={protectedSave() || save.mounted || props.busy || props.deleting || props.catalogLoading}
                    aria-label={`重命名存档 ${save.name}`}
                    onClick={() => props.onRequestRename(save)}
                  >
                    <Pencil class="size-4" />
                    重命名
                  </Button>
                  <Button
                    variant="ghost"
                    class="text-danger hover:bg-danger-soft hover:text-danger-soft-foreground"
                    disabled={protectedSave() || save.mounted || props.busy || props.deleting || props.catalogLoading}
                    aria-label={`删除存档 ${save.name}`}
                    onClick={() => props.onRequestDelete(save)}
                  >
                    <Trash2 class="size-4" />
                    删除
                  </Button>
                </div>
              </div>
            </Card>
          )
        }}
      </For>
    </div>
  )
}
