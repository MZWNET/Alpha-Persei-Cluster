import type { MetricChart } from './overviewData'
import { createMemo, createSignal, onSettled } from 'solid-js'
import { fetchOverviewMetrics } from '../../api/overview'
import { Section } from '../../components/layout/Section'
import { Card } from '../../components/ui/Card'
import { appendMetricPoint, buildMemChart, buildNetChart, initialMetricHistory } from './overviewData'

export function MetricsMonitor(props: { isOnline: boolean }) {
  const [metricHistory, setMetricHistory] = createSignal(initialMetricHistory())
  const [serverPeakMem, setServerPeakMem] = createSignal(0)

  onSettled(() => {
    const pollMetrics = async () => {
      let mem = 0
      let net = 0

      if (props.isOnline) {
        try {
          const res = await fetchOverviewMetrics()
          if (res?.data) {
            mem = Number(res.data.memory_mb) || 0
            net = Number(res.data.net_kbps) || 0
            if (res.data.peak_memory_mb) {
              setServerPeakMem(Number(res.data.peak_memory_mb))
            }
          }
        } catch {
          // 异常降级为 0，绝对杜绝 Math.random() 虚假伪造
          mem = 0
          net = 0
        }
      }

      setMetricHistory(prev => appendMetricPoint(prev, mem, net))
    }

    const interval = window.setInterval(() => void pollMetrics(), 1000)

    return () => window.clearInterval(interval)
  })

  const memData = createMemo(() => buildMemChart(metricHistory(), serverPeakMem()))
  const netData = createMemo(() => buildNetChart(metricHistory()))

  return (
    <Section
      title="服务器资源监控"
      description="Server 核心工作集物理内存 (不含面板) 与网络真实吞吐"
      class="lg:col-span-2"
    >
      <Card class="flex h-full flex-col justify-between gap-3 p-4">
        <MetricPanel
          title="Server 进程物理内存 (RSS)"
          note="Win32 工作集 · 排除面板渲染"
          dotClass="bg-accent"
          chart={memData()}
          peakLabel="历史峰值"
        />

        <hr class="border-separator opacity-40" />

        <MetricPanel title="网络吞吐监控" dotClass="bg-success" chart={netData()} peakLabel="峰值" />

        <div class="flex items-center justify-between px-1 pt-1 text-[11px] text-muted">
          <span>采样频率 1.0 Hz · 滑动窗口最近 15 秒</span>
          <span class="font-mono text-[10px]">进程工作集与网卡吞吐物理只读</span>
        </div>
      </Card>
    </Section>
  )
}

function MetricPanel(props: { title: string; note?: string; dotClass: string; chart: MetricChart; peakLabel: string }) {
  return (
    <div class="flex flex-col rounded-xl border border-separator/60 bg-surface-secondary/30 p-3">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class={`size-2 rounded-full ${props.dotClass}`} />
          <div>
            <span class="text-xs font-medium text-foreground">{props.title}</span>
            <span class="block text-[10px] text-muted">{props.note}</span>
          </div>
        </div>
        <div class="text-end">
          <div class="font-mono text-xs font-semibold tabular-nums text-foreground">{props.chart.curFormatted}</div>
          <div class="font-mono text-[10px] text-muted">
            {props.peakLabel} {props.chart.peakFormatted}
          </div>
        </div>
      </div>

      <div class="mt-2 flex items-stretch gap-2">
        <div class="flex w-12 shrink-0 flex-col justify-between py-1 text-end font-mono text-[10px] text-muted select-none">
          <span>{props.chart.topTick}</span>
          <span>{props.chart.midTick}</span>
          <span>{props.chart.bottomTick}</span>
        </div>

        <div class="relative h-[70px] flex-1 overflow-hidden rounded-lg border border-separator/40 bg-surface-secondary/50">
          <svg viewBox="0 0 300 70" class="h-full w-full overflow-visible" preserveAspectRatio="none">
            <line x1="0" y1="6" x2="300" y2="6" stroke="currentColor" stroke-opacity="0.07" stroke-dasharray="3 3" />
            <line x1="0" y1="35" x2="300" y2="35" stroke="currentColor" stroke-opacity="0.07" stroke-dasharray="3 3" />
            <line x1="0" y1="64" x2="300" y2="64" stroke="currentColor" stroke-opacity="0.07" />

            <polyline
              fill="none"
              stroke="currentColor"
              class={props.dotClass === 'bg-accent' ? 'text-accent' : 'text-success'}
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              points={props.chart.pointsStr}
            />

            <circle
              cx={props.chart.lastCoord.x}
              cy={props.chart.lastCoord.y}
              r="3.5"
              fill="currentColor"
              class={props.dotClass === 'bg-accent' ? 'text-accent' : 'text-success'}
            />
          </svg>
        </div>
      </div>
    </div>
  )
}
