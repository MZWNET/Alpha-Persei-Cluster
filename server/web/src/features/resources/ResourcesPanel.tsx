import type { EnqueuedDownload, ResourceDistributionData, ResourcePlatform } from '../../api/resources'
import { RefreshCw } from '@lucide/solid'
import { createEffect, createSignal, Show } from 'solid-js'
import { fetchResourceDistribution } from '../../api/resources'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { Tabs } from '../../components/ui/Tabs'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'
import { ResourceDownloadControls } from './downloads/ResourceDownloadControls'
import { ResourceDownloadQueue } from './downloads/ResourceDownloadQueue'
import { DistributionPresets } from './manifests/DistributionPresets'
import { ResourceManifestManager } from './manifests/ManifestManager'
import { OfficialResourceProbe } from './probe/OfficialResourceProbe'
import { ResourceStorage } from './storage/ResourceStorage'

export default function ResourcesPanel() {
  const server = useServer()
  const [distribution, setDistribution] = createSignal<ResourceDistributionData | null>(null)
  const [error, setError] = createSignal('')
  const [queuedManifest, setQueuedManifest] = createSignal<EnqueuedDownload | null>(null)
  const [activeTab, setActiveTab] = createSignal('channels')
  const [downloadPrefill, setDownloadPrefill] = createSignal<{ platform: ResourcePlatform; id: string } | null>(null)

  const queueManifest = (result: EnqueuedDownload) => {
    setQueuedManifest(result)
    setActiveTab('downloads')
  }

  const distributionFallback = () => (
    <Show when={!error()}>
      <p class="text-muted">{server.isOnline() ? '正在读取资源分发配置…' : '请先启动服务器'}</p>
    </Show>
  )

  const load = async () => {
    setError('')
    try {
      const result = await fetchResourceDistribution()
      if (result.code !== 0) throw new Error(result.msg)
      setDistribution(result.data)
    } catch (e: unknown) {
      setError(errorMessage(e, '读取资源分发配置失败'))
    }
  }

  createEffect(
    () => [server.isOnline(), server.resVersionInfo()?.current_version] as const,
    () => {
      if (server.isOnline()) void load()
    },
  )

  return (
    <div class="space-y-5">
      <PageHeader
        title="资源分发"
        description="按渠道管理清单与共享资源，下载任务统一排队。配置对本台服务器全部存档生效。"
        actions={
          <>
            <ResourceStorage online={server.isOnline()} />
            <Button variant="secondary" disabled={!server.isOnline()} onClick={() => void load()}>
              <RefreshCw class="size-4" />
              刷新配置
            </Button>
          </>
        }
      />
      <Show when={error()}>
        <p role="alert" class="text-danger">
          {error()}
        </p>
      </Show>
      <Tabs
        items={[
          { id: 'channels', label: '渠道分发' },
          { id: 'downloads', label: '资源下载' },
          { id: 'manifests', label: '清单与更新' },
        ]}
        active={activeTab()}
        onChange={setActiveTab}
      />
      <div role="tabpanel" aria-label="渠道分发" hidden={activeTab() !== 'channels'} class="space-y-5">
        <Show when={distribution()} fallback={distributionFallback()}>
          {data => (
            <DistributionPresets
              data={data()}
              onSaved={setDistribution}
              onQueued={queueManifest}
              disabled={!server.isOnline()}
              downloadControls={<ResourceDownloadControls online={server.isOnline()} progress={null} />}
            />
          )}
        </Show>
      </div>
      <div role="tabpanel" aria-label="资源下载" hidden={activeTab() !== 'downloads'}>
        <ResourceDownloadQueue
          online={server.isOnline()}
          distribution={distribution()}
          queuedManifest={queuedManifest()}
          prefill={downloadPrefill()}
          onCatalogueChanged={() => void load()}
        />
      </div>
      <div role="tabpanel" aria-label="清单与更新" hidden={activeTab() !== 'manifests'} class="space-y-5">
        <Show when={distribution()} fallback={distributionFallback()}>
          {data => (
            <ResourceManifestManager
              data={data()}
              onSaved={setDistribution}
              disabled={!server.isOnline()}
              onQuickDownload={(platform, id) => {
                setDownloadPrefill({ platform, id })
                setActiveTab('downloads')
              }}
            />
          )}
        </Show>
        <OfficialResourceProbe online={server.isOnline()} onQueued={queueManifest} />
      </div>
    </div>
  )
}
