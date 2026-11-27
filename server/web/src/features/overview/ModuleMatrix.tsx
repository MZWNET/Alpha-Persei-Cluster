import type { OverviewStatusData } from '../../api/overview'
import { For } from 'solid-js'
import { Section } from '../../components/layout/Section'
import { StatusDot } from '../../components/layout/StatusDot'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { getModules } from './overviewData'

export function ModuleMatrix(props: { status: OverviewStatusData | null; isOnline: boolean }) {
  const modules = () => getModules(props.status, props.isOnline)

  return (
    <Section
      title="服务模块运行挂载状态"
      description="V5 离线单机核心子系统与领域服务挂载矩阵"
      class="lg:col-span-3"
      actions={
        <Badge tone={props.isOnline ? 'success' : 'accent'}>
          {props.isOnline ? `全量挂载 (${modules().length} 个服务)` : '未启动'}
        </Badge>
      }
    >
      <Card class="h-full p-5">
        <div class="max-h-[390px] overflow-y-auto pr-1 cp-scroll">
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <For each={modules()}>
              {mod => (
                <div class="flex items-center justify-between rounded-xl border border-separator/60 bg-surface-secondary/40 p-2.5 transition-colors hover:bg-surface-secondary/80">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <StatusDot tone={mod.tone} pulse={props.isOnline && mod.tone === 'success'} />
                    <div class="min-w-0">
                      <div class="truncate font-mono text-xs font-semibold text-foreground">{mod.name}</div>
                      <div class="mt-0.5 truncate text-[11px] text-muted">{mod.code}</div>
                    </div>
                  </div>
                  <Badge tone={mod.tone} class="ml-2 shrink-0">
                    {mod.status}
                  </Badge>
                </div>
              )}
            </For>
          </div>
        </div>
      </Card>
    </Section>
  )
}
