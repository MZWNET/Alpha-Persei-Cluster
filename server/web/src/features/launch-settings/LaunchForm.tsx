import type { ClientInstallation } from '../../api/resources'
import type { LaunchConfigData, LaunchOptions } from '../../api/settings'
import { For, Show } from 'solid-js'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Checkbox'
import { Field, Input, Select } from '../../components/ui/Field'

export const launchPortFields = [
  ['https_port', 'SDK / HTTPS 端口', 1],
  ['http_port', 'HTTP 端口（0 关闭）', 0],
  ['gw_port', '网关端口起点', 1],
  ['game_port', '游戏 TCP 端口', 1],
  ['battle_port', '战斗 UDP 端口（0 关闭）', 0],
] as const satisfies readonly [keyof LaunchOptions, string, number][]

export type LaunchPortField = (typeof launchPortFields)[number][0]

export function validPort(value: string, minimum: number) {
  return /^\d{1,5}$/.test(value) && Number(value) >= minimum && Number(value) <= 65535
}

export const launchOptionLabels: Record<keyof LaunchOptions, string> = {
  https_port: 'SDK / HTTPS',
  http_port: 'HTTP',
  web_bind: 'Web 监听地址',
  gw_port: '网关起点',
  game_port: '游戏 TCP',
  battle_port: '战斗 UDP',
  host_ip: '对外发布 IPv4',
  dns: '内置 DNS',
  dns_upstream: 'DNS 上游',
  cdn_mode: 'CDN 模式',
  db_path: '启动存档',
  client_assets_dir: 'PC 游戏安装目录',
  log_level: '日志级别',
  replay_enabled: '全流程重放',
  replay_path: '重放素材',
}

export const launchOptionKeys = Object.keys(launchOptionLabels) as (keyof LaunchOptions)[]

const cdnModes = [
  ['off', '关闭'],
  ['relay', '仅穿透'],
  ['cache', '穿透并存盘'],
] as const

export const shells = [
  ['cmd', 'Windows CMD'],
  ['powershell', 'PowerShell'],
  ['posix', 'Linux / macOS'],
] as const

export function LaunchNetworkCard(props: {
  draft: LaunchOptions
  stored: LaunchConfigData
  portText: Partial<Record<LaunchPortField, string>>
  upstream: string
  disabled: boolean
  onField: <K extends keyof LaunchOptions>(key: K, value: LaunchOptions[K]) => void
  onPortText: (field: LaunchPortField, value: string) => void
  onUpstream: (value: string) => void
}) {
  return (
    <Card class="p-5">
      <h3 class="text-sm font-semibold text-foreground">网络与监听</h3>
      <div class="grid grid-cols-1 gap-4 px-0 pb-0 pt-4 sm:grid-cols-2">
        <div>
          <Field label="对外发布 IPv4">
            <Input
              value={props.draft.host_ip}
              placeholder="留空自动检测"
              disabled={props.disabled}
              onInput={event => props.onField('host_ip', event.currentTarget.value)}
            />
          </Field>
          <Show when={props.stored.detected_host_ip}>
            <Button
              size="sm"
              variant="ghost"
              class="mt-1"
              disabled={props.disabled}
              onClick={() => props.onField('host_ip', props.stored.detected_host_ip || '')}
            >
              填入检测地址 {props.stored.detected_host_ip}
            </Button>
          </Show>
        </div>
        <Field label="Web 监听地址">
          <Input
            value={props.draft.web_bind}
            placeholder="0.0.0.0"
            disabled={props.disabled}
            onInput={event => props.onField('web_bind', event.currentTarget.value)}
          />
        </Field>
        <For each={launchPortFields}>
          {([field, label, minimum]) => {
            const portValue = () => props.portText[field] ?? String(props.draft[field] ?? '')
            return (
              <Field label={label} error={validPort(portValue(), minimum) ? '' : `请输入 ${minimum} 至 65535 的整数`}>
                <Input
                  inputmode="numeric"
                  pattern="[0-9]*"
                  maxlength={5}
                  value={portValue()}
                  disabled={props.disabled}
                  onInput={event => {
                    const value = event.currentTarget.value
                    if (/^\d{0,5}$/.test(value)) props.onPortText(field, value)
                  }}
                />
              </Field>
            )
          }}
        </For>
        <div class="flex items-center justify-between gap-3">
          <span class="text-sm">内置 DNS · 53 端口</span>
          <Switch
            label="内置 DNS"
            checked={props.draft.dns}
            disabled={props.disabled}
            onCheckedChange={value => props.onField('dns', value)}
          />
        </div>
        <Field label="DNS 上游" class="sm:col-span-2">
          <Input
            value={props.upstream}
            placeholder="多个 IPv4 地址用逗号分隔"
            disabled={props.disabled || !props.draft.dns}
            onInput={event => props.onUpstream(event.currentTarget.value)}
          />
        </Field>
      </div>
    </Card>
  )
}

