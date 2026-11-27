import type { ShowSettingsToast } from './SettingsPanel'
import { Database, Zap } from '@lucide/solid'
import { createEffect, createSignal, Show } from 'solid-js'
import { backupDatabase, hotReloadServer, toggleCapture } from '../../api/settings'
import { DataList, DataRow } from '../../components/layout/DataList'
import { Section } from '../../components/layout/Section'
import { Button } from '../../components/ui/Button'
import { Card, CardContent } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Checkbox'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'

type CaptureMode = 'off' | 'relay' | 'cache'
interface CaptureData {
  capture_enabled: boolean
  cdn_mode: CaptureMode
}

export function MaintenanceActions(props: { showToast: ShowSettingsToast }) {
  const server = useServer()
  const [backupLoading, setBackupLoading] = createSignal(false)
  const [hotReloadLoading, setHotReloadLoading] = createSignal(false)
  const [captureLoading, setCaptureLoading] = createSignal(false)
  const [lastBackupInfo, setLastBackupInfo] = createSignal<string | null>(null)
  const [captureData, setCaptureData] = createSignal<CaptureData | null>(null)

  createEffect(
    () => {
      const status = server.status()
      const enabled = status?.capture_enabled ?? status?.stats?.capture_enabled
      return enabled === undefined ? null : { capture_enabled: enabled, cdn_mode: status?.cdn_mode ?? 'off' }
    },
    value => {
      setCaptureData(value)
    },
  )

  const backup = async () => {
    setBackupLoading(true)
    try {
      const result = await backupDatabase()
      if (result.code === 0 && result.data) {
        const data = result.data as { backup_filename: string }
        setLastBackupInfo(data.backup_filename)
        props.showToast('success', `数据库快照备份成功: ${data.backup_filename}`)
      } else {
        props.showToast('danger', result.msg || '备份数据库快照失败')
      }
    } catch (cause) {
      props.showToast('danger', errorMessage(cause, '备份网络请求异常'))
    } finally {
      setBackupLoading(false)
    }
  }

  const hotReload = async () => {
    setHotReloadLoading(true)
    try {
      const result = await hotReloadServer()
      if (result.code === 0) {
        const data = result.data as { reloaded_modules?: string[] } | undefined
        const modules = data?.reloaded_modules?.join(', ') || '核心服务'
        props.showToast('success', `服务配置热重载完成: [${modules}]`)
      } else {
        props.showToast('danger', result.msg || '热重载服务配置失败')
      }
    } catch (cause) {
      props.showToast('danger', errorMessage(cause, '热重载网络请求异常'))
    } finally {
      setHotReloadLoading(false)
    }
  }

  const changeCapture = async (enabled: boolean) => {
    setCaptureLoading(true)
    try {
      const result = await toggleCapture(enabled)
      if (result.code === 0) {
        const data = result.data as CaptureData
        setCaptureData(data)
        props.showToast('success', `动态抓包已${data.capture_enabled ? '开启' : '关闭'}`)
        await server.refreshStatus()
      } else {
        props.showToast('danger', result.msg || '切换抓包状态失败')
      }
    } catch (cause) {
      props.showToast('danger', errorMessage(cause, '抓包网络请求异常'))
    } finally {
      setCaptureLoading(false)
    }
  }

  return (
    <div class="grid gap-4 lg:grid-cols-5">
      <Section
        title="环境摘要与服务运维"
        description="当前单机沙盒的运行参数、数据快照与服务配置热载"
        class="lg:col-span-3"
      >
        <Card class="h-full">
          <CardContent class="p-5">
            <DataList>
              <DataRow label="运行模式" value="单机服务 / 多存档管理" />
              <DataRow
                label="服务端版本"
                value={<span class="font-mono text-xs">{server.status()?.version || '未读取'}</span>}
              />
              <DataRow
                label="游戏服务端口"
                value={
                  <span class="font-mono text-xs">
                    {server.status()?.network?.game_port || server.status()?.game_port || '—'}
                  </span>
                }
              />
              <DataRow
                label="当前数据源"
                value={
                  <span class="inline-block max-w-60 break-all text-right font-mono text-xs font-semibold text-success">
                    {server.managedSave()?.filename || '—'}
                  </span>
                }
              />
              <DataRow
                label="资源分发版本"
                value={
                  <span class="font-mono text-xs font-semibold text-accent">
                    {server.resVersionInfo()
                      ? `${server.resVersionInfo()!.version_name} (Build ${server.resVersionInfo()!.current_version})`
                      : '未读取'}
                  </span>
                }
              />
              <DataRow label="存档槽位" value={server.managedSave()?.slot_id ?? '未登记'} />
              <DataRow label="选区网关端口" value={server.managedSave()?.port ?? '未登记'} />
              <DataRow label="在线玩家" value={server.status()?.online_users ?? '未读取'} />
              <Show when={lastBackupInfo()}>
                <DataRow
                  label="最近快照"
                  value={<span class="font-mono text-xs text-success">{lastBackupInfo()}</span>}
                />
              </Show>
            </DataList>
          </CardContent>

          <div class="flex flex-wrap items-center gap-2 border-t border-separator px-5 py-4">
            <div class="flex w-full items-center justify-between gap-4 pb-1">
              <div>
                <div class="text-sm font-medium">官方 CDN 动态抓包</div>
                <div class="font-mono text-xs text-muted">当前模式: {captureData()?.cdn_mode ?? 'off'}</div>
              </div>
              <Switch
                label="官方 CDN 动态抓包"
                checked={captureData()?.capture_enabled ?? false}
                disabled={captureLoading()}
                onCheckedChange={enabled => void changeCapture(enabled)}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              class="gap-1.5"
              loading={backupLoading()}
              onClick={() => void backup()}
            >
              <Show when={!backupLoading()}>
                <Database class="size-4" />
              </Show>
              备份数据库
            </Button>
            <Button
              size="sm"
              variant="primary"
              class="gap-1.5"
              loading={hotReloadLoading()}
              onClick={() => void hotReload()}
            >
              <Show when={!hotReloadLoading()}>
                <Zap class="size-4" />
              </Show>
              服务配置热重载
            </Button>
          </div>
        </Card>
      </Section>

      <Section title="关于" description="构建与依赖信息" class="lg:col-span-2">
        <Card class="h-full">
          <CardContent class="p-5">
            <DataList>
              <DataRow label="面板版本" value={<span class="font-mono">v2.0.0</span>} />
              <DataRow label="UI 框架" value={<span class="font-mono">Solid v2</span>} />
              <DataRow label="样式系统" value={<span class="font-mono">Tailwind CSS v4</span>} />
              <DataRow label="图标" value={<span class="font-mono">Lucide</span>} />
              <DataRow label="数据通道" value="CQRS 无锁只读 / WAL 事务原子持久化" />
              <DataRow label="热载支持" value="公告/抽卡/商城/GM接口热刷新" />
            </DataList>
          </CardContent>
        </Card>
      </Section>
    </div>
  )
}
