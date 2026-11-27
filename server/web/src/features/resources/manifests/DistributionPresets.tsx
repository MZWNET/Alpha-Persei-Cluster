import type {
  ChannelManifestSelection,
  EnqueuedDownload,
  ResourceDistributionData,
  ResourcePlatform,
} from '../../../api/resources'
import type { JSX } from '@solidjs/web'
import { Save } from '@lucide/solid'
import { createEffect, createSignal, For } from 'solid-js'
import { enqueueDownload, saveResourceDistribution } from '../../../api/resources'
import { Section } from '../../../components/layout/Section'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Select } from '../../../components/ui/Field'
import { errorMessage } from '../../../lib/errors'
import { platformList } from './platformMeta'
import { ResourcePlatformCard } from './ResourcePlatformCard'

type Draft = Record<ResourcePlatform, ChannelManifestSelection>

function fromSaved(data: ResourceDistributionData): Draft {
  return Object.fromEntries(
    platformList.map(p => [
      p,
      {
        selected_id: data.platforms[p].selected_id,
        fallback_id: data.platforms[p].fallback_id,
        app_version: data.platforms[p].app_version || (p === 'pc' ? '307' : '308'),
      },
    ]),
  ) as Draft
}

function sameSelection(a: ChannelManifestSelection, b: ChannelManifestSelection) {
  return (
    a.selected_id === b.selected_id &&
    a.fallback_id === b.fallback_id &&
    (a.app_version || '') === (b.app_version || '')
  )
}

const equal = (a: Draft, b: Draft) => platformList.every(p => sameSelection(a[p], b[p]))

export function DistributionPresets(props: {
  data: ResourceDistributionData
  onSaved: (data: ResourceDistributionData) => void
  onQueued: (result: EnqueuedDownload) => void
  disabled: boolean
  downloadControls: JSX.Element
}) {
  const [draft, setDraft] = createSignal<Draft>(() => fromSaved(props.data))
  const [custom, setCustom] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const [notice, setNotice] = createSignal('')

  createEffect(
    () => props.data,
    data => {
      const old = draft()
      setDraft(
        Object.fromEntries(
          platformList.map(p => {
            const valid =
              old[p].selected_id === 'auto' || data.profiles.some(r => r.id === old[p].selected_id && r.ready)
            const clean = sameSelection(old[p], fromSaved(data)[p])
            return [p, clean || !valid ? fromSaved(data)[p] : old[p]]
          }),
        ) as Draft,
      )
    },
  )

  const presets = (build: string): Draft =>
    Object.fromEntries(
      platformList.map(p => {
        const native = props.data.profiles
          .filter(r => r.platform === p && r.origin === 'native' && r.ready)
          .sort(
            (a, b) =>
              Number(b.resource_version) - Number(a.resource_version) ||
              (b.registered_at || 0) - (a.registered_at || 0),
          )
        const fallback =
          props.data.platforms[p].latest_native_id || native[0]?.id || props.data.platforms[p].fallback_id
        return [
          p,
          {
            selected_id: build === 'auto' ? 'auto' : native.find(r => r.resource_version === build)?.id || fallback,
            fallback_id: fallback,
            app_version: draft()[p]?.app_version || props.data.platforms[p].app_version || (p === 'pc' ? '307' : '308'),
          },
        ]
      }),
    ) as Draft

  const preset = () =>
    custom() ? 'custom' : ['auto', '229', '311', '321'].find(p => equal(draft(), presets(p))) || 'custom'

  const apply = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const saved = fromSaved(props.data)
      const changes = Object.fromEntries(
        platformList.filter(p => !sameSelection(draft()[p], saved[p])).map(p => [p, draft()[p]]),
      )
      const result = await saveResourceDistribution(changes)
      props.onSaved(result.data)
      setNotice('渠道选择已应用，下次客户端版本检查生效')
    } catch (e: unknown) {
      setError(errorMessage(e, '应用失败'))
    } finally {
      setBusy(false)
    }
  }

  const prepareDistribution = async (platform: ResourcePlatform, filename: string) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await enqueueDownload({
        platform,
        filename,
        kind: 'manifest',
        scope: 'all',
        download: false,
        for_distribution: true,
      })
      props.onQueued(result.data)
    } catch (e: unknown) {
      setError(errorMessage(e, '分发准备任务入队失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Section title="分发与下载" description="选择渠道分发预设并调整主动下载参数。">
        <div class="grid items-stretch gap-4 lg:grid-cols-3">
          <Card class="flex flex-col gap-4 p-5">
            <div>
              <h3 class="font-semibold text-foreground">游戏分发方案</h3>
              <p class="mt-1 text-xs leading-relaxed text-muted">总控预设只填写各渠道的清单选择，应用后生效。</p>
            </div>
            <Field label="总控预设">
              <Select
                class="w-full"
                aria-label="渠道选择预设"
                value={preset()}
                disabled={props.disabled || busy()}
                onValueChange={key => {
                  if (key === 'custom') {
                    setCustom(true)
                    return
                  }
                  setDraft(presets(key))
                  setCustom(false)
                  setNotice('')
                }}
                options={[
                  { value: 'auto', label: '自动 · 各渠道原生清单' },
                  { value: '229', label: '原生 Build 229' },
                  { value: '311', label: '原生 Build 311' },
                  { value: '321', label: '原生 Build 321' },
                  { value: 'custom', label: '自定义' },
                ]}
              />
            </Field>
            <p class="flex-1 text-xs leading-relaxed text-muted">
              缺少版本的渠道使用保险方案；手动调整后自动匹配预设，也可选择自定义。
            </p>
            <Button
              class="w-full"
              variant="primary"
              onClick={() => void apply()}
              disabled={props.disabled || busy() || equal(draft(), fromSaved(props.data))}
              loading={busy()}
            >
              <Save class="size-4" />
              {busy() ? '正在处理…' : '应用渠道选择'}
            </Button>
          </Card>
          {props.downloadControls}
        </div>
      </Section>
      <Section title="渠道分发方案" description="各渠道独立选择清单与保险方案。">
        <div class="grid items-start gap-4 lg:grid-cols-3">
          <For each={platformList}>
            {platform => (
              <ResourcePlatformCard
                platform={platform}
                data={props.data}
                value={draft()[platform]}
                onPrepare={filename => void prepareDistribution(platform, filename)}
                disabled={props.disabled || busy()}
                onChange={value => {
                  setDraft(d => ({ ...d, [platform]: value }))
                  setCustom(false)
                  setNotice('')
                }}
              />
            )}
          </For>
        </div>
        {error() && (
          <p role="alert" class="mt-3 text-sm text-danger">
            {error()}
          </p>
        )}
        {notice() && (
          <p role="status" class="mt-3 text-sm text-success">
            {notice()}
          </p>
        )}
      </Section>
    </>
  )
}
