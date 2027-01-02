import type { ApiResponse } from './client'
import { apiRequest } from './client'

export type ResourcePlatform = 'pc' | 'android' | 'ios'

export interface ResourceDownloadSettings {
  max_concurrency: number
  default_concurrency: number
  min_concurrency: number
  max_allowed: number
  max_bandwidth_kibps?: number
  warning: string
}

export async function fetchResourceDownloadSettings(): Promise<ApiResponse<ResourceDownloadSettings>> {
  return apiRequest<ResourceDownloadSettings>('/api/gm/system/resource_download_settings')
}

export async function saveResourceDownloadSettings(
  max_concurrency: number,
  max_bandwidth_kibps: number,
): Promise<ApiResponse<ResourceDownloadSettings>> {
  return apiRequest<ResourceDownloadSettings>('/api/gm/system/resource_download_settings', {
    method: 'POST',
    body: JSON.stringify({ max_concurrency, max_bandwidth_kibps }),
  })
}

export type DownloadScope = 'required' | 'extended' | 'all'
export type DownloadKind = 'assets' | 'voice'
export type VoiceLanguage = 'zh' | 'ja'

interface DownloadTask {
  id: string
  platform: ResourcePlatform
  kind: DownloadKind | 'manifest'
  scope: DownloadScope
  voice_languages?: VoiceLanguage[]
  label: string
  approved: boolean
  state: string
  created_at: number
  message: string
  source: { filename: string; label: string; sha256?: string }
  group_id: string
  progress_percent: number
  speed_bps: number
  wire_bytes: number
  stats: {
    total_files?: number
    total_bytes?: number
    cached_files?: number
    cached_bytes?: number
    needed_files?: number
    needed_bytes?: number
    done_files?: number
    done_bytes?: number
    failed_files?: number
    unresolved_count?: number
    free_bytes?: number
    output_dir?: string
    failures?: { filename: string; error: string }[]
    unresolved_paths?: string[]
  }
}

export interface DownloadQueueData {
  tasks: DownloadTask[]
  parallel_tasks: number
  max_parallel_tasks: number
  paused: boolean
  total_speed_bps: number
  active_group_id: string
  active_task_ids: string[]
  active_files: number
  group_stats: {
    total_files?: number
    total_bytes?: number
    cached_bytes?: number
    done_bytes?: number
    failed_files?: number
  }
  gate: { passive_requests: number; passive_pending: boolean; active_group: boolean }
  file_concurrency: number
  warning: string
}

interface DownloadQueueInput {
  platform: ResourcePlatform
  kind: DownloadKind
  scope: DownloadScope
  filename?: string
  download: boolean
  voice_languages?: VoiceLanguage[]
}

export const fetchDownloadQueue = async () => apiRequest<DownloadQueueData>('/api/gm/system/download_queue')

export async function fetchDownloadCatalogue() {
  return apiRequest<{ files: { platform: ResourcePlatform; filename: string }[] }>(
    '/api/gm/system/download_queue/catalogue',
    {
      cache: 'no-store',
    },
  )
}

export interface EnqueuedDownload {
  task_id: string
  queue: DownloadQueueData
}

export async function enqueueDownload(body: DownloadQueueInput) {
  return apiRequest<EnqueuedDownload>('/api/gm/system/download_queue', { method: 'POST', body: JSON.stringify(body) })
}

export async function operateDownload(action: string, task_id?: string) {
  return apiRequest<DownloadQueueData>('/api/gm/system/download_queue/action', {
    method: 'POST',
    body: JSON.stringify({ action, task_id }),
  })
}

export async function setDownloadQueueSettings(parallel_tasks: number) {
  return apiRequest<DownloadQueueData>('/api/gm/system/download_queue/settings', {
    method: 'POST',
    body: JSON.stringify({ parallel_tasks }),
  })
}

export async function fetchDownloadReport(id: string) {
  return apiRequest<Record<string, unknown>>(`/api/gm/system/download_queue/report/${encodeURIComponent(id)}`)
}
