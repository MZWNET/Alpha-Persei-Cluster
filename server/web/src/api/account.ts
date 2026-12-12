import type { ApiResponse } from './client'
import { apiRequest, getActiveUid } from './client'

interface ProfileTag {
  id: number
  name: string
}

interface BoardHeroInfo {
  id: number
  name: string
  avatar?: string
}

interface FatigueDetail {
  current: number
  max: number
  is_full: boolean
  seconds_to_next: number
  seconds_to_full: number
  next_point_str: string
  full_recovery_str: string
}

export interface StickerItem {
  id: number
  name: string
  desc?: string
  rare?: number
  location_x: number
  location_y: number
  scale: number
  layer: number
  rotate: number
}

export interface StickerWall {
  page_id: number
  page_name: string
  page_desc?: string
  foreground?: number
  is_active?: boolean
  is_saved?: boolean
  is_owned?: boolean
  total_stickers: number
  stickers: StickerItem[]
}

export interface AccountProfileData {
  uid: number
  nickname?: string
  nick?: string
  level: number
  exp: number
  fatigue: number
  max_fatigue?: number
  fatigue_max?: number
  sign: string
  birthday?: { month: number; day: number }
  birthday_invalid?: boolean
  avatar_id?: number
  portrait?: number
  icon_frame_id?: number
  icon_frame?: number
  card_bg_id?: number
  status?: string
  is_online?: boolean
  heroes_count?: number
  items_count?: number
  profile_tags?: ProfileTag[]
  board_hero?: BoardHeroInfo
  skin_count?: number
  fatigue_detail?: FatigueDetail
  client_device?: string
  sticker_wall?: StickerWall
  sticker_walls?: StickerWall[]
}

// ===========================================================================
// 账号数据 (/api/gm/account)
// ===========================================================================

export async function fetchAccountProfile(uid: number = getActiveUid()): Promise<ApiResponse<AccountProfileData>> {
  return apiRequest<AccountProfileData>(`/api/gm/account/profile?uid=${uid}`)
}

export async function modifyAccountBasic(payload: {
  uid?: number
  nickname?: string
  nick?: string
  level?: number
  exp?: number
}): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/account/modify_basic', {
    method: 'POST',
    body: JSON.stringify({ uid: getActiveUid(), ...payload }),
  })
}

export async function modifyAccountPeripheral(payload: {
  uid?: number
  sign?: string
  avatar_id?: number
  icon_frame_id?: number
}): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/account/modify_peripheral', {
    method: 'POST',
    body: JSON.stringify({ uid: getActiveUid(), ...payload }),
  })
}

export async function modifyAccountBirthday(payload: {
  uid?: number
  month: number
  day: number
}): Promise<ApiResponse<{ uid: number; birthday: { month: number; day: number } }>> {
  return apiRequest('/api/gm/account/modify_birthday', {
    method: 'POST',
    body: JSON.stringify({ uid: getActiveUid(), ...payload }),
  })
}

// ===========================================================================
// 充值与付费权益 (/api/gm/recharge)
// ===========================================================================

export interface RechargeStatusData {
  uid: number
  first_recharge_ids: number[]
  total_recharge_num: number
  total_recharge_yuan: number
  total_recharge_cents?: number
  claimed_total_bonus: number[]
  time_limit_recharge_num: number
  time_limit_recharge_yuan?: number
  claimed_limit_bonus?: number[]
  battlepass: {
    pay_level: number
    exp_14: number
    bp_reward_status: number
    cycle_start: number
    cycle_end: number
    premium_gift_issued: boolean
  }
  small_month_card: {
    long_term: boolean
    active: boolean
    paid_until: number
    signed_today: boolean
  }
  big_month_card: {
    auto_renew: boolean
    active: boolean
    cycle_end: number
    sign_days: number
    signed_today: boolean
  }
  noob_welfare: {
    fr_first_gear: number
    fr_second_gear: number
    fr_now_sign: number
    mc_flag: number
  }
  currency_flower: {
    c30_ios: number
    c31_not_ios: number
    c32_free: number
    c5_total: number
    c1_diamond: number
  }
}

export type RechargeResetScope = 'all' | 'first_recharge' | 'battlepass' | 'noob_welfare' | 'total_recharge'

export async function fetchRechargeStatus(uid: number = getActiveUid()): Promise<ApiResponse<RechargeStatusData>> {
  return apiRequest<RechargeStatusData>(`/api/gm/recharge/status?uid=${uid}`)
}

export async function resetRechargeScope(
  scope: RechargeResetScope = 'all',
  uid: number = getActiveUid(),
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/recharge/reset', {
    method: 'POST',
    body: JSON.stringify({ uid, scope }),
  })
}

export interface PaidRightsPatch {
  pay_level?: 0 | 201 | 202
  small_long_term?: boolean
  big_auto_renew?: boolean
}

export async function updatePaidRights(changes: PaidRightsPatch, uid: number = getActiveUid()) {
  return apiRequest('/api/gm/recharge/rights', {
    method: 'POST',
    body: JSON.stringify({ uid, ...changes }),
  })
}

export interface RechargePointsPatch {
  total_recharge_num?: number
  time_limit_recharge_num?: number
}

interface RechargePointsResult {
  uid: number
  total_recharge_num: number
  total_recharge_yuan: number
  total_recharge_cents: number
  claimed_total_bonus: number[]
  time_limit_recharge_num: number
  time_limit_recharge_yuan: number
  claimed_limit_bonus: number[]
}

export async function updateRechargePoints(changes: RechargePointsPatch, uid: number = getActiveUid()) {
  return apiRequest<RechargePointsResult>('/api/gm/recharge/points', {
    method: 'POST',
    body: JSON.stringify({ uid, ...changes }),
  })
}

// ===========================================================================
// 周期卡 (/api/gm/cycles)
// ===========================================================================

export type CycleKind = 'daily' | 'weekly' | 'seizure' | 'dream' | 'iteration' | 'polyhedron' | 'battlepass' | 'mythic'

export interface CycleRow {
  id: string
  label: string
  current: number
  target: number | null
  status: 'pending' | 'ready' | 'claimed' | 'progress'
}

export interface CycleCardData {
  kind: CycleKind
  reset_at: number
  token: string
  rows: CycleRow[]
  error?: string
}

export async function fetchCycles(uid: number, kind?: CycleKind, signal?: AbortSignal) {
  const params = new URLSearchParams({ uid: String(uid) })
  if (kind) params.set('kind', kind)
  return apiRequest<CycleCardData[]>(`/api/gm/cycles?${params}`, { signal: signal ?? null })
}

export async function resetCycle(uid: number, kind: CycleKind, token: string) {
  return apiRequest<CycleCardData>(`/api/gm/cycles/${kind}/reset`, {
    method: 'POST',
    body: JSON.stringify({ uid, token }),
  })
}
