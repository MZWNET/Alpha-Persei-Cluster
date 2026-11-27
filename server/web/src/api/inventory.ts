import type { ApiResponse } from './client'
import historicalInventory from '../../../domains/mail/data/panel_historical_items.json'
import { apiRequest, getActiveUid } from './client'

export interface InventoryItemEntry {
  id: number
  num: number
  name?: string
  type?: number
}

// ===========================================================================
// 资源背包 (/api/gm/inventory)
// ===========================================================================

export async function fetchInventoryItems(
  uid: number = getActiveUid(),
): Promise<ApiResponse<{ items: InventoryItemEntry[]; total: number }>> {
  return apiRequest(`/api/gm/inventory/items?uid=${uid}`)
}

// ===========================================================================
// 道具展示规则（历史活动物品、旧套装盒、试衣底片）
// ===========================================================================

export function isSigilSetBox(id: number): boolean {
  return id >= 830000 && id <= 859999
}

/**
 * 校验是否为试衣底片类道具（空白试衣底片、各种 3天/5天/7天 限时试衣底片）
 * 规则：
 * 1. id === 30054 (空白试衣底片)
 * 2. 1000000000 <= id <= 2000000000 (官方 72 款限时试衣底片区间)
 * 3. 道具名包含 '试衣底片' 或 '底片'
 */
export function isTrialSkinFilm(id: number, name?: string): boolean {
  if (id === 30054) return true
  if (id >= 1000000000 && id <= 2000000000) return true
  if (name && (name.includes('试衣底片') || name.includes('底片'))) return true
  return false
}

const visibleEventItemIds = new Set(historicalInventory.visible_ids)

export function isHistoricalInventoryItem(id: number): boolean {
  return (
    !visibleEventItemIds.has(id) &&
    historicalInventory.hidden_ranges.some(
      ([first, last]) => first !== undefined && last !== undefined && id >= first && id <= last,
    )
  )
}

/** 历史活动物品、旧套装盒与试衣底片仅供展示。 */
export function isDisplayOnlyItem(id: number, type?: number, name?: string): boolean {
  return (
    isHistoricalInventoryItem(id) ||
    isTrialSkinFilm(id, name) ||
    isSigilSetBox(id) ||
    (id >= 200000 && id <= 600000 && type !== 7)
  )
}
