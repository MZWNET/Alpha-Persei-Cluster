import { Check, Copy } from '@lucide/solid'
import { createSignal, For, Show } from 'solid-js'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { SearchInput } from '../../components/ui/Field'
import { logLineClass, filterLogLines } from './overviewData'

export function FullLogsDialog(props: { open: boolean; onClose: () => void; isOnline: boolean; allLogs: string[] }) {
  const [logSearchQuery, setLogSearchQuery] = createSignal('')
  const [copied, setCopied] = createSignal(false)

  const filteredAllLogs = () => filterLogLines(props.allLogs, logSearchQuery())

  const handleCopyLogs = () => {
    const content = filteredAllLogs().join('\n')
    void navigator.clipboard.writeText(content).then(() => {
      setCopied(true)
      setTimeout(setCopied, 2000, false)
    })
  }

  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title="本次运行全量输出流日志"
      size="xl"
      footer={
        <Button size="sm" variant="secondary" onClick={props.onClose}>
          关闭
        </Button>
      }
    >
      <div class="flex flex-col gap-3">
        <div class="text-xs font-mono text-muted">
          共计 {filteredAllLogs().length} 条记录 · 包含网络握手、协议编解码与操作调度
        </div>
        <div class="flex items-center gap-2">
          <SearchInput
            value={logSearchQuery()}
            onValueChange={setLogSearchQuery}
            placeholder="输入关键词过滤（如 CS_、ERROR、login、account）..."
            class="w-full shrink-0"
          />
          <Button size="sm" variant="secondary" class="shrink-0 gap-1 text-xs" onClick={handleCopyLogs}>
            <Show when={copied()} fallback={<Copy class="size-3.5" />}>
              <Check class="size-3.5" />
            </Show>
            {copied() ? '已复制' : '复制全量日志'}
          </Button>
        </div>
        <div class="cp-scroll flex min-h-[300px] flex-1 flex-col space-y-1 overflow-y-auto rounded-xl border border-separator/60 bg-surface-secondary/70 p-3 font-mono text-xs text-foreground select-text">
          <Show
            when={props.isOnline}
            fallback={
              <div class="m-auto flex flex-col items-center justify-center gap-1.5 text-xs text-muted">
                <span class="font-mono font-medium text-foreground/80">server未启动</span>
                <span class="text-[11px] text-muted">后台未检测到服务端运行进程</span>
              </div>
            }
          >
            <Show
              when={filteredAllLogs().length > 0}
              fallback={
                <div class="m-auto flex items-center justify-center text-xs text-muted">未找到匹配的日志条目</div>
              }
            >
              <For each={filteredAllLogs()}>
                {(line, index) => (
                  <div class="flex items-start gap-2.5 rounded px-1 py-0.5 hover:bg-surface/70">
                    <span class="w-9 shrink-0 text-end font-mono text-[10px] text-muted select-none">
                      {index() + 1}
                    </span>
                    <span class={`break-all ${logLineClass(line, false)}`}>{line}</span>
                  </div>
                )}
              </For>
            </Show>
          </Show>
        </div>
      </div>
    </Dialog>
  )
}
