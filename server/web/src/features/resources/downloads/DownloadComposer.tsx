import type {
  CheckUpdateData,
  DownloadKind,
  DownloadQueueData,
  DownloadScope,
  EnqueuedDownload,
  ResourceDistributionData,
  ResourcePlatform,
  VoiceLanguage,
} from '../../../api/resources'
import { Pause, Play, Plus, RefreshCw, Search } from '@lucide/solid'
import { For, Show, createEffect, createSignal } from 'solid-js'
import { checkOfficialUpdate, enqueueDownload, enqueueOfficialManifest } from '../../../api/resources'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Checkbox } from '../../../components/ui/Checkbox'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Progress } from '../../../components/ui/Progress'
import { errorMessage } from '../../../lib/errors'
import { platformNames, platformList } from '../manifests/platformMeta'

const scopes: Record<DownloadScope, string> = { required: '必须', extended: '扩展', all: '全部' }
const voiceNames: Record<VoiceLanguage, string> = { zh: '中文', ja: '日语' }
type DownloadMode = DownloadKind | 'assets-with-voice'
const modeOptions = [
  { value: 'assets', label: '仅下载资产' },
  { value: 'assets-with-voice', label: '下载资产和语音' },
  { value: 'voice', label: '仅下载语音' },
  { value: 'manifest', label: '仅准备官方清单' },
]

