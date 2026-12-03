import type { ClientInstallation } from '../../api/resources'
import type { LaunchConfigData, LaunchOptions } from '../../api/settings'
import type { LaunchShell } from '../../lib/launchCommand'
import type { LaunchPortField } from './LaunchForm'
import { RotateCcw } from '@lucide/solid'
import { createEffect, createSignal, onSettled, Show } from 'solid-js'
import { inspectClientInstallation } from '../../api/resources'
import { fetchLaunchConfig, saveLaunchConfig } from '../../api/settings'
import { PageHeader } from '../../components/layout/PageHeader'
import { Section } from '../../components/layout/Section'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { errorMessage } from '../../lib/errors'
import { buildLaunchArguments, formatLaunchCommand } from '../../lib/launchCommand'
import { useServer } from '../../state/server'
import { CommandPreview } from './CommandPreview'
import { LaunchNetworkCard, LaunchOptionsCard, launchOptionKeys, launchPortFields, validPort } from './LaunchForm'

export default function LaunchSettingsPanel() {
  const server = useServer()
  const [stored, setStored] = createSignal<LaunchConfigData | null>(null)
  const [draft, setDraft] = createSignal<LaunchOptions | null>(null)
  const [portText, setPortText] = createSignal<Partial<Record<LaunchPortField, string>>>({})
  const [upstream, setUpstream] = createSignal('')
  const [shell, setShell] = createSignal<LaunchShell>(navigator.userAgent.includes('Windows') ? 'cmd' : 'posix')
  const [busy, setBusy] = createSignal(true)
  const [confirm, setConfirm] = createSignal(false)
  const [message, setMessage] = createSignal('')
  const [error, setError] = createSignal('')
  const [installations, setInstallations] = createSignal<ClientInstallation[]>([])
  let reconnectCleanup: (() => void) | null = null

  function replace(config: LaunchConfigData) {
    setInstallations([])
    if (!config.active || !Array.isArray(config.dns_upstream)) {
      throw new Error('当前内核尚未加载新版启动配置接口，请重启后再试')
    }
    setStored(config)
    setDraft(config)
    setPortText({})
    setUpstream(config.dns_upstream.join(', '))
  }

  async function load() {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      replace((await fetchLaunchConfig()).data)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  function reconnectLoop() {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const deadline = Date.now() + 30000
    const reconnect = async () => {
      try {
        const { data } = await fetchLaunchConfig()
        if (active && !data.restart_pending) {
          replace(data)
          setMessage('内核已重新连接')
          return
        }
      } catch {
        // 内核重启期间监听尚未恢复
      }
      if (active && Date.now() < deadline) timer = setTimeout(() => void reconnect(), 1500)
    }
    timer = setTimeout(() => void reconnect(), 1500)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }

  onSettled(() => {
    void load()
    return () => reconnectCleanup?.()
  })

  function setField<K extends keyof LaunchOptions>(key: K, value: LaunchOptions[K]) {
    setDraft(previous => (previous ? { ...previous, [key]: value } : previous))
  }

  const portValue = (field: LaunchPortField) => portText()[field] ?? String(draft()?.[field] ?? '')
  const portsValid = () => launchPortFields.every(([field, , minimum]) => validPort(portValue(field), minimum))

  const form = () => {
    const current = draft()
    if (!current || !portsValid()) return null
    const merged = {
      ...current,
      ...Object.fromEntries(launchPortFields.map(([field]) => [field, Number(portValue(field))])),
      dns_upstream: upstream()
        .split(/[,，\s]+/)
        .filter(Boolean),
    } satisfies LaunchOptions
    return merged
  }

  const changed = () => {
    const current = form()
    const saved = stored()
    return current && saved
      ? launchOptionKeys.filter(key => JSON.stringify(current[key]) !== JSON.stringify(saved[key]))
      : []
  }

  const pending = () => {
    const current = form()
    const saved = stored()
    return current && saved
      ? launchOptionKeys.filter(key => JSON.stringify(current[key]) !== JSON.stringify(saved.active[key]))
      : []
  }

  const command = () => (form() ? formatLaunchCommand(['--supervised', ...buildLaunchArguments(form()!)], shell()) : '')
  const disabled = () => busy() || !!stored()?.restart_pending

  createEffect(
    () => stored()?.restart_pending,
    (pendingRestart, previous) => {
      if (pendingRestart === true && !previous) {
        reconnectCleanup = reconnectLoop()
      } else if (pendingRestart !== true && previous && reconnectCleanup) {
        reconnectCleanup()
        reconnectCleanup = null
      }
    },
  )

  async function save(restart: boolean) {
    const current = form()
    if (!current) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const patch = Object.fromEntries(changed().map(key => [key, current[key]]))
      const response = await saveLaunchConfig({ ...patch, restart })
      replace(response.data)
      setMessage(restart ? '重启请求已发出。若修改了面板监听地址或端口，请从新地址访问。' : response.msg)
      setConfirm(false)
    } catch (cause) {
      setError(errorMessage(cause))
      setConfirm(false)
    } finally {
      setBusy(false)
    }
  }

  async function checkClientDirectory(scanShortcuts: boolean) {
    setBusy(true)
    setError('')
    setMessage('')
    setInstallations([])
    try {
      const { data } = await inspectClientInstallation(
        scanShortcuts ? { scan_shortcuts: true } : { path: draft()?.client_assets_dir ?? '' },
      )
      setInstallations(data.installations)
      const firstInstallation = data.installations[0]
      if (data.installations.length === 1 && firstInstallation)
        setField('client_assets_dir', firstInstallation.game_dir)
      if (!data.installations.length) setMessage('桌面快捷方式里没有找到有效的游戏目录，请手动填写。')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(command())
      setMessage('启动命令已复制')
      setError('')
    } catch {
      setError('复制失败，可在命令框中手动选择并复制')
    }
  }

  function saveOptions(): [string, string][] {
    const list: [string, string][] = server.saves().map(save => [save.filename, save.name])
    const current = draft()
    if (current?.db_path && !list.some(([id]) => id === current.db_path)) {
      list.unshift([current.db_path, current.db_path])
    }
    return list
  }

  function replayOptions(): [string, string][] {
    const list: [string, string][] = (stored()?.available_replays ?? []).map(item => [item.path, item.name])
    const current = draft()
    if (current?.replay_path && !list.some(([id]) => id === current.replay_path)) {
      list.unshift([current.replay_path, current.replay_path])
    }
    return list
  }

  return (
    <div class="space-y-5">
      <PageHeader title="启动配置" description="管理服务端监听、启动存档和运行选项。" />
      <Show when={error()}>
        <p role="alert" class="text-sm text-danger">
          {error()}
        </p>
      </Show>
      <Show when={message()}>
        <p role="status" class="text-sm text-success">
          {message()}
        </p>
      </Show>
      <Show
        when={draft() && stored()}
        fallback={
          <Button variant="secondary" disabled={busy()} onClick={() => void load()}>
            {busy() ? '正在读取启动配置' : '重新读取'}
          </Button>
        }
      >
        <Section title="服务配置">
          <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <LaunchNetworkCard
              draft={draft()!}
              stored={stored()!}
              portText={portText()}
              upstream={upstream()}
              disabled={disabled()}
              onField={setField}
              onPortText={(field, value) => setPortText(previous => ({ ...previous, [field]: value }))}
              onUpstream={setUpstream}
            />
            <LaunchOptionsCard
              draft={draft()!}
              stored={stored()!}
              saveOptions={saveOptions()}
              replayOptions={replayOptions()}
              disabled={disabled()}
              installations={installations()}
              onInspect={scan => void checkClientDirectory(scan)}
              onSelectInstallation={item => {
                setField('client_assets_dir', item.game_dir)
                setInstallations([item])
              }}
              onField={(key, value) => {
                if (key === 'client_assets_dir') setInstallations([])
                setField(key, value)
              }}
              onReplayToggle={enabled =>
                setDraft(previous =>
                  previous
                    ? {
                        ...previous,
                        replay_enabled: enabled,
                        replay_path: previous.replay_path || replayOptions()[0]?.[0] || '',
                      }
                    : previous,
                )
              }
            />
          </div>
        </Section>
        <CommandPreview
          command={command()}
          shell={shell()}
          stored={stored()!}
          pending={pending()}
          disabled={disabled()}
          changed={changed().length > 0}
          busy={busy()}
          onShellChange={setShell}
          onCopy={() => void copy()}
          onReload={() => void load()}
          onSave={() => void save(false)}
          onRequestRestart={() => setConfirm(true)}
        />
      </Show>
      <Dialog
        open={confirm()}
        onClose={() => {
          if (!busy()) setConfirm(false)
        }}
        title="保存配置并重启内核"
        footer={
          <>
            <Button variant="ghost" disabled={busy()} onClick={() => setConfirm(false)}>
              取消
            </Button>
            <Button variant="primary" disabled={busy()} onClick={() => void save(true)}>
              <RotateCcw class="size-4" />
              确认重启
            </Button>
          </>
        }
      >
        重启会断开当前游戏连接。使用反向代理时，请同步更新已变更的 Web 监听地址与端口。
      </Dialog>
    </div>
  )
}
