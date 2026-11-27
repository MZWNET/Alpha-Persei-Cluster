import type { ResourceDownloadSettings, UpdateProgressData } from '../../../api/resources'
import { Gauge, RefreshCw, Save } from '@lucide/solid'
import { createEffect, createSignal } from 'solid-js'
import { fetchResourceDownloadSettings, saveResourceDownloadSettings } from '../../../api/resources'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Input } from '../../../components/ui/Field'
import { errorMessage } from '../../../lib/errors'

export function ResourceDownloadControls(props: { online: boolean; progress: UpdateProgressData | null }) {
  const [settings, setSettings] = createSignal<ResourceDownloadSettings | null>(null)
  const [value, setValue] = createSignal(32)
  const [bandwidth, setBandwidth] = createSignal('0')
  const [loading, setLoading] = createSignal(false)
  const [saving, setSaving] = createSignal(false)
  const [error, setError] = createSignal('')
  const [notice, setNotice] = createSignal('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchResourceDownloadSettings()
      if (result.code !== 0 || !result.data) throw new Error(result.msg || '读取下载设置失败')
      setSettings(result.data)
      setValue(result.data.max_concurrency)
      setBandwidth(String((result.data.max_bandwidth_kibps ?? 0) / 1024))
    } catch (e: unknown) {
      setError(errorMessage(e, '读取下载设置失败'))
    } finally {
      setLoading(false)
    }
  }

  createEffect(
    () => props.online,
    online => {
      if (online) void load()
    },
  )

  const change = (next: number) => {
    if (Number.isFinite(next)) {
      setValue(Math.max(settings()?.min_concurrency ?? 1, Math.min(settings()?.max_allowed ?? 128, Math.round(next))))
      setNotice('')
    }
  }

  const bandwidthKiB = () => Math.round(Number(bandwidth()) * 1024)
  const invalidBandwidth = () => {
    const raw = bandwidth().trim()
    const kib = bandwidthKiB()
    return !raw || !Number.isFinite(kib) || Number(raw) < 0 || (Number(raw) > 0 && kib === 0)
  }

  const apply = async () => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await saveResourceDownloadSettings(value(), bandwidthKiB())
      if (result.code !== 0 || !result.data) throw new Error(result.msg || '保存下载设置失败')
      setSettings(result.data)
      setValue(result.data.max_concurrency)
      setBandwidth(String((result.data.max_bandwidth_kibps ?? 0) / 1024))
      setNotice('已应用，当前任务与后续任务均使用此设置')
    } catch (e: unknown) {
      setError(errorMessage(e, '保存下载设置失败'))
    } finally {
      setSaving(false)
    }
  }

  const disabled = () => !props.online || !settings() || loading() || saving()
  const bandwidthSupported = () => settings()?.max_bandwidth_kibps !== undefined
  const changed = () => {
    const current = settings()
    return (
      current !== null && (value() !== current.max_concurrency || bandwidthKiB() !== (current.max_bandwidth_kibps ?? 0))
    )
  }
  const busy = () =>
    props.progress && ['checking', 'downloading', 'cancelling', 'registering'].includes(props.progress.status)

  return (
    <Card class="space-y-4 p-5 lg:col-span-2">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <span class="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent">
            <Gauge class="size-5" />
          </span>
          <h3 class="font-semibold text-foreground">主动下载设置</h3>
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-label="刷新下载设置"
          onClick={() => void load()}
          disabled={!props.online || loading() || saving()}
        >
          <RefreshCw class={loading() ? 'size-4 animate-spin' : 'size-4'} />
        </Button>
      </div>
      <div class="grid items-end gap-5 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <div class="min-w-0 space-y-3">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <Badge tone="accent">
              {settings()
                ? `已应用 ${settings()!.max_concurrency} 路`
                : !props.online
                  ? '服务未启动'
                  : error()
                    ? '设置未载入'
                    : '正在读取…'}
            </Badge>
            <span class="text-muted">默认 {settings()?.default_concurrency ?? 32} 路</span>
            {busy() && <span class="text-accent">正在处理 {props.progress?.active_downloads ?? 0} 项</span>}
          </div>
          <input
            type="range"
            aria-label="主动下载并发上限"
            min={settings()?.min_concurrency ?? 1}
            max={settings()?.max_allowed ?? 128}
            step={1}
            value={value()}
            disabled={disabled()}
            onInput={e => change(Number(e.currentTarget.value))}
            class="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted/15 accent-accent outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
          <div class="flex justify-between text-[11px] tabular-nums text-muted">
            <span>1 路</span>
            <span>128 路</span>
          </div>
        </div>
        <Field label="并发上限">
          <div class="flex gap-1">
            <Button
              variant="secondary"
              size="sm"
              aria-label="减少并发数"
              disabled={disabled()}
              onClick={() => change(value() - 1)}
            >
              −
            </Button>
            <Input
              type="number"
              aria-label="主动下载并发数"
              class="text-center"
              min={settings()?.min_concurrency ?? 1}
              max={settings()?.max_allowed ?? 128}
              step={1}
              value={value()}
              disabled={disabled()}
              onInput={e => change(Number(e.currentTarget.value))}
            />
            <Button
              variant="secondary"
              size="sm"
              aria-label="增加并发数"
              disabled={disabled()}
              onClick={() => change(value() + 1)}
            >
              +
            </Button>
          </div>
        </Field>
      </div>
      <div class="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <div class="space-y-1 text-xs text-muted">
          {bandwidthSupported() && (
            <Badge tone="accent">
              {settings()?.max_bandwidth_kibps ? `已限速 ${settings()!.max_bandwidth_kibps! / 1024} MiB/s` : '不限速'}
            </Badge>
          )}
          <p id="download-bandwidth-help">
            {settings() && !bandwidthSupported()
              ? '服务端重启后可设置总限速。'
              : '所有主动下载共用这个上限。填 0 表示不限速。'}
          </p>
        </div>
        <div class="space-y-1">
          <span class="text-sm font-medium text-foreground">总限速 (MiB/s)</span>
          <Input
            id="download-bandwidth"
            type="number"
            inputmode="decimal"
            min={0}
            step="any"
            value={bandwidth()}
            disabled={disabled() || !bandwidthSupported()}
            aria-invalid={invalidBandwidth() ? 'true' : 'false'}
            aria-describedby="download-bandwidth-help"
            onInput={e => {
              setBandwidth(e.currentTarget.value)
              setNotice('')
            }}
          />
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-separator pt-4">
        <p class="max-w-lg text-xs leading-relaxed text-muted">
          保存后立即调整下载速度。调低并发时，已开始的文件会继续下载。游戏客户端的被动下载不计入限额。
        </p>
        <div class="flex shrink-0 gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={disabled() || (value() === (settings()?.default_concurrency ?? 32) && bandwidth() === '0')}
            onClick={() => {
              change(settings()?.default_concurrency ?? 32)
              setBandwidth('0')
            }}
          >
            恢复默认
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={disabled() || !changed() || invalidBandwidth()}
            onClick={() => void apply()}
            loading={saving()}
          >
            <Save class="size-3.5" />
            {saving() ? '正在保存…' : '应用并保存'}
          </Button>
        </div>
      </div>
      {(error() || settings()?.warning) && (
        <p role="alert" class="text-xs text-danger">
          {error() || settings()?.warning}
        </p>
      )}
      {notice() && (
        <p role="status" class="text-xs text-success">
          {notice()}
        </p>
      )}
    </Card>
  )
}
