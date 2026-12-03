import type { ApiResponse } from './client'
import { apiRequest } from './client'

export interface ModuleMountStatus {
  id: string
  name: string
  module: string
  layer: ModuleLayer
  code: string
  status: string
  desc: string
  tone: 'success' | 'warning' | 'danger' | 'accent' | 'default'
  runtime_state: 'serving' | 'error' | 'disabled' | 'loaded' | 'available' | 'unknown'
}

export type ModuleLayer = 'gateway' | 'core_data' | 'economy' | 'gameplay' | 'activities' | 'ai_suite'

interface LinkStateInfo {
  state: 'ready' | 'connected' | 'error' | 'unknown'
  port?: number
  https_port?: number
  udp_port?: number
  desc?: string
}

interface UptimeInfo {
  local_seconds: number
  local_formatted: string
}

interface MonthSignInData {
  year: number
  month: number
  today: number
  signed_days: number[]
  signed_dates?: string[]
  total_signed: number
  is_signed_today: boolean
  uid: number
}

export interface SystemMetricsData {
  timestamp: number
  memory_mb: number
  peak_memory_mb?: number
  net_kbps: number
}

export interface OverviewStatusData {
  server_time?: number
  sdk_link?: LinkStateInfo
  game_link?: LinkStateInfo
  uptime?: UptimeInfo
  platforms?: string[]
  platform_info?: string | null
  modules?: ModuleMountStatus[]
  module_runtime?: { available: string[]; loaded: string[] }
  sign_in?: MonthSignInData
  metrics?: {
    memory_mb: number
    net_kbps: number
  }
  uptime_seconds?: number
  uptime_formatted?: string
  game_port?: number
  gw_port?: number
  host_ip?: string
  default_uid?: number
  save_owner_uid?: number | null
  online_users?: number | null
  total_users?: number | null
  cdn_mode?: 'off' | 'relay' | 'cache'
  capture_enabled?: boolean
  version?: string | null
  db_name?: string
  server_status?: string
  core_status?: string
  network?: {
    host_ip: string
    game_port: number
    gw_port: number
    tcp_clients_count: number
  }
  stats?: {
    total_users: number
    online_users: number
    total_items: number
    total_heroes: number
    capture_enabled: boolean
  }
}

// ===========================================================================
// 状态总览 (/api/gm/overview)
// ===========================================================================

export async function fetchOverviewStatus(): Promise<ApiResponse<OverviewStatusData>> {
  return apiRequest<OverviewStatusData>('/api/gm/overview/status')
}

export async function fetchOverviewLogs(
  limit: number = 100,
  offset?: number,
): Promise<ApiResponse<{ logs: string[]; total: number; server_start_time?: number }>> {
  const query = offset !== undefined ? `limit=${limit}&offset=${offset}` : `limit=${limit}`
  return apiRequest<{ logs: string[]; total: number; server_start_time?: number }>(`/api/gm/overview/logs?${query}`)
}

export async function fetchOverviewMetrics(): Promise<ApiResponse<SystemMetricsData>> {
  return apiRequest<SystemMetricsData>('/api/gm/overview/metrics')
}
