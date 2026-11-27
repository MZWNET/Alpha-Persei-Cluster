import { ArrowDown, Maximize2, Trash2 } from '@lucide/solid'
import { createSignal, onSettled, Show, For, createEffect } from 'solid-js'
import { fetchOverviewLogs } from '../../api/overview'
import { Section } from '../../components/layout/Section'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Checkbox'
import { FullLogsDialog } from './FullLogsDialog'
import { logLineClass } from './overviewData'

export function LogTerminal(props: { isOnline: boolean }) {
  const [logs, setLogs] = createSignal<string[]>([])
  const [autoScroll, setAutoScroll] = createSignal(true)
  const [hasNewLogsBelow, setHasNewLogsBelow] = createSignal(false)
  const [isDialogOpen, setIsDialogOpen] = createSignal(false)
  const [allLogs, setAllLogs] = createSignal<string[]>([])

  let terminalRef: HTMLDivElement | undefined
  let logOffset = 0
  let serverStartTime = 0
  let isUserAtBottom = true

  const handleTerminalScroll = () => {
    if (!terminalRef) return
    const { scrollTop, scrollHeight, clientHeight } = terminalRef
    isUserAtBottom = scrollHeight - scrollTop - clientHeight < 35
    if (isUserAtBottom) setHasNewLogsBelow(false)
  }

  const scrollToBottom = () => {
    if (terminalRef) {
      terminalRef.scrollTo({ top: terminalRef.scrollHeight, behavior: 'smooth' })
      isUserAtBottom = true
      setHasNewLogsBelow(false)
    }
  }

  const handleAutoScrollToggle = (checked: boolean) => {
    setAutoScroll(checked)
    if (checked) scrollToBottom()
  }

  const handleClearTerminal = () => {
    setLogs([])
    setHasNewLogsBelow(false)
  }

  const handleOpenAllLogs = async () => {
    setIsDialogOpen(true)
    if (!props.isOnline) {
      setAllLogs([])
      return
    }
    try {
      const res = await fetchOverviewLogs(1000)
      if (res?.data?.logs) {
        setAllLogs(res.data.logs)
      }
    } catch {
      setAllLogs(logs())
    }
  }

  const loadLogs = async () => {
    try {
      const isFirst = logOffset === 0
      // 首次加载获取最近 80 条；后续仅按游标增量拉取新日志
      const res = isFirst ? await fetchOverviewLogs(80) : await fetchOverviewLogs(200, logOffset)
      if (!res?.data) return

      const { logs: newLines, total, server_start_time } = res.data

      // 服务端重启检测：若启动时间变化，重置缓冲
      if (server_start_time && serverStartTime !== 0 && server_start_time !== serverStartTime) {
        serverStartTime = server_start_time
        setLogs(newLines || [])
        logOffset = total || (newLines?.length ?? 0)
        return
      }
      if (server_start_time) {
        serverStartTime = server_start_time
      }

      if (isFirst) {
        setLogs(newLines || [])
        logOffset = total || (newLines?.length ?? 0)
      } else if (newLines && newLines.length > 0) {
        // 增量追加至现有缓冲区，保留最多 1500 条
        setLogs(prev => {
          const merged = [...prev, ...newLines]
          return merged.length > 1500 ? merged.slice(-1500) : merged
        })
        logOffset = total || logOffset + newLines.length
      }
    } catch {
      // 静默处理网络异常
    }
  }

  onSettled(() => {
    const timer = window.setInterval(() => {
      if (props.isOnline) void loadLogs()
    }, 2500)
    return () => window.clearInterval(timer)
  })

  createEffect(
    () => props.isOnline,
    online => {
      setLogs([])
      logOffset = 0
      if (online) void loadLogs()
    },
  )

  // 日志更新时：吸底跟随或翻阅时展示新日志气泡
  createEffect(
    () => logs().length,
    () => {
      if (!terminalRef) return
      if (autoScroll() && isUserAtBottom) {
        terminalRef.scrollTop = terminalRef.scrollHeight
      } else if (!isUserAtBottom && logs().length > 0) {
        setHasNewLogsBelow(true)
      }
    },
  )

  return (
    <Section
      title="服务端实时输出流"
      description="本次运行的实时 stdout 与 CS-SC 协议交互流水"
      class="lg:col-span-3"
      actions={
        <div class="flex items-center gap-2">
          <div class="hidden items-center gap-1.5 sm:flex">
            <span class="text-xs text-muted">自动跟随</span>
            <Switch checked={autoScroll()} onCheckedChange={handleAutoScrollToggle} label="自动跟随" />
          </div>
          <IconButton label="清屏" variant="ghost" size="sm" onClick={handleClearTerminal}>
            <Trash2 class="size-3.5" />
          </IconButton>
          <Button size="sm" variant="secondary" class="gap-1 text-xs" onClick={() => void handleOpenAllLogs()}>
            <Maximize2 class="size-3.5" />
            查看全部
          </Button>
        </div>
      }
    >
      <Card class="relative h-full p-4">
        <div
          ref={terminalRef}
          onScroll={handleTerminalScroll}
          class="flex h-[280px] flex-col space-y-1 overflow-y-auto rounded-xl border border-separator/50 bg-surface-secondary/70 p-3 font-mono text-xs text-foreground select-text"
        >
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
              when={logs().length > 0}
              fallback={
                <div class="m-auto flex items-center justify-center text-xs text-muted">控制台输出流暂无新数据</div>
              }
            >
              <For each={logs()}>
                {(logLine, index) => (
                  <div class="flex items-start gap-2 rounded px-1 leading-relaxed hover:bg-surface/60">
                    <span class="w-7 shrink-0 text-end font-mono text-[10px] text-muted select-none">
                      {index() + 1}
                    </span>
                    <span class={`break-all ${logLineClass(logLine, true)}`}>{logLine}</span>
                  </div>
                )}
              </For>
            </Show>
          </Show>
        </div>

        <Show when={hasNewLogsBelow()}>
          <button
            type="button"
            onClick={scrollToBottom}
            class="absolute right-6 bottom-6 z-10 flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/40 bg-accent px-3 py-1 text-xs font-medium text-accent-foreground shadow-lg transition-all animate-bounce hover:brightness-110 active:scale-95"
          >
            <span>有新日志输出</span>
            <ArrowDown class="size-3.5" />
          </button>
        </Show>
      </Card>

      <FullLogsDialog
        open={isDialogOpen()}
        onClose={() => setIsDialogOpen(false)}
        isOnline={props.isOnline}
        allLogs={allLogs()}
      />
    </Section>
  )
}
