import type { SaveEntry } from '../../api/saves'
import { Show } from 'solid-js'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field, Input } from '../../components/ui/Field'
import { SAVE_NAME_MAX_CHARS, saveNameLength, saveRenameError } from '../../lib/saveForm'

export interface SavePreviewData {
  level: number
  nick?: string
  total_exp: number
  cleared_stages_count: number
  first_clear_rewards: [string, number][]
  support_mail_count: number
  [key: string]: unknown
}

export function SavePreview(props: { preview: SavePreviewData | null; class?: string }) {
  return (
    <Show when={props.preview}>
      {preview => (
        <p class={`text-sm ${props.class ?? ''}`}>
          预览：Lv.{preview().level}，累计经验 {preview().total_exp}，预通关 {preview().cleared_stages_count}{' '}
          关，首通奖励 {preview().first_clear_rewards.length} 类，助力邮件 {preview().support_mail_count} 封。
        </p>
      )}
    </Show>
  )
}

export function DeleteSaveDialog(props: {
  removing: SaveEntry | null
  deleting: boolean
  deleteError: string
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog
      open={props.removing !== null}
      onClose={() => {
        if (!props.deleting) props.onClose()
      }}
      title="删除存档"
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={props.deleting} onClick={() => props.onClose()}>
            取消
          </Button>
          <Button variant="danger" disabled={props.deleting} onClick={() => props.onConfirm()}>
            {props.deleting ? '正在回收…' : '确认删除'}
          </Button>
        </>
      }
    >
      <div class="space-y-3">
        <p class="break-all font-medium">
          {props.removing?.filename} · UID {props.removing?.uid}
        </p>
        <p class="text-sm text-muted">服务器会先备份存档，再移入回收区。完成后，此存档会从面板和游戏选区列表中移除。</p>
        <Show when={props.deleteError}>
          <p role="alert" class="text-sm text-danger">
            {props.deleteError}
          </p>
        </Show>
      </div>
    </Dialog>
  )
}

export function RenameSaveDialog(props: {
  renaming: SaveEntry | null
  draft: string
  busy: boolean
  renameError: string
  onDraftChange: (value: string) => void
  onClose: () => void
  onConfirm: (stem: string) => void
}) {
  const stem = () => props.draft.trim().replace(/\.db$/i, '').trim()
  const validationError = () => (props.renaming ? saveRenameError(props.renaming.name, stem()) : '')
  const confirm = () => {
    if (!props.busy && !validationError()) props.onConfirm(stem())
  }
  return (
    <Dialog
      open={props.renaming !== null}
      onClose={() => {
        if (!props.busy) props.onClose()
      }}
      title="重命名存档"
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={props.busy} onClick={() => props.onClose()}>
            取消
          </Button>
          <Button disabled={props.busy || !!validationError()} onClick={confirm}>
            {props.busy ? '正在重命名…' : '确认重命名'}
          </Button>
        </>
      }
    >
      <div class="space-y-3">
        <p class="break-all text-xs text-muted">
          当前文件：{props.renaming?.filename} · UID {props.renaming?.uid}
        </p>
        <Field
          label="新存档名称"
          description={`${saveNameLength(stem())}/${SAVE_NAME_MAX_CHARS} 字符，保留 .db 后缀与游戏选区槽位`}
          error={stem() === props.renaming?.name ? '' : validationError()}
        >
          <Input
            autofocus
            value={props.draft}
            disabled={props.busy}
            placeholder="输入新的存档名称（不含 .db 后缀）"
            onInput={event => props.onDraftChange(event.currentTarget.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                confirm()
              }
            }}
          />
        </Field>
        <Show when={props.renameError}>
          <p role="alert" class="text-sm text-danger">
            {props.renameError}
          </p>
        </Show>
      </div>
    </Dialog>
  )
}
