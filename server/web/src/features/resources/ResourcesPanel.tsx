import { PageHeader } from '../../components/layout/PageHeader'
import { useServer } from '../../state/server'
import { ResourceDownloadControls } from './downloads/ResourceDownloadControls'
import { ResourceDownloadQueue } from './downloads/ResourceDownloadQueue'
import { ResourceStorage } from './storage/ResourceStorage'

export default function ResourcesPanel() {
  const server = useServer()

  return (
    <div class="space-y-5">
      <PageHeader
        title="资源分发"
        description="Build 334 共享资源下载与存储管理，下载任务统一排队，对本台服务器全部存档生效。"
        actions={<ResourceStorage online={server.isOnline()} />}
      />
      <ResourceDownloadControls online={server.isOnline()} />
      <ResourceDownloadQueue online={server.isOnline()} />
    </div>
  )
}
