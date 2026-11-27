import type { CycleCardData, CycleKind, CycleRow } from '../../api/account'
import { RefreshCw, RotateCcw } from '@lucide/solid'
import { For, Show, createEffect, createSignal } from 'solid-js'
import { fetchCycles, resetCycle } from '../../api/account'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card'
import { Dialog } from '../../components/ui/Dialog'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { cycleKinds, cycleLabels, cycleStateLabels, formatCycleResetDate } from './cycleData'

const rowHeight = 34
const visibleRows = 6

function CycleRows(props: { rows: CycleRow[] }) {
  const [scrollTop, setScrollTop] = createSignal(0)
  const start = () =>
    Math.min(Math.max(0, Math.floor(scrollTop() / rowHeight) - 2), Math.max(0, props.rows.length - visibleRows))
  const slice = () => props.rows.slice(start(), start() + visibleRows + 5)

  return (
    <div
      class="cp-scroll overflow-y-auto overscroll-contain"
      onScroll={e => setScrollTop(e.currentTarget.scrollTop)}
      style={{ height: `${rowHeight * visibleRows}px` }}
      tabindex="0"
      aria-label="任务与奖励进度"
    >
      <div role="list" class="relative" style={{ height: `${rowHeight * props.rows.length}px` }}>
        <For each={slice()}>
          {(row, i) => {
            const index = () => start() + i()
            return (
              <div
                role="listitem"
                aria-setsize={props.rows.length}
                aria-posinset={index() + 1}
                class="absolute inset-x-0 flex items-center gap-2 border-b border-separator/60 pr-2 text-xs"
                style={{ top: `${index() * rowHeight}px`, height: `${rowHeight}px` }}
              >
                <span title={row.label} class="min-w-0 flex-1 truncate">
                  {row.label}
                </span>
                <span class="shrink-0 tabular-nums text-muted">
                  {row.current.toLocaleString()}
                  {row.target === null ? '' : ` / ${row.target.toLocaleString()}`}
                </span>
                <Show when={row.status !== 'progress'}>
                  <Badge tone={row.status === 'claimed' ? 'success' : row.status === 'ready' ? 'accent' : 'default'}>
                    {cycleStateLabels[row.status]}
                  </Badge>
                </Show>
              </div>
            )
          }}
        </For>
      </div>
    </div>
  )
}

export default function CycleCards(props: { uid: number }) {
  const [cards, setCards] = createSignal<Partial<Record<CycleKind, CycleCardData>>>({})
  const [loading, setLoading] = createSignal(true)
  const [busy, setBusy] = createSignal<CycleKind | null>(null)
  const [confirm, setConfirm] = createSignal<CycleCardData | null>(null)
  const [error, setError] = createSignal('')
  const [feedback, setFeedback] = createSignal('')

  createEffect(
    () => props.uid,
    uid => {
      const controller = new AbortController()
      setCards({})
      setError('')
      setFeedback('')
      setConfirm(null)
      if (!uid) {
        setLoading(false)
        return
      }
      fetchCycles(uid, undefined, controller.signal)
        .then(({ data }) => {
          if (controller.signal.aborted) return
          setCards(Object.fromEntries(data.map(card => [card.kind, card])))
        })
        .catch((cause: Error) => {
          if (!controller.signal.aborted) setError(cause.message)
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
      return () => controller.abort()
    },
  )

  const update = async (kind: CycleKind, card?: CycleCardData) => {
    setBusy(kind)
    setError('')
    setFeedback('')
    try {
      const next = card
        ? (await resetCycle(props.uid, kind, card.token)).data
        : (await fetchCycles(props.uid, kind)).data[0]
      setCards(previous => ({ ...previous, [kind]: next }))
      if (card) setFeedback(`${cycleLabels[kind]}已重置，下次自动刷新时间照旧。`)
    } catch (cause) {
      setError(`${cycleLabels[kind]}：${errorMessage(cause)}`)
    } finally {
      setBusy(null)
      setConfirm(null)
    }
  }

  return (
    <Section title="任务与挑战周期">
      <Show when={error()}>
        <p role="alert" class="mb-3 text-sm text-danger">
          {error()}
        </p>
      </Show>
      <Show when={feedback()}>
        <p role="status" class="mb-3 text-sm text-success">
          {feedback()}
        </p>
      </Show>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <For each={cycleKinds}>
          {kind => {
            const card = () => cards()[kind]
            return (
              <Card class="min-w-0 p-4">
                <CardHeader class="flex-row items-center justify-between gap-2 p-0">
                  <CardTitle class="text-sm">{cycleLabels[kind]}</CardTitle>
                  <IconButton
                    label={`刷新${cycleLabels[kind]}进度`}
                    variant="ghost"
                    disabled={!props.uid || loading() || !!busy()}
                    onClick={() => void update(kind)}
                  >
                    <RefreshCw class={cn('size-4', busy() === kind && !confirm() && 'animate-spin')} />
                  </IconButton>
                </CardHeader>
                <CardContent class="px-0 py-2">
                  <Show
                    when={card()?.rows.length}
                    fallback={
                      <div
                        class="grid place-items-center text-xs text-muted"
                        style={{ height: `${rowHeight * visibleRows}px` }}
                      >
                        {loading() ? '正在读取' : card()?.error || (card() ? '本期没有进度条目' : '进度暂不可用')}
                      </div>
                    }
                  >
                    <CycleRows rows={card()!.rows} />
                  </Show>
                </CardContent>
                <div class="flex flex-wrap items-center justify-between gap-2 border-t border-separator/70 px-0 pb-0 pt-3">
                  <span class="text-xs text-muted">
                    {card()?.reset_at ? `下次自动刷新 ${formatCycleResetDate(card()!.reset_at)}` : '刷新时间未知'}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!card()?.token || !!busy()}
                    onClick={() => {
                      if (card()) setConfirm(card()!)
                    }}
                  >
                    <RotateCcw class="size-3.5" /> 重置本期
                  </Button>
                </div>
              </Card>
            )
          }}
        </For>
      </div>
      <Dialog
        open={!!confirm()}
        onClose={() => {
          if (!busy()) setConfirm(null)
        }}
        title={`重置${confirm() ? cycleLabels[confirm()!.kind] : ''}本期进度`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" disabled={!!busy()} onClick={() => setConfirm(null)}>
              取消
            </Button>
            <Button
              variant="danger"
              disabled={!!busy()}
              onClick={() => confirm() && void update(confirm()!.kind, confirm()!)}
            >
              {busy() ? '正在重置' : '确认重置'}
            </Button>
          </>
        }
      >
        清空所选存档的本期进度和对应领奖记录。请先退出游戏账号。
      </Dialog>
    </Section>
  )
}
