import type { DownloadQueueData, ResourcePlatform } from '../../../api/resources'
import { createEffect, createSignal, Show } from 'solid-js'
import {
  fetchDownloadCatalogue,
  fetchDownloadQueue,
  fetchDownloadReport,
  operateDownload,
  setDownloadQueueSettings,
} from '../../../api/resources'
import { Section } from '../../../components/layout/Section'
import { errorMessage } from '../../../lib/errors'
import { DownloadComposer, QueueOverview } from './DownloadComposer'
import { QueueTasks } from './QueueTasks'

export function ResourceDownloadQueue(props: { online: boolean }) {
  const [queue, setQueue] = createSignal<DownloadQueueData | null>(null)
  const [files, setFiles] = createSignal<{ platform: ResourcePlatform; filename: string }[]>([])
  const [parallel, setParallel] = createSignal(1)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const [catalogueError, setCatalogueError] = createSignal('')
  const [notice, setNotice] = createSignal('')
  const [history, setHistory] = createSignal(false)

  let pending = false
  let queueRequest = 0
  let catalogueRequest = 0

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

  createEffect(
    () => props.online,
    online => {
      if (!online) return
      void load()
      void catalogue()
      const timer = setInterval(() => void load(), 1500)
      return () => clearInterval(timer)
    },
  )

  createEffect(
    () => queue()?.parallel_tasks,
    value => {
      if (value) setParallel(value)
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

  return (
    <div class="scroll-mt-20" id="active-downloads">
      <Section title="主动下载管理" description="资源属于本台服务器共享缓存；每份配置是一条任务，切换存档不影响下载。">
        <DownloadComposer
          online={props.online}
          files={files()}
          busy={busy()}
          onEnqueued={result => {
            updateQueue(result.queue)
            setHistory(false)
            setNotice('已加入队列，分析完成后点击「开始下载」')
          }}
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
        <QueueTasks
          queue={queue()}
          history={history()}
          busy={busy()}
          online={props.online}
          onHistoryChange={setHistory}
          onOperate={(action, id) => void perform(action, id)}
          onReport={id => void report(id)}
        />
      </Section>
    </div>
  )
}
