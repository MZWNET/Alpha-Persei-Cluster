import type { ApiResponse } from './client'
import { apiRequest, getActiveUid } from './client'

export interface GachaModelSettings {
  mode: 0 | 1 | 2 | 3
  legacy_base: number
  main_base: number
  main_target: number
  main_margin: number
  anchor_legacy: boolean
  feedback_strength: number
  feedback_bias: number
}

export async function fetchGachaModel(signal?: AbortSignal) {
  return apiRequest<GachaModelSettings>('/api/gm/gacha/model', { signal: signal ?? null })
}

export interface GachaModelRange {
  minimum: number
  maximum: number
}

export async function fetchGachaModelRange(base: number, anchorLegacy: boolean, signal: AbortSignal) {
  const query = new URLSearchParams({ main_base: String(base), anchor_legacy: anchorLegacy ? '1' : '0' })
  return apiRequest<GachaModelRange>(`/api/gm/gacha/model/range?${query}`, { signal })
}

export async function saveGachaModel(settings: GachaModelSettings) {
  return apiRequest<GachaModelSettings>('/api/gm/gacha/model', {
    method: 'POST',
    body: JSON.stringify(settings),
  })
}

export interface GachaPoolEntry {
  id: number
  pool_id: number
  name: string
  pool_name: string
  hero_name: string
  type: string
  type_label: string
  enabled: boolean
  active: boolean
  pity_cap: number
  activity_id: number
  grade: 'A' | 'B' | 'C' | string
  hero_id?: number
  order?: number
  min_version?: string
  is_version_locked?: boolean
}

export interface PityGroupState {
  pool_group: string
  since_ssr: number
  since_sr: number
  total_draws: number
  up_id?: number
  is_up_guaranteed: number
  pity_cap: number
}

export interface DrawRecordItem {
  id: number
  pool_id: number
  pool_group: string
  item_id: number
  item_name: string
  item_num: number
  rare: 'SSR' | 'SR' | 'R' | string
  type?: 'hero' | 'servant' | string
  img: string
  draw_ts: number
  draw_time: string
}

export interface GachaOverviewData {
  pools: GachaPoolEntry[]
  total: number
  active_count: number
  active_pool_ids: number[]
  pity_states: {
    hero_precision_90: PityGroupState
    hero_precision_70: PityGroupState
    hero_standard_70: PityGroupState
    weapon_servant_70: PityGroupState
    [key: string]: PityGroupState
  }
  history_by_group?: {
    hero_precision_90?: DrawRecordItem[]
    hero_precision_70?: DrawRecordItem[]
    hero_standard_70?: DrawRecordItem[]
    weapon_servant_70?: DrawRecordItem[]
    [key: string]: DrawRecordItem[] | undefined
  }
  uid: number
}

// ===========================================================================
// 卡池管理 (/api/gm/gacha)
// ===========================================================================

export async function fetchGachaPools(uid: number = getActiveUid()): Promise<ApiResponse<GachaOverviewData>> {
  return apiRequest(`/api/gm/gacha/pools?uid=${uid}`)
}

export async function applyGachaPreset(
  presetKey: string,
): Promise<ApiResponse<{ preset: string; active_pools: number[] }>> {
  return apiRequest('/api/gm/gacha/apply_preset', {
    method: 'POST',
    body: JSON.stringify({ preset_key: presetKey }),
  })
}

export async function toggleGachaPool(poolId: number, enabled: boolean): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/gacha/toggle_pool', {
    method: 'POST',
    body: JSON.stringify({ pool_id: poolId, enabled }),
  })
}

export async function setGachaPity(
  seriesOrPoolId: string | number,
  pityCount: number,
  isUpGuaranteed?: boolean | number,
  uid: number = getActiveUid(),
): Promise<ApiResponse<unknown>> {
  const payload: { uid: number; count: number; pool_id?: number; series?: string; is_up_guaranteed?: 0 | 1 } = {
    uid,
    count: pityCount,
  }
  if (typeof seriesOrPoolId === 'number') {
    payload.pool_id = seriesOrPoolId
  } else {
    payload.series = seriesOrPoolId
  }
  if (isUpGuaranteed !== undefined) {
    payload.is_up_guaranteed = isUpGuaranteed ? 1 : 0
  }
  return apiRequest('/api/gm/gacha/set_pity', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
