import type { ChannelManifestSelection, ResourceDistributionData, ResourcePlatform } from '../../../api/resources'
import { For, Show } from 'solid-js'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Select } from '../../../components/ui/Field'
import { platformNames } from './platformMeta'

export function ResourcePlatformCard(props: {
  platform: ResourcePlatform
  data: ResourceDistributionData
  value: ChannelManifestSelection
  onChange: (value: ChannelManifestSelection) => void
  onPrepare: (filename: string) => void
  disabled: boolean
}) {
  const row = () => props.data.platforms[props.platform]
  const available = () => props.data.profiles.filter(p => p.platform === props.platform && p.ready && !p.removed)
  const natives = () => available().filter(p => p.origin === 'native')
  const saved = () => (props.data.saved_downloads || []).filter(entry => entry.platform === props.platform)
  const pending = () =>
    props.value.selected_id === 'auto' ? null : available().find(p => p.id === props.value.selected_id)
  const currentAppVer = () => props.value.app_version || (props.platform === 'pc' ? '307' : '308')
  const basePlatform = () => (props.platform === 'pc' ? 'Windows' : platformNames[props.platform])
  const appOptions = () => {
    const base = [
      { value: 'auto', label: '自动 (跟随客户端请求免更)' },
      { value: '307', label: `Build 307 (${basePlatform()})` },
      { value: '308', label: `Build 308 (${basePlatform()})` },
    ]
    const current = currentAppVer()
    if (base.some(o => o.value === current)) return base
    return [...base, { value: current, label: `Build ${current} (自定义)` }]
  }

  return (
    <Card class="min-w-0 space-y-4 p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-semibold">{platformNames[props.platform]}</h3>
        <Badge>渠道 {row().channel_id}</Badge>
      </div>

      <Field label="分发方案">
        <Select
          aria-label={`${platformNames[props.platform]}分发方案`}
          value={props.value.selected_id}
          disabled={props.disabled}
          onValueChange={selected => props.onChange({ ...props.value, selected_id: selected })}
          options={[
            { value: 'auto', label: '自动选择原生清单' },
            ...available().map(p => ({ value: p.id, label: p.label })),
          ]}
        />
      </Field>

      <Show when={saved().length > 0}>
        <div class="space-y-2">
          <p class="text-xs text-muted">已保存的主清单可补齐中日语索引后登记为分发方案。</p>
          <For each={saved()}>
            {({ filename }) => (
              <div class="flex flex-wrap items-center gap-2">
                <span class="min-w-0 flex-1 break-all font-mono text-xs" title={filename}>
                  {filename.split('_').slice(1, 3).join(' / ')} · {filename.slice(-14, -6)}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={props.disabled}
                  onClick={() => props.onPrepare(filename)}
                >
                  准备分发
                </Button>
              </div>
            )}
          </For>
        </div>
      </Show>

      <Field label="底包版本 · 安装包管理">
        <Select
          aria-label={`${platformNames[props.platform]}底包版本`}
          value={currentAppVer()}
          disabled={props.disabled}
          onValueChange={selected => props.onChange({ ...props.value, app_version: selected })}
          options={appOptions()}
        />
      </Field>

      <Field label="保险方案 · 原生BASE">
        <Select
          aria-label={`${platformNames[props.platform]}保险方案`}
          value={props.value.fallback_id}
          disabled={props.disabled}
          onValueChange={selected => props.onChange({ ...props.value, fallback_id: selected })}
          options={natives().map(p => ({ value: p.id, label: p.label }))}
        />
      </Field>

      <p class="text-xs leading-relaxed text-muted">
        {props.platform === 'pc'
          ? '自动：Windows本机已登记清单优先，否则使用最新原生清单。底包版本控制下发给客户端的安装包检测参数。'
          : '自动：使用本渠道最新原生清单。底包版本控制下发给客户端的安装包检测参数，设为“自动”可免除换端更新底包弹窗。'}
      </p>

      <div class="space-y-2 rounded-xl bg-surface-secondary p-3 text-xs">
        <p class="font-medium">当前生效：{row().effective.label}</p>
        <p class="text-muted">
          底包对齐：
          {row().app_version === 'auto'
            ? '自动跟随客户端请求'
            : `Build ${row().app_version || (props.platform === 'pc' ? '307' : '308')} 底包`}
        </p>
        <p class="text-muted">
          业务基线：Build {row().effective.base_resource_version || row().effective.resource_version} · 登录连接独立判定
        </p>
        <p class="break-all font-mono text-muted">{row().effective.assethash}</p>
        <p class="text-muted">
          {row().effective.origin === 'derived' ? `BASE：${row().effective.base_label}` : '已核验原生来源'}
        </p>
      </div>

      <Show when={pending() && pending()!.id !== row().effective_id}>
        <p class="text-xs text-accent">待应用方案：{pending()!.label}</p>
      </Show>
      <Show when={props.value.app_version && props.value.app_version !== row().app_version}>
        <p class="text-xs text-accent">
          待应用底包：{props.value.app_version === 'auto' ? '自动跟随' : `Build ${props.value.app_version}`}
        </p>
      </Show>
      <Show when={row().notice}>
        <p class="text-xs text-warning">{row().notice}</p>
      </Show>
    </Card>
  )
}
