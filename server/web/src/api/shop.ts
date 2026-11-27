import type { ApiResponse } from './client'
import { apiRequest } from './client'

interface ShopMeta {
  shop_id: number
  name: string
  group_name: string
  system: number
  goods_count: number
  refresh_num_limit: number
  activity_id: number
  is_permanent: boolean
}

interface ShopGroup {
  id: string
  name: string
  shop_ids: number[]
}

export interface ShopCatalogData {
  groups: ShopGroup[]
  shops: ShopMeta[]
  total_shops: number
  total_goods: number
}

export interface ShopGoodsItem {
  goods_id: number
  item_id: number
  name: string
  rare: number
  icon_file: string
  quality_frame: string
  cost_id: number
  cost_name: string
  cost: number
  cheap_cost: number
  discount: number
  limit_num: number
  buy_times: number
  left_num: number
  is_sold_out: boolean
  refresh_cycle: number
  refresh_cycle_label: string
  next_refresh_ts?: number
  user_balance?: number
  user_item_count?: number
}

export interface ShopGoodsData {
  uid: number
  shop_id: number
  shop_name: string
  group_name: string
  refresh_num_limit: number
  goods: ShopGoodsItem[]
  total_goods: number
}

export interface ShopStatsData {
  uid: number
  total_shops: number
  total_goods: number
  daily_refresh_times: number
  daily_refresh_max: number
  sold_out_goods_count: number
}

export async function fetchShopCatalog(): Promise<ApiResponse<ShopCatalogData>> {
  return apiRequest('/api/gm/shop/catalog')
}

export async function fetchShopGoods(shopId: number = 2, uid?: number): Promise<ApiResponse<ShopGoodsData>> {
  const query = new URLSearchParams()
  query.set('shop_id', String(shopId))
  if (uid) query.set('uid', String(uid))
  return apiRequest(`/api/gm/shop/goods?${query.toString()}`)
}

export async function fetchShopStats(uid?: number): Promise<ApiResponse<ShopStatsData>> {
  const query = uid ? `?uid=${uid}` : ''
  return apiRequest(`/api/gm/shop/stats${query}`)
}

export async function resetShopPurchase(uid: number, shopId?: number | 'all'): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/shop/reset_purchase', {
    method: 'POST',
    body: JSON.stringify({ uid, shop_id: shopId === 'all' ? undefined : shopId }),
  })
}
