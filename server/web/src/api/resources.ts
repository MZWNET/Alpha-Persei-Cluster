import type { ApiResponse } from './client'
import { apiRequest } from './client'

// ===========================================================================
// 客户端资源版本管理 (/api/gm/system/res_version)
// ===========================================================================

interface ResVersionDetail {
  name: string
  asset_hash: string
  voice_list_file: string
  asset_count: number
  desc: string
}

export interface ResVersionData {
  current_version: string
  version_name: string
  asset_hash: string
  voice_list_file: string
  asset_count: number
  supported_versions: string[]
  details: Record<string, ResVersionDetail>
}

export async function fetchResVersion(): Promise<ApiResponse<ResVersionData>> {
  return apiRequest<ResVersionData>('/api/gm/system/res_version')
}

export async function switchResVersion(version: string): Promise<ApiResponse<ResVersionData>> {
  return apiRequest<ResVersionData>('/api/gm/system/res_version', {
    method: 'POST',
    body: JSON.stringify({ version }),
  })
}

export type ResourcePlatform = 'pc' | 'android' | 'ios'
export interface ManifestProfile {
  id: string
  platform: ResourcePlatform
  channel_id: string
  origin: 'native' | 'derived'
  label: string
  app_version: string
  resource_version: string
  version_name: string
  assethash: string
  md5: string
  base_id: string | null
  base_label: string
  base_assethash: string
  base_sha256: string
  base_resource_version?: string
  ready: boolean
  error: string
  removed: boolean
  created_at: number
  registered_at?: number
  voice_source: string
}
export interface ChannelManifestSelection {
  selected_id: string
  fallback_id: string
  app_version?: string
}
export interface ResourceDistributionData {
  gameplay_version: string
  scope: 'server'
  native_only_base: boolean
  operation_notice?: string
  profiles: ManifestProfile[]
  saved_downloads?: { platform: ResourcePlatform; filename: string }[]
  platforms: Record<
    ResourcePlatform,
    ChannelManifestSelection & {
      channel_id: string
      effective_id: string
      effective: ManifestProfile
      latest_native_id: string
      fallback_active: boolean
      notice: string
      app_version?: string
    }
  >
}
export interface ManifestGenerateInput {
  platform: ResourcePlatform
  channel_id: string
  base_id: string
  target_app_version: string
  target_resource_version: string
  label: string
}
export interface ManifestPreview {
  platform: ResourcePlatform
  channel_id: string
  base_id: string
  base_label: string
  base_assethash: string
  base_sha256: string
  app_version: string
  resource_version: string
  version_name: string
  label: string
  assethash: string
  md5: string
  size: number
  preview_token: string
  voice_files: string[]
  voice_source: string
}
export async function fetchResourceDistribution(): Promise<ApiResponse<ResourceDistributionData>> {
  return apiRequest('/api/gm/system/resource_distribution', { cache: 'no-store' })
}
export async function saveResourceDistribution(
  selections: Partial<Record<ResourcePlatform, ChannelManifestSelection>>,
): Promise<ApiResponse<ResourceDistributionData>> {
  return apiRequest('/api/gm/system/resource_distribution', {
    method: 'POST',
    body: JSON.stringify({ selections }),
  })
}
export async function previewManifest(input: ManifestGenerateInput): Promise<ApiResponse<ManifestPreview>> {
  return apiRequest('/api/gm/system/resource_manifests/preview', { method: 'POST', body: JSON.stringify(input) })
}
export async function generateManifest(input: ManifestGenerateInput & { preview_token: string }): Promise<
  ApiResponse<{
    profile: ManifestProfile
    catalogue: ResourceDistributionData
    existed: boolean
  }>
> {
  return apiRequest('/api/gm/system/resource_manifests/generate', { method: 'POST', body: JSON.stringify(input) })
}
export async function removeManifest(id: string): Promise<ApiResponse<ResourceDistributionData>> {
  return apiRequest('/api/gm/system/resource_manifests/remove', { method: 'POST', body: JSON.stringify({ id }) })
}
export type ManifestDeleteInput = { id: string } | { platform: ResourcePlatform; filename: string }
export type ManifestDeleteResult =
  | { kind: 'derived' | 'purged'; id: string; catalogue: ResourceDistributionData }
  | { kind: 'saved'; platform: ResourcePlatform; filename: string; recycled_files: string[]; retained_voice: string[] }
