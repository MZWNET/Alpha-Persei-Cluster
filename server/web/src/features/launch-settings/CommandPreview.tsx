import type { LaunchConfigData, LaunchOptions } from '../../api/settings'
import type { LaunchShell } from '../../lib/launchCommand'
import { Copy } from '@lucide/solid'
import { Show } from 'solid-js'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import { launchOptionLabels, shells } from './LaunchForm'

export function CommandPreview(props: {
  command: string
  shell: LaunchShell
  stored: LaunchConfigData
  pending: (keyof LaunchOptions)[]
  disabled: boolean
  changed: boolean
  busy: boolean
  onShellChange: (shell: LaunchShell) => void
  onCopy: () => void
  onReload: () => void
  onSave: () => void
  onRequestRestart: () => void
  class?: string
}) {
  const supervisorLabel = () => {
    switch (props.stored.supervisor) {
      case '':
      case 'windows':
        return '启动壳托管'
      case 'systemd':
        return 'systemd 托管'
      case 'cli':
        return '命令行托管'
      default:
        return '命令行直启'
    }
  }

  return (
    <div class={props.class}>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-sm font-medium">当前运行</p>
          <p class="mt-1 break-words text-xs text-muted">
            {props.stored.active.db_path} · {props.stored.active.web_bind}:{props.stored.active.https_port} · 网关{' '}
            {props.stored.active.gw_port}
          </p>
        </div>
        <Badge tone="accent">{supervisorLabel()}</Badge>
      </div>
      <Show when={props.pending.length > 0}>
        <p class="text-xs text-muted">
          与当前运行值不同：{props.pending.map(key => launchOptionLabels[key]).join('、')}
        </p>
      </Show>
      <div class="flex flex-wrap items-end gap-2">
        <Select
          options={shells.map(([value, label]) => ({ value, label }))}
          value={props.shell}
          onValueChange={value => props.onShellChange(value as LaunchShell)}
          class="w-44"
        />
        <Button variant="secondary" disabled={!props.command} onClick={() => props.onCopy()}>
          <Copy class="size-4" />
          复制启动命令
        </Button>
      </div>
      <pre tabindex={0} class="whitespace-pre-wrap break-all rounded-xl bg-muted/10 p-3 text-xs">
        {props.command}
      </pre>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" disabled={props.busy || props.changed} onClick={() => props.onReload()}>
          刷新
        </Button>
        <div class="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={props.disabled || !props.changed} onClick={() => props.onSave()}>
            保存配置
          </Button>
          <Button
            variant="primary"
            disabled={props.disabled || !props.command || !props.stored.supervisor}
            onClick={() => props.onRequestRestart()}
          >
            保存并重启
          </Button>
        </div>
      </div>
      <Show when={!props.stored.supervisor}>
        <p class="mt-2 text-xs text-muted">用上方命令启动后即可从面板重启。</p>
      </Show>
    </div>
  )
}