export function DownloadComposer(props: {
  online: boolean
  distribution: ResourceDistributionData | null
  files: { platform: ResourcePlatform; filename: string }[]
  busy?: boolean
  manifestSelection: { platform: ResourcePlatform; filename: string; languages: VoiceLanguage[] } | null
  prefill: { platform: ResourcePlatform; id: string } | null
  onEnqueued: (result: EnqueuedDownload) => void
  onManifestCleared: () => void
}) {
  const [platform, setPlatform] = createSignal<ResourcePlatform>('pc')
  const [mode, setMode] = createSignal<DownloadMode>('assets')
  const [voiceLanguages, setVoiceLanguages] = createSignal<VoiceLanguage[]>([])
  const [official, setOfficial] = createSignal<CheckUpdateData | null>(null)
  const [checking, setChecking] = createSignal(false)
  const [checkError, setCheckError] = createSignal('')
  const [scope, setScope] = createSignal<DownloadScope>('all')
  const [composerError, setComposerError] = createSignal('')
  const [composerBusy, setComposerBusy] = createSignal(false)
  const busy = () => Boolean(props.busy) || composerBusy()
  const [preferredFile, setPreferredFile] = createSignal('')
  const [selected, setSelected] = createSignal('')

  let chosenSource = false
  let appliedPreferred = false

  const kind = (): DownloadKind => {
    const current = mode()
    return current === 'assets-with-voice' ? 'assets' : current
  }
  const needsVoice = () => mode() === 'voice' || mode() === 'assets-with-voice'
  const officialFilename = () => (official()?.platform === platform() ? official()!.remote_assethash : '')
  const profiles = () =>
    props.distribution?.profiles.filter(p => p.platform === platform() && p.ready && !p.removed) || []
  const options = () => [
    ...profiles().map(p => ({ key: `p:${p.id}`, label: p.label })),
    ...props.files.filter(f => f.platform === platform()).map(f => ({ key: `f:${f.filename}`, label: f.filename })),
  ]

  const syncSelection = () => {
    if (appliedPreferred && options().some(o => o.key === preferredFile())) {
      setSelected(preferredFile())
      setPreferredFile('')
      appliedPreferred = false
      chosenSource = true
      return
    }
    const effective = props.distribution?.platforms[platform()].effective_id
    if (!chosenSource && effective && options().some(o => o.key === `p:${effective}`)) {
      setSelected(`p:${effective}`)
      chosenSource = true
      return
    }
    if (!options().some(o => o.key === selected())) setSelected(options()[0]?.key || '')
  }

  createEffect(
    () => [platform(), props.distribution, props.files] as const,
    () => {
      syncSelection()
    },
  )

  createEffect(
    () => props.manifestSelection,
    preferred => {
      if (!preferred) return
      const languages = preferred.languages
      setPlatform(preferred.platform)
      setMode(languages.length ? 'assets-with-voice' : 'assets')
      setOfficial(null)
      setCheckError('')
      setVoiceLanguages(languages)
      setPreferredFile(`f:${preferred.filename}`)
      setSelected(`f:${preferred.filename}`)
      appliedPreferred = true
      chosenSource = true
    },
  )

  createEffect(
    () => props.prefill,
    preferred => {
      if (!preferred) return
      setPlatform(preferred.platform)
      setMode('assets')
      setOfficial(null)
      setCheckError('')
      setPreferredFile(`p:${preferred.id}`)
      setSelected(`p:${preferred.id}`)
      appliedPreferred = true
      chosenSource = true
    },
  )

  const checkManifest = async () => {
    if (!props.online || busy() || checking()) return
    setChecking(true)
    setOfficial(null)
    setCheckError('')
    try {
      const response = await checkOfficialUpdate(platform())
      if (response.code !== 0 || !response.data.remote_assethash || response.data.platform !== platform()) {
        throw new Error(response.code !== 0 ? response.msg : '官方接口未返回本渠道的主清单')
      }
      setOfficial(response.data)
    } catch (e: unknown) {
      setCheckError(errorMessage(e, '检查更新失败'))
    } finally {
      setChecking(false)
    }
  }

  const add = async () => {
    if (
      !props.online ||
      props.busy ||
      checking() ||
      (kind() === 'manifest' ? !officialFilename() : !selected()) ||
      (needsVoice() && !voiceLanguages().length)
    ) {
      return
    }
    setComposerBusy(true)
    setComposerError('')
    props.onManifestCleared()
    try {
      const result =
        kind() === 'manifest'
          ? await enqueueOfficialManifest(platform(), officialFilename(), voiceLanguages())
          : await enqueueDownload({
              platform: platform(),
              kind: kind(),
              scope: scope(),
              download: false,
              voice_languages: needsVoice() ? voiceLanguages() : [],
              ...(selected().startsWith('p:')
                ? { profile_id: selected().slice(2) }
                : { filename: selected().slice(2) }),
            })
      if (result.code !== 0) throw new Error(result.msg)
      props.onEnqueued(result.data)
    } catch (e: unknown) {
      setComposerError(errorMessage(e, '添加任务失败'))
    } finally {
      setComposerBusy(false)
    }
  }

  const toggleVoice = (lang: VoiceLanguage, checked: boolean) => {
    setVoiceLanguages(current => (checked ? [...current, lang] : current.filter(value => value !== lang)))
  }

  return (
    <Card class="space-y-4 p-5">
      <div class={`grid gap-4 ${kind() === 'manifest' ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
        <Field label="渠道">
          <Select
            aria-label="下载渠道"
            value={platform()}
            disabled={props.busy || checking()}
            onValueChange={key => {
              if (key && key !== platform()) {
                chosenSource = false
                setPreferredFile('')
                setSelected('')
                setOfficial(null)
                setCheckError('')
                setPlatform(key as ResourcePlatform)
              }
            }}
            options={platformList.map(p => ({ value: p, label: platformNames[p] }))}
          />
        </Field>
        <Field label="任务类型">
          <Select
            aria-label="下载任务类型"
            value={mode()}
            disabled={props.busy || checking()}
            onValueChange={key => setMode(key as DownloadMode)}
            options={modeOptions}
          />
        </Field>
        <Show when={kind() !== 'manifest'}>
          <div class="space-y-2">
            <span class="text-sm font-medium text-foreground">下载范围</span>
            <div class="flex gap-2">
              <For each={['required', 'extended', 'all'] as const}>
                {s => (
                  <Button
                    size="sm"
                    variant={scope() === s ? 'primary' : 'secondary'}
                    disabled={busy()}
                    aria-pressed={scope() === s ? 'true' : 'false'}
                    onClick={() => setScope(s)}
                  >
                    {scopes[s]}
                  </Button>
                )}
              </For>
            </div>
          </div>
        </Show>
      </div>
      {kind() === 'manifest' ? (
        <div class="space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">官方主清单</p>
              <Show when={officialFilename()}>
                <p class="text-sm text-muted">
                  {official()?.remote_app_version} / {official()?.remote_version}
                  {official()?.remote_manifest_present &&
                    (official()!.remote_manifest_valid ? ' · 主清单已保存' : ' · 同名清单校验失败')}
                </p>
                <p class="break-all font-mono text-xs text-muted">{officialFilename()}</p>
              </Show>
            </div>
            <Button
              variant="secondary"
              disabled={!props.online || props.busy || checking()}
              onClick={() => void checkManifest()}
            >
              <Search class="size-4" />
              {checking() ? '正在检查…' : officialFilename() ? '重新检查更新' : '检查更新'}
            </Button>
          </div>
          {checkError() && (
            <p role="alert" class="text-sm text-danger">
              {checkError()}
            </p>
          )}
        </div>
      ) : (
        <Field label="清单方案 / 已保存文件">
          <Select
            class="w-full"
            aria-label="下载蓝图清单"
            value={selected()}
            disabled={props.busy || !options().length}
            onValueChange={key => {
              chosenSource = true
              setPreferredFile('')
              setSelected(key)
            }}
            options={options().map(o => ({ value: o.key, label: o.label }))}
          />
        </Field>
      )}
      <Show when={kind() === 'manifest' || needsVoice()}>
        <fieldset class="space-y-2">
          <legend class="text-sm font-medium">{kind() === 'manifest' ? '同时准备语音清单' : '语种'}</legend>
          <div class="flex flex-wrap gap-5">
            <For each={['zh', 'ja'] as const}>
              {lang => (
                <label class="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={voiceLanguages().includes(lang)}
                    disabled={busy()}
                    onCheckedChange={checked => toggleVoice(lang, checked)}
                  />
                  {voiceNames[lang]}
                </label>
              )}
            </For>
          </div>
        </fieldset>
      </Show>
      <Show when={kind() !== 'manifest'}>
        <p class="text-xs leading-relaxed text-muted">
          必须包含延后名单以外的对象，扩展包含命中延后名单的对象，全部覆盖所选清单列出的对象。分析会校验当前目标目录的库存。
        </p>
      </Show>
      {composerError() && (
        <p role="alert" class="text-sm text-danger">
          {composerError()}
        </p>
      )}
      <div class="flex flex-wrap justify-end gap-2">
        <Button
          variant="primary"
          disabled={
            !props.online ||
            props.busy ||
            checking() ||
            (kind() === 'manifest' ? !officialFilename() : !selected()) ||
            (needsVoice() && !voiceLanguages().length)
          }
          onClick={() => void add()}
        >
          {kind() === 'manifest' ? (
            <>
              <Plus class="size-4" />
              将清单加入队列
            </>
          ) : (
            <>
              <Search class="size-4" />
              分析并加入队列
            </>
          )}
        </Button>
      </div>
      <p class="text-right text-xs text-muted">入队后不会自动下载，确认任务后点击“开始下载”。</p>
    </Card>
  )
}

export function QueueOverview(props: {
  queue: DownloadQueueData | null
  online: boolean
  busy: boolean
  parallel: number
  onParallelChange: (value: number) => void
  onApplyParallel: () => void
  onToggleQueue: () => void
  onRefresh: () => void
}) {
  const size = (value = 0) =>
    value >= 1024 ** 3
      ? `${(value / 1024 ** 3).toFixed(2)} GiB`
      : value >= 1024 ** 2
        ? `${(value / 1024 ** 2).toFixed(1)} MiB`
        : `${(value / 1024).toFixed(1)} KiB`
  const canToggleQueue = () =>
    Boolean(
      props.queue?.tasks.some(task =>
        props.queue!.paused
          ? task.state === 'paused' || task.state === 'queued'
          : ['queued', 'waiting_passive', 'indexing', 'downloading'].includes(task.state),
      ),
    )
  const groupProgress = () => {
    const queue = props.queue
    if (!queue?.active_group_id) return 0
    return queue.group_stats.total_bytes
      ? Math.min(
          100,
          (100 * ((queue.group_stats.cached_bytes || 0) + (queue.group_stats.done_bytes || 0))) /
            queue.group_stats.total_bytes,
        )
      : 0
  }

  return (
    <Card class="space-y-4 p-5">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p class="text-xs text-muted">队列总下载速度</p>
          <p class="text-2xl font-semibold tabular-nums">{size(props.queue?.total_speed_bps)} /s</p>
          <p class="mt-1 text-xs text-muted">
            当前组 {props.queue?.active_task_ids.length || 0} 条 · 在途 {props.queue?.active_files || 0} /{' '}
            {props.queue?.file_concurrency || 32} 路
          </p>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <div class="space-y-1">
            <span class="text-sm font-medium text-foreground">并行任务数</span>
            <div class="flex gap-1">
              <Button
                variant="secondary"
                size="sm"
                aria-label="减少并行任务数"
                disabled={props.busy}
                onClick={() => props.onParallelChange(props.parallel - 1)}
              >
                −
              </Button>
              <Input
                type="number"
                aria-label="并行任务数"
                class="w-20 text-center"
                min={1}
                max={8}
                value={props.parallel}
                disabled={props.busy}
                onInput={e => {
                  const next = Number(e.currentTarget.value)
                  if (Number.isFinite(next)) props.onParallelChange(next)
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                aria-label="增加并行任务数"
                disabled={props.busy}
                onClick={() => props.onParallelChange(props.parallel + 1)}
              >
                +
              </Button>
            </div>
          </div>
          <Button
            variant="secondary"
            disabled={!props.online || props.busy || props.parallel === props.queue?.parallel_tasks}
            onClick={props.onApplyParallel}
          >
            应用
          </Button>
          <Button
            variant="secondary"
            disabled={!props.online || props.busy || !canToggleQueue()}
            onClick={props.onToggleQueue}
          >
            {props.queue?.paused ? <Play class="size-4" /> : <Pause class="size-4" />}
            {props.queue?.paused ? '全部继续' : '全部暂停'}
          </Button>
          <IconButton label="刷新下载队列" variant="ghost" onClick={props.onRefresh} disabled={!props.online}>
            <RefreshCw class="size-4" />
          </IconButton>
        </div>
      </div>
      <Show when={props.queue?.active_group_id}>
        <div class="space-y-1">
          <p class="text-xs text-muted">当前执行组 · 共享对象去重统计</p>
          <Progress aria-label="当前执行组进度" value={groupProgress()} />
        </div>
      </Show>
      <Show when={props.queue?.gate.passive_pending}>
        <p role="status" class="text-sm text-warning">
          客户端正在回源下载。主动任务等待，释放后再建立或更新索引。
        </p>
      </Show>
      <Show when={props.queue?.paused}>
        <p role="status" class="text-sm text-muted">
          队列已暂停。点击「全部继续」恢复调度。
        </p>
      </Show>
    </Card>
  )
}