export async function deleteManifest(input: ManifestDeleteInput): Promise<ApiResponse<ManifestDeleteResult>> {
  return apiRequest('/api/gm/system/resource_manifests/delete', { method: 'POST', body: JSON.stringify(input) })
}
export async function restoreManifest(id: string): Promise<ApiResponse<ResourceDistributionData>> {
  return apiRequest('/api/gm/system/resource_manifests/restore', { method: 'POST', body: JSON.stringify({ id }) })
}

export interface ClientInstallation {
  game_dir: string
  version: string
  app_version: string
}
export async function inspectClientInstallation(input: { path: string } | { scan_shortcuts: true }) {
  return apiRequest<{ installations: ClientInstallation[] }>('/api/gm/system/client_installation', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

// ===========================================================================
// 官方上游更新检测与下载同步 (/api/gm/system/check_update)
// ===========================================================================

interface ManifestDiffFile {
  path: string
  old_hash?: string
  old_size?: number
  new_hash?: string
  new_size?: number
  size_diff?: number
}

interface DiffSummaryData {
  added_count: number
  added_total_bytes: number
  removed_count: number
  modified_count: number
  modified_total_bytes: number
  total_download_bytes: number
  total_download_mb: number
  modified_files: ManifestDiffFile[]
  added_files: ManifestDiffFile[]
  removed_files: ManifestDiffFile[]
}

export interface CheckUpdateData {
  success: boolean
  diff_ready?: boolean
  diff_error?: string
  has_update: boolean
  platform: string
  channel_id: string
  local_version: string
  local_version_name: string
  local_app_version: string
  local_assethash: string
  remote_version: string
  remote_version_name: string
  remote_app_version: string
  remote_assethash: string
  remote_manifest_present?: boolean
  remote_manifest_valid?: boolean
  remote_install_version: string
  remote_candidates: {
    type: string
    platform: string
    channel_id: string
    app_version: string
    version: string
    version_name: string
    assethash: string
    download_url: string
  }[]
  total_local_assets: number
  total_remote_assets: number
  diff_summary: DiffSummaryData
}

export interface UpdateProgressData {
  status: 'idle' | 'checking' | 'downloading' | 'cancelling' | 'cancelled' | 'registering' | 'completed' | 'error'
  progress_percent: number
  current_file: string
  downloaded_files: number
  total_files: number
  downloaded_bytes: number
  total_bytes: number
  speed_kbps: number
  message: string
  error: string | null
  target_version: string
  version_name: string
  diff_summary: DiffSummaryData | null
  active_downloads?: number
  max_concurrency?: number
}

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

export async function checkOfficialUpdate(platform = 'pc'): Promise<ApiResponse<CheckUpdateData>> {
  return apiRequest<CheckUpdateData>(`/api/gm/system/check_update?platform=${platform}`, { cache: 'no-store' })
}

export type DownloadScope = 'required' | 'extended' | 'all'
export type DownloadKind = 'assets' | 'voice' | 'manifest'
export type VoiceLanguage = 'zh' | 'ja'
export interface DownloadTask {
  id: string
  platform: ResourcePlatform
  kind: DownloadKind
  scope: DownloadScope
  voice_languages?: VoiceLanguage[]
  for_distribution?: boolean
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
export interface DownloadQueueInput {
  platform: ResourcePlatform
  kind: DownloadKind
  scope: DownloadScope
  profile_id?: string
  filename?: string
  download: boolean
  voice_languages?: VoiceLanguage[]
  for_distribution?: boolean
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
export async function enqueueOfficialManifest(
  platform: ResourcePlatform,
  filename: string,
  voice_languages: VoiceLanguage[] = [],
) {
  return enqueueDownload({ platform, filename, kind: 'manifest', scope: 'all', download: false, voice_languages })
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
