import type {
  DownloadQueueData,
  DownloadTask,
  EnqueuedDownload,
  ResourceDistributionData,
  ResourcePlatform,
  VoiceLanguage,
} from '../../../api/resources'
import { X } from '@lucide/solid'
import { createEffect, createSignal, onSettled, Show } from 'solid-js'
import {
  fetchDownloadCatalogue,
  fetchDownloadQueue,
  fetchDownloadReport,
  operateDownload,
  setDownloadQueueSettings,
} from '../../../api/resources'
import { Section } from '../../../components/layout/Section'
import { Button } from '../../../components/ui/Button'
import { errorMessage } from '../../../lib/errors'
import { platformNames } from '../manifests/platformMeta'
import { DownloadComposer, QueueOverview } from './DownloadComposer'
import { QueueTasks } from './QueueTasks'

export function ResourceDownloadQueue(props: {
  online: boolean
  distribution: ResourceDistributionData | null
  queuedManifest: EnqueuedDownload | null
  prefill: { platform: ResourcePlatform; id: string } | null
  onCatalogueChanged: () => void
}) {
  const [queue, setQueue] = createSignal<DownloadQueueData | null>(null)
  const [files, setFiles] = createSignal<{ platform: ResourcePlatform; filename: string }[]>([])
  const [parallel, setParallel] = createSignal(1)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const [catalogueError, setCatalogueError] = createSignal('')
  const [notice, setNotice] = createSignal('')
  const [manifestResult, setManifestResult] = createSignal<DownloadTask | null>(null)
  const [history, setHistory] = createSignal(false)

  let pending = false
  let queueRequest = 0
  let catalogueRequest = 0
  let previousManifestStates: Map<string, string> | null = null
  let externalQueue: EnqueuedDownload | null = null
  const [manifestSelection, setManifestSelection] = createSignal<{
    platform: ResourcePlatform
    filename: string
    languages: VoiceLanguage[]
  } | null>(null)

  const load = async () => {
    if (!props.online || pending) return
    pending = true
    const id = queueRequest
    try {
      const result = await fetchDownloadQueue()
      if (result.code !== 0) throw new Error(result.msg)
      if (id === queueRequest) setQueue(result.data)
    } catch (e: unknown) {
      if (id === queueRequest) setError(errorMessage(e, '读取下载队列失败'))
    } finally {
      pending = false
    }
  }

  const catalogue = async () => {
    const id = ++catalogueRequest
    try {
      const result = await fetchDownloadCatalogue()
      if (result.code !== 0) throw new Error(result.msg)
      if (id === catalogueRequest) {
        setFiles(result.data.files)
        setCatalogueError('')
      }
    } catch (e: unknown) {
      if (id === catalogueRequest) setCatalogueError(errorMessage(e, '读取已保存清单失败'))
    }
  }

  onSettled(() => {
    if (!props.online) return
    void load()
    void catalogue()
    const timer = setInterval(() => void load(), 1500)
    return () => clearInterval(timer)
  })

  createEffect(
    () => [props.online, queue()] as const,
    ([online, current]) => {
      if (!online || !current) return
      const manifests = current.tasks.filter(task => task.kind === 'manifest')
      const previous = previousManifestStates
      previousManifestStates = new Map(manifests.map(task => [task.id, task.state]))
      if (!previous) return
      const finished = manifests.filter(
        task => (task.state === 'completed' || task.state === 'failed') && previous.get(task.id) !== task.state,
      )
      const latest = finished[finished.length - 1]
      if (latest) {
        setManifestResult(latest)
        setNotice('')
      }
      if (finished.length) {
        void catalogue()
        props.onCatalogueChanged()
      }
    },
  )

  createEffect(
    () => queue()?.parallel_tasks,
    value => {
      if (value) setParallel(value)
    },
  )

  createEffect(
    () => props.queuedManifest,
    enqueued => {
      if (!enqueued || externalQueue === enqueued) return
      externalQueue = enqueued
      queueRequest++
      setQueue(current => {
        if (!current) return enqueued.queue
        if (current.tasks.some(task => task.id === enqueued.task_id)) return current
        const added = enqueued.queue.tasks.find(task => task.id === enqueued.task_id)
        return added ? { ...current, tasks: [...current.tasks, added] } : current
      })
      setHistory(false)
      setManifestResult(null)
      setError('')
      setNotice('清单任务已加入队列，点击「开始下载」确认')
      document.getElementById('active-downloads')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
  )

  const updateQueue = (data: DownloadQueueData) => {
    queueRequest++
    setQueue(data)
  }

  const perform = async (action: string, id?: string) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await operateDownload(action, id)
      if (result.code !== 0) throw new Error(result.msg)
      updateQueue(result.data)
    } catch (e: unknown) {
      setError(errorMessage(e, '任务操作失败'))
    } finally {
      setBusy(false)
    }
  }

  const applyParallel = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await setDownloadQueueSettings(parallel())
      if (result.code !== 0) throw new Error(result.msg)
      updateQueue(result.data)
      setNotice('并行任务数已保存，在途文件完成后更新分组')
    } catch (e: unknown) {
      setError(errorMessage(e, '设置失败'))
    } finally {
      setBusy(false)
    }
  }

  const report = async (id: string) => {
    setError('')
    try {
      const result = await fetchDownloadReport(id)
      if (result.code !== 0) throw new Error(result.msg)
      const url = URL.createObjectURL(new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `资源下载报告_${id.slice(0, 8)}.json`
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e: unknown) {
      setError(errorMessage(e, '导出报告失败'))
    }
  }

  const useManifest = (task: DownloadTask) => {
    const languages = task.for_distribution ? (['zh', 'ja'] as VoiceLanguage[]) : task.voice_languages || []
    setManifestSelection({ platform: task.platform, filename: task.source.filename, languages })
    void catalogue()
    document.getElementById('active-downloads')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <div class="scroll-mt-20" id="active-downloads">
      <Section title="主动下载管理" description="资源属于本台服务器共享缓存；每份配置是一条任务，切换存档不影响下载。">
        <DownloadComposer
          online={props.online}
          distribution={props.distribution}
          files={files()}
          busy={busy()}
          manifestSelection={manifestSelection()}
          prefill={props.prefill}
          onEnqueued={result => {
            updateQueue(result.queue)
            setHistory(false)
            setNotice('已加入队列，确认开始后准备清单')
          }}
          onManifestCleared={() => setManifestResult(null)}
        />
        <Show when={catalogueError()}>
          <p role="alert" class="mt-3 text-sm text-danger">
            清单目录读取失败：{catalogueError()}
          </p>
        </Show>
        {(error() || queue()?.warning) && (
          <p role="alert" class="mt-3 text-sm text-danger">
            {error() || queue()?.warning}
          </p>
        )}
        {notice() && (
          <p role="status" class="mt-3 text-sm text-success">
            {notice()}
          </p>
        )}
        <QueueOverview
          queue={queue()}
          online={props.online}
          busy={busy()}
          parallel={parallel()}
          onParallelChange={setParallel}
          onApplyParallel={() => void applyParallel()}
          onToggleQueue={() => void perform(queue()?.paused ? 'resume_all' : 'pause_all')}
          onRefresh={() => {
            void load()
            void catalogue()
          }}
        />
        <Show when={manifestResult()}>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-secondary p-3 text-sm">
            <p
              role={manifestResult()!.state === 'failed' ? 'alert' : 'status'}
              class={`min-w-0 flex-1 break-all ${manifestResult()!.state === 'failed' ? 'text-danger' : 'text-success'}`}
            >
              {platformNames[manifestResult()!.platform]} · {manifestResult()!.message} ·{' '}
              {manifestResult()!.source.filename}
            </p>
            {manifestResult()!.state === 'completed' && (
              <Button
                size="sm"
                variant="secondary"
                disabled={!props.online || busy()}
                onClick={() => useManifest(manifestResult()!)}
              >
                用此清单配置下载
              </Button>
            )}
            <Button size="sm" variant="ghost" aria-label="关闭清单任务提示" onClick={() => setManifestResult(null)}>
              <X class="size-4" />
            </Button>
          </div>
        </Show>
        <QueueTasks
          queue={queue()}
          history={history()}
          busy={busy()}
          online={props.online}
          onHistoryChange={setHistory}
          onOperate={(action, id) => void perform(action, id)}
          onReport={id => void report(id)}
          onUseManifest={useManifest}
        />
      </Section>
    </div>
  )
}
