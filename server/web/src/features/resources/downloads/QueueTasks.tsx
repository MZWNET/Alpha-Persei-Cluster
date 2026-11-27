import type { DownloadQueueData, DownloadTask, VoiceLanguage } from '../../../api/resources'
import { ArrowDown, ArrowUp, Pause, Play, Trash2, X } from '@lucide/solid'
import { For } from 'solid-js'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Progress } from '../../../components/ui/Progress'
import { platformNames } from '../manifests/platformMeta'

const terminal = new Set(['completed', 'warnings', 'failed', 'cancelled'])
const states: Record<string, string> = {
  queued: '排队中',
  waiting_passive: '等待客户端下载结束',
  indexing: '建立索引',
  ready: '等待确认下载',
  downloading: '下载中',
  paused: '已暂停',
  cancelled: '已取消',
  completed: '已完成',
  warnings: '完成 · 有未解析引用',
  failed: '有失败项',
}
const scopes: Record<string, string> = { required: '必须', extended: '扩展', all: '全部' }
const voiceNames: Record<VoiceLanguage, string> = { zh: '中文', ja: '日语' }
function size(value = 0) {
  return value >= 1024 ** 3
    ? `${(value / 1024 ** 3).toFixed(2)} GiB`
    : value >= 1024 ** 2
      ? `${(value / 1024 ** 2).toFixed(1)} MiB`
      : `${(value / 1024).toFixed(1)} KiB`
}

export function QueueTasks(props: {
  queue: DownloadQueueData | null
  history: boolean
  busy: boolean
  online: boolean
  onHistoryChange: (history: boolean) => void
  onOperate: (action: string, id?: string) => void
  onReport: (id: string) => void
  onUseManifest: (task: DownloadTask) => void
}) {
  const shown = () => (props.queue?.tasks || []).filter(t => terminal.has(t.state) === props.history)
  const paused = () => props.queue?.paused

  return (
    <Card class="mt-4 space-y-4 p-5">
      <div class="flex justify-between border-t-0 pt-0">
        <p class="text-sm font-medium">{props.history ? '任务记录' : '下载队列'}</p>
        <Button size="sm" variant="ghost" onClick={() => props.onHistoryChange(!props.history)}>
          {props.history ? '返回队列' : '已完成 / 失败记录'}
        </Button>
      </div>
      <For each={shown()}>
        {task => (
          <div class="space-y-3 border-t border-separator pt-4">
            <div class="flex flex-wrap justify-between gap-2">
              <div class="min-w-0 flex-1">
                <p class="break-all text-sm font-medium">{task.label}</p>
                <p class="mt-1 text-xs text-muted">
                  {platformNames[task.platform]} ·{' '}
                  {task.kind === 'manifest'
                    ? '清单'
                    : `${task.kind === 'voice' ? '仅语音' : '资产'} · ${scopes[task.scope]}`}
                  {task.voice_languages?.length
                    ? ` · ${task.voice_languages.map(lang => voiceNames[lang]).join('、')}`
                    : ''}{' '}
                  · {task.id.slice(0, 8)}
                  {task.group_id ? ` · 执行组 ${task.group_id.slice(0, 6)}` : ''}
                </p>
              </div>
              <Badge tone={task.state === 'failed' ? 'danger' : task.state === 'warnings' ? 'warning' : 'default'}>
                {states[task.state] || task.state}
              </Badge>
            </div>
            <div class="space-y-1">
              <div class="flex justify-between text-xs text-muted">
                <span>{task.progress_percent.toFixed(1)}%</span>
                <span>
                  {size(task.speed_bps)} /s · 实际接收 {size(task.wire_bytes)}
                </span>
              </div>
              <Progress aria-label={`${task.label}下载进度`} value={task.progress_percent} />
            </div>
            <div class="flex flex-wrap justify-between gap-2 text-xs text-muted">
              <span>
                完成 {(task.stats.cached_files || 0) + (task.stats.done_files || 0)} /{' '}
                {task.stats.total_files ?? '待分析'} · 缓存 {task.stats.cached_files || 0} · 待下载{' '}
                {size(task.stats.needed_bytes)}
              </span>
            </div>
            <p class="text-xs text-muted">{paused() && task.state === 'queued' ? '等待全局队列继续' : task.message}</p>
            {task.stats.output_dir && (
              <p class="break-all text-xs text-muted">
                目标目录 {task.stats.output_dir} · 可用 {size(task.stats.free_bytes)}
              </p>
            )}
            {Boolean(task.stats.unresolved_count) && (
              <p class="text-xs text-warning">{task.stats.unresolved_count} 个分组引用缺少下载规格，已单独记录。</p>
            )}
            {Boolean(task.stats.failed_files) && (
              <p class="text-xs text-danger">
                {task.stats.failed_files} 个对象失败。{task.stats.failures?.[0]?.error}
              </p>
            )}
            <div class="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => props.onReport(task.id)}>
                下载报告
              </Button>
              {task.state === 'queued' && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={props.busy}
                    aria-label="任务上移"
                    onClick={() => props.onOperate('up', task.id)}
                  >
                    <ArrowUp class="size-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={props.busy}
                    aria-label="任务下移"
                    onClick={() => props.onOperate('down', task.id)}
                  >
                    <ArrowDown class="size-4" />
                  </Button>
                </>
              )}
              {['ready', 'paused'].includes(task.state) && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={props.busy}
                  onClick={() => props.onOperate(task.state === 'ready' ? 'start' : 'resume', task.id)}
                >
                  <Play class="size-3.5" />
                  {task.state === 'ready' ? '开始下载' : '继续'}
                </Button>
              )}
              {!terminal.has(task.state) && !['ready', 'paused'].includes(task.state) && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={props.busy}
                  onClick={() => props.onOperate('pause', task.id)}
                >
                  <Pause class="size-3.5" />
                  暂停
                </Button>
              )}
              {!terminal.has(task.state) && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={props.busy}
                  onClick={() => props.onOperate('cancel', task.id)}
                >
                  <X class="size-3.5" />
                  取消
                </Button>
              )}
              {task.state === 'failed' && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={props.busy}
                  onClick={() => props.onOperate('retry', task.id)}
                >
                  重试失败项
                </Button>
              )}
              {task.kind === 'manifest' && task.state === 'completed' && (
                <Button size="sm" variant="primary" onClick={() => props.onUseManifest(task)}>
                  用此清单配置下载
                </Button>
              )}
              {terminal.has(task.state) && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={props.busy}
                  onClick={() => props.onOperate('remove', task.id)}
                >
                  <Trash2 class="size-3.5" />
                  移除记录
                </Button>
              )}
            </div>
          </div>
        )}
      </For>
      {!props.queue?.tasks.some(t => terminal.has(t.state) === props.history) && (
        <p class="py-5 text-center text-sm text-muted">{props.history ? '暂无任务记录' : '队列为空'}</p>
      )}
    </Card>
  )
}
