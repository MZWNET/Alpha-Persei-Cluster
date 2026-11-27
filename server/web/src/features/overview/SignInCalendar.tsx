import type { OverviewStatusData } from '../../api/overview'
import { Sparkles, UserCheck, AlertCircle, CheckCircle2 } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'
import { buildMonthGrid, getSignCalendar, getSignProgress } from './overviewData'

const milestones = [
  { days: 7, label: '7天' },
  { days: 14, label: '14天' },
  { days: 21, label: '21天' },
  { days: 28, label: '全勤' },
]

const weekHeadLabels = ['日', '一', '二', '三', '四', '五', '六']

export function SignInCalendar(props: { status: OverviewStatusData | null }) {
  const data = () => getSignCalendar(props.status)
  const progress = () => getSignProgress(data())

  return (
    <Section
      title="本月签到日历"
      description="当月累计签到与里程碑奖励"
      class="lg:col-span-2"
      actions={
        <Badge tone={data().isSignedToday ? 'success' : 'warning'}>
          {data().isSignedToday ? '今日已签' : '今日待签'}
        </Badge>
      }
    >
      <Card class="flex h-full flex-col justify-between gap-3 p-4">
        <div class="flex w-full justify-center">
          <div class="w-full max-w-[340px]" aria-label="本月签到日历" role="grid">
            <div class="grid grid-cols-7 text-center font-mono text-[11px] text-muted select-none">
              <For each={weekHeadLabels}>{label => <div class="py-1">{label}</div>}</For>
            </div>
            <div class="grid w-full grid-cols-7">
              <For each={buildMonthGrid(data())}>
                {week => (
                  <For each={week}>
                    {cell => (
                      <div
                        class={cn(
                          'relative m-0.5 flex h-8 items-center justify-center rounded-lg font-mono text-xs',
                          cell.isOutsideMonth
                            ? 'text-muted/30 select-none'
                            : cell.isToday
                              ? 'font-bold ring-1.5 ring-accent bg-accent/15 text-accent shadow-xs'
                              : cell.isSigned
                                ? 'font-semibold text-accent'
                                : 'text-foreground/85 hover:bg-surface-secondary/40',
                        )}
                      >
                        <Show when={!cell.isOutsideMonth}>
                          <span>{cell.day}</span>
                          <Show when={cell.isSigned}>
                            <span
                              class={cn(
                                'absolute bottom-1 size-1 rounded-full',
                                cell.isToday ? 'bg-accent' : 'bg-accent/80',
                              )}
                            />
                          </Show>
                        </Show>
                      </div>
                    )}
                  </For>
                )}
              </For>
            </div>
          </div>
        </div>

        <hr class="my-1 border-separator opacity-50" />

        <div class="space-y-2 px-1">
          <div class="flex items-center justify-between text-xs">
            <span class="text-muted">当月签到完成度</span>
            <span class="font-mono font-medium text-foreground">
              {data().totalSigned} / {data().daysInMonth} 天 ({progress()}%)
            </span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-surface-secondary p-0.5">
            <div
              class="h-full rounded-full bg-accent shadow-xs transition-[width] duration-500"
              style={{ width: `${progress()}%` }}
            />
          </div>

          <div class="grid grid-cols-4 gap-1.5 pt-1">
            <For each={milestones}>
              {milestone => {
                const reached = data().totalSigned >= milestone.days
                return (
                  <div
                    class={cn(
                      'flex items-center justify-center gap-1 rounded-lg border py-1 font-mono text-[11px]',
                      reached
                        ? 'border-accent/30 bg-accent/15 font-medium text-accent shadow-xs'
                        : 'border-separator/40 bg-surface-secondary/50 text-muted/80',
                    )}
                  >
                    <Sparkles class={cn('size-3', reached ? 'text-accent' : 'text-muted/60')} />
                    <span>{milestone.label}</span>
                  </div>
                )
              }}
            </For>
          </div>
        </div>

        <hr class="my-1 border-separator opacity-50" />

        <div class="flex items-center justify-between gap-2 px-1 text-xs">
          <div class="flex min-w-0 items-center gap-1.5 truncate text-muted">
            <UserCheck class="size-3.5 shrink-0 text-muted/70" />
            <span>UID: {props.status?.sign_in?.uid || 10001}</span>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <Show
              when={data().isSignedToday}
              fallback={
                <span class="flex items-center gap-1 font-medium text-warning">
                  <AlertCircle class="size-3.5" />
                  <span>今日待签到</span>
                </span>
              }
            >
              <span class="flex items-center gap-1 font-medium text-success">
                <CheckCircle2 class="size-3.5" />
                <span>今日已完成签到</span>
              </span>
            </Show>
          </div>
        </div>
      </Card>
    </Section>
  )
}
