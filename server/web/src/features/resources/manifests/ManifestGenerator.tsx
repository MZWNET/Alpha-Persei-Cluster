import type { ManifestPreview, ResourceDistributionData, ResourcePlatform } from '../../../api/resources'
import { FilePlus2 } from '@lucide/solid'
import { createEffect, createSignal, onSettled } from 'solid-js'
import { generateManifest, previewManifest } from '../../../api/resources'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { Field, Input, Select } from '../../../components/ui/Field'
import { errorMessage } from '../../../lib/errors'
import { platformChannels, platformList, platformNames } from './platformMeta'

export function ManifestGenerator(props: {
  open: boolean
  onClose: () => void
  data: ResourceDistributionData
  platform: ResourcePlatform
  baseId: string
  onGenerated: (data: ResourceDistributionData) => void
  disabled: boolean
}) {
  const [platform, setPlatform] = createSignal<ResourcePlatform>(() => props.platform)
  const [base, setBase] = createSignal(() => props.baseId)
  const [app, setApp] = createSignal('308')
  const [build, setBuild] = createSignal('331')
  const [label, setLabel] = createSignal('')
  const [preview, setPreview] = createSignal<ManifestPreview | null>(null)
  const [loading, setLoading] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const [notice, setNotice] = createSignal('')
  let serial = 0

  const bases = () => props.data.profiles.filter(p => p.platform === platform() && p.origin === 'native' && p.ready)

  createEffect(
    () => [props.open, props.platform, props.baseId] as const,
    ([open, initialPlatform, baseId]) => {
      if (!open) return
      setPlatform(initialPlatform)
      setBase(
        baseId ||
          props.data.profiles
            .filter(p => p.platform === initialPlatform && p.origin === 'native' && p.ready)
            .sort((a, b) => Number(b.resource_version) - Number(a.resource_version))[0]?.id ||
          '',
      )
      setError('')
      setNotice('')
      setLabel('')
    },
  )

  createEffect(
    () => [props.open, platform(), base(), app(), build(), label()] as const,
    ([open, currentPlatform, currentBase, currentApp, currentBuild, currentLabel]) => {
      const id = ++serial
      setPreview(null)
      setError('')
      setNotice('')
      if (!open || !currentBase || !currentApp || !currentBuild) {
        setLoading(false)
        return
      }
      setLoading(true)
      const timer = setTimeout(() => {
        void previewManifest({
          platform: currentPlatform,
          channel_id: platformChannels[currentPlatform],
          base_id: currentBase,
          target_app_version: currentApp,
          target_resource_version: currentBuild,
          label: currentLabel,
        })
          .then(result => {
            if (serial === id) setPreview(result.data)
          })
          .catch((e: unknown) => {
            if (serial === id) setError(errorMessage(e, '预览失败'))
          })
          .finally(() => {
            if (serial === id) setLoading(false)
          })
      }, 400)
      return () => {
        clearTimeout(timer)
        if (serial === id) serial++
      }
    },
  )

  onSettled(() => () => {
    serial++
  })

  const generate = async () => {
    const currentPreview = preview()
    if (!currentPreview) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await generateManifest({
        platform: platform(),
        channel_id: platformChannels[platform()],
        base_id: base(),
        target_app_version: app(),
        target_resource_version: build(),
        label: label(),
        preview_token: currentPreview.preview_token,
      })
      props.onGenerated(result.data.catalogue)
      setNotice(
        result.data.existed
          ? '相同副本已存在，可在渠道分发方案中选择'
          : '副本已生成，尚未应用。请在渠道分发方案中选择。',
      )
    } catch (e: unknown) {
      setError(errorMessage(e, '生成失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={props.open}
      onClose={() => {
        if (!busy()) props.onClose()
      }}
      title="生成清单副本"
      size="lg"
      footer={
        <>
          <Button variant="secondary" disabled={busy()} onClick={() => props.onClose()}>
            关闭
          </Button>
          <Button
            variant="primary"
            disabled={props.disabled || busy() || loading() || !preview()}
            onClick={() => void generate()}
            loading={busy()}
          >
            <FilePlus2 class="size-4" />
            {busy() ? '正在生成…' : '生成副本（不应用）'}
          </Button>
        </>
      }
    >
      <div class="space-y-4">
        <Field label="平台 / 渠道">
          <Select
            aria-label="生成目标渠道"
            value={platform()}
            disabled={busy()}
            onValueChange={key => {
              setPlatform(key as ResourcePlatform)
              setBase(props.data.profiles.find(r => r.platform === key && r.origin === 'native' && r.ready)?.id || '')
            }}
            options={platformList.map(p => ({ value: p, label: `${platformNames[p]} · ${platformChannels[p]}` }))}
          />
        </Field>
        <Field label="BASE · 仅限已核验原生清单">
          <Select
            aria-label="原生BASE清单"
            value={base()}
            disabled={busy()}
            onValueChange={key => setBase(key)}
            options={bases().map(p => ({ value: p.id, label: p.label }))}
          />
        </Field>
        <div class="grid grid-cols-2 gap-3">
          <Field label="目标安装包版本">
            <Input
              inputmode="numeric"
              maxlength={4}
              value={app()}
              disabled={busy()}
              onInput={e => {
                const next = e.currentTarget.value.replace(/\D/g, '').slice(0, 4)
                e.currentTarget.value = next
                setApp(next)
              }}
            />
          </Field>
          <Field label="目标资源版本">
            <Input
              inputmode="numeric"
              maxlength={4}
              value={build()}
              disabled={busy()}
              onInput={e => {
                const next = e.currentTarget.value.replace(/\D/g, '').slice(0, 4)
                e.currentTarget.value = next
                setBuild(next)
              }}
            />
          </Field>
        </div>
        <Field label="方案名称 · 可选">
          <Input
            maxlength={48}
            placeholder={`兼容 ${app() || '…'}/${build() || '…'}`}
            value={label()}
            disabled={busy()}
            onInput={e => setLabel(e.currentTarget.value)}
          />
        </Field>
        <div class="space-y-2 rounded-xl bg-surface-secondary p-4 text-xs">
          <p class="font-medium">{loading() ? '正在计算最终文件名与MD5…' : '生成预览'}</p>
          {preview() && (
            <>
              <p class="break-all font-mono">{preview()!.assethash}</p>
              <p class="break-all font-mono text-muted">MD5：{preview()!.md5}</p>
              <p class="break-all text-muted">来源：{preview()!.base_assethash}</p>
              <p class="text-muted">
                {preview()!.voice_source} · {(preview()!.size / 1024).toFixed(1)} KiB
              </p>
            </>
          )}
          {!preview() && !loading() && <p class="text-muted">请选择BASE并填写目标版本</p>}
        </div>
        {error() && (
          <p role="alert" class="text-sm text-danger">
            {error()}
          </p>
        )}
        {notice() && (
          <p role="status" class="text-sm text-success">
            {notice()}
          </p>
        )}
      </div>
    </Dialog>
  )
}