export function LaunchOptionsCard(props: {
  draft: LaunchOptions
  stored: LaunchConfigData
  saveOptions: [string, string][]
  replayOptions: [string, string][]
  disabled: boolean
  installations: ClientInstallation[]
  onInspect: (scanShortcuts: boolean) => void
  onSelectInstallation: (item: ClientInstallation) => void
  onField: <K extends keyof LaunchOptions>(key: K, value: LaunchOptions[K]) => void
  onReplayToggle: (enabled: boolean) => void
}) {
  return (
    <Card class="p-5">
      <h3 class="text-sm font-semibold text-foreground">运行选项</h3>
      <div class="space-y-4 pt-4">
        <Field label="启动存档">
          <Select
            options={props.saveOptions.map(([value, label]) => ({ value, label }))}
            value={props.draft.db_path}
            disabled={props.disabled}
            onValueChange={value => props.onField('db_path', value)}
          />
        </Field>
        <Field label="CDN 模式">
          <Select
            options={cdnModes.map(([value, label]) => ({ value, label }))}
            value={props.draft.cdn_mode}
            disabled={props.disabled}
            onValueChange={value => props.onField('cdn_mode', value as LaunchOptions['cdn_mode'])}
          />
        </Field>
        <Field label="日志级别 · 保存后即时生效">
          <Select
            options={['DEBUG', 'INFO', 'WARN', 'ERROR'].map(level => ({ value: level, label: level }))}
            value={props.draft.log_level}
            disabled={props.disabled}
            onValueChange={value => props.onField('log_level', value as LaunchOptions['log_level'])}
          />
        </Field>
        <Show when={props.stored.windows_client_paths}>
          <div class="space-y-2">
            <Field label="PC 游戏安装目录">
              <Input
                value={props.draft.client_assets_dir}
                placeholder="填写包含 AetherGazer.exe 的目录"
                disabled={props.disabled}
                onInput={event => props.onField('client_assets_dir', event.currentTarget.value)}
              />
            </Field>
            <div class="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={props.disabled} onClick={() => props.onInspect(true)}>
                检测桌面快捷方式
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={props.disabled || !props.draft.client_assets_dir.trim()}
                onClick={() => props.onInspect(false)}
              >
                校验目录
              </Button>
            </div>
            <Show when={props.stored.detected_client_dir}>
              <p class="break-all text-xs text-muted">当前读取目录 {props.stored.detected_client_dir}</p>
            </Show>
            <Show when={props.installations.length === 1 && props.installations[0]}>
              {installation => (
                <p role="status" class="text-xs text-success">
                  清单校验通过，底包 {installation().app_version}，资产 Build {installation().version}。
                </p>
              )}
            </Show>
            <Show when={props.installations.length > 1}>
              <For each={props.installations}>
                {item => (
                  <Button
                    size="sm"
                    variant="secondary"
                    class="h-auto max-w-full whitespace-normal break-all"
                    disabled={props.disabled}
                    onClick={() => props.onSelectInstallation(item)}
                  >
                    Build {item.version} · {item.game_dir}
                  </Button>
                )}
              </For>
            </Show>
          </div>
        </Show>
        <div class="flex items-center justify-between gap-3">
          <span class="text-sm">全流程重放</span>
          <Switch
            label="全流程重放"
            checked={props.draft.replay_enabled}
            disabled={props.disabled || (!props.stored.has_replay_material && !props.draft.replay_enabled)}
            onCheckedChange={props.onReplayToggle}
          />
        </div>
        <Show when={props.draft.replay_enabled}>
          <Field label="重放素材">
            <Select
              options={props.replayOptions.map(([value, label]) => ({ value, label }))}
              value={props.draft.replay_path}
              disabled={props.disabled}
              onValueChange={value => props.onField('replay_path', value)}
            />
          </Field>
        </Show>
      </div>
    </Card>
  )
}
