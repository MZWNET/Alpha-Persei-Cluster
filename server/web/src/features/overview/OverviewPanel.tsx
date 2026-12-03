import { Clock, RefreshCw, Server, Wifi } from '@lucide/solid'
import { PageHeader } from '../../components/layout/PageHeader'
import { StatCard } from '../../components/layout/StatCard'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { useServer } from '../../state/server'
import { LogTerminal } from './LogTerminal'
import { MetricsMonitor } from './MetricsMonitor'
import { ModuleMatrix } from './ModuleMatrix'
import { getLinkDisplay, getUptimeText } from './overviewData'
import { SignInCalendar } from './SignInCalendar'

export default function OverviewPanel() {
  const server = useServer()
  const status = () => server.status()
  const isOnline = () => server.isOnline()

  const sdkLink = () => {
    if (!isOnline()) return 'unstarted'
    return status()?.sdk_link?.state || 'unknown'
  }

  const gameLink = () => {
    if (!isOnline()) return 'unstarted'
    return status()?.game_link?.state || 'unknown'
  }

  const sdkDisplay = () => getLinkDisplay(isOnline(), sdkLink())
  const gameDisplay = () => getLinkDisplay(isOnline(), gameLink())

  return (
    <div class="space-y-6">
      <PageHeader
        title="状态总览"
        description="深空之眼 V5 离线单机中枢驾驶舱 · 主数据库原子事务持久化中。"
        actions={
          <div class="flex items-center gap-2">
            <Badge tone="success">{status()?.db_name ?? '存档未上报'}</Badge>
            <Badge>{status()?.version ?? '版本未上报'}</Badge>
            <Button
              size="sm"
              variant="secondary"
              class="gap-1.5"
              disabled={server.loading()}
              onClick={() => void server.refreshStatus()}
            >
              <RefreshCw class={`size-4 ${server.loading() ? 'animate-spin' : ''}`} />
              刷新状态
            </Button>
          </div>
        }
      />

      <div class="grid auto-rows-fr gap-4 md:grid-cols-3">
        <StatCard
          label="SDK网关链路状态"
          value={sdkDisplay().text}
          icon={Wifi}
          tone={sdkDisplay().tone}
          delta={!isOnline() ? '未启动' : (status()?.sdk_link?.desc ?? '端口未上报')}
          deltaTone={sdkDisplay().tone}
          deltaNote={!isOnline() ? 'server未启动' : 'HTTPS 监听状态'}
        />

        <StatCard
          label="Game链路状态"
          value={gameDisplay().text}
          icon={Server}
          tone={gameDisplay().tone}
          delta={!isOnline() ? '未启动' : (status()?.game_link?.desc ?? '端口未上报')}
          deltaTone={gameDisplay().tone}
          deltaNote={!isOnline() ? 'server未启动' : 'TCP 主服状态'}
        />

        <StatCard
          label="运行时长"
          value={getUptimeText(status(), isOnline())}
          icon={Clock}
          tone="accent"
          delta={!isOnline() ? '未启动' : `在线用户: ${status()?.online_users ?? '未上报'}`}
          deltaTone={isOnline() ? 'default' : 'accent'}
          deltaNote={isOnline() ? '本次连续运行' : 'server未启动'}
        />
      </div>

      <div class="grid gap-4 lg:grid-cols-5">
        <ModuleMatrix status={status()} isOnline={isOnline()} />
        <SignInCalendar status={status()} />
      </div>

      <div class="grid gap-4 lg:grid-cols-5">
        <LogTerminal isOnline={isOnline()} />
        <MetricsMonitor isOnline={isOnline()} />
      </div>
    </div>
  )
}
