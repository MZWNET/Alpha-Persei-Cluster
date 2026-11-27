import type { ApiResponse } from './client'
import type { ResourcePlatform } from './resources'
import { apiRequest } from './client'

// ===========================================================================
// 服务运维设置 (/api/gm/server)
// ===========================================================================

export async function backupDatabase(): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/server/backup_db', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function toggleCapture(
  enabled?: boolean,
  mode?: 'off' | 'relay' | 'cache',
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/server/toggle_capture', {
    method: 'POST',
    body: JSON.stringify({ enabled, mode }),
  })
}

export async function hotReloadServer(): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/server/hot_reload', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

// ===========================================================================
// iOS 229 开放 PAY 开关 (/api/gm/system/pay_switch)
// ===========================================================================

export interface PaySwitchData {
  ios_pay_enabled: boolean
  res_version: string
  client_platform: string
  is_eligible: boolean
}

export async function fetchPaySwitch(): Promise<ApiResponse<PaySwitchData>> {
  return apiRequest<PaySwitchData>('/api/gm/system/pay_switch')
}

export async function setPaySwitch(enabled: boolean): Promise<ApiResponse<PaySwitchData>> {
  return apiRequest<PaySwitchData>('/api/gm/system/pay_switch', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  })
}

// ===========================================================================
// 启动参数与运行调谐配置 (/api/gm/system/launch_config)
// ===========================================================================

interface ReplayMaterialItem {
  name: string
  path: string
  has_https: boolean
  has_tcp: boolean
}

export interface LaunchOptions {
  log_level: 'INFO' | 'DEBUG' | 'WARN' | 'ERROR'
  replay_enabled: boolean
  replay_path: string
  host_ip: string
  https_port: number
  http_port: number
  web_bind: string
  gw_port: number
  game_port: number
  battle_port: number
  dns: boolean
  dns_upstream: string[]
  cdn_mode: 'off' | 'relay' | 'cache'
  db_path: string
  client_assets_dir: string
}

export interface LaunchConfigData extends LaunchOptions {
  active: LaunchOptions
  supervisor: '' | 'cli' | 'windows' | 'systemd'
  restart_pending: boolean
  available_replays?: ReplayMaterialItem[]
  has_replay_material?: boolean
  detected_host_ip?: string
}

export async function fetchLaunchConfig(): Promise<ApiResponse<LaunchConfigData>> {
  return apiRequest<LaunchConfigData>('/api/gm/system/launch_config')
}

export async function saveLaunchConfig(
  data: Partial<LaunchOptions> & { restart?: boolean },
): Promise<ApiResponse<LaunchConfigData>> {
  return apiRequest<LaunchConfigData>('/api/gm/system/launch_config', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export interface ResourceStorageData {
  root: string
  root_selected: boolean
  directories: Record<ResourcePlatform, string>
  read_roots: string[]
  config_path: string
  recommended_root: string
  free_bytes: number | null
  server_os: string
  overridden: boolean
  warning: string
}
export interface ServerDirectoryData {
  path: string
  parent: string | null
  directories: { name: string; path: string }[]
  roots: string[]
  truncated: boolean
}
export const fetchResourceStorage = async () => apiRequest<ResourceStorageData>('/api/gm/system/resource_storage')
export async function saveResourceStorage(root: string) {
  return apiRequest<ResourceStorageData>('/api/gm/system/resource_storage', {
    method: 'POST',
    body: JSON.stringify({ root }),
  })
}
export async function browseResourceStorage(path = '') {
  return apiRequest<ServerDirectoryData>(`/api/gm/system/resource_storage/browse?path=${encodeURIComponent(path)}`)
}
