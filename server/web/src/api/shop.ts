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

export const OFFLINE_SHOP_CATALOG_FALLBACK: ShopCatalogData = {
  groups: [
    { id: 'daily', name: '每日采购', shop_ids: [2] },
    { id: 'trading', name: '交易中心', shop_ids: [10, 11, 12, 13, 14] },
    { id: 'voucher', name: '凭证置换', shop_ids: [20, 22, 23, 41] },
    { id: 'supply', name: '组合补给', shop_ids: [3, 4, 5, 6] },
    { id: 'skins', name: '角色换装', shop_ids: [15, 16, 17, 18, 42] },
    { id: 'all', name: '全部商店', shop_ids: [2, 10, 11, 12, 13, 14, 20, 22, 23, 41, 3, 4, 5, 6, 15, 16, 17, 18, 42] },
  ],
  shops: [
    {
      shop_id: 2,
      name: '每日采购',
      group_name: '每日采购',
      system: 0,
      goods_count: 13,
      refresh_num_limit: 20,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 10,
      name: '辉芒商店',
      group_name: '交易中心',
      system: 1,
      goods_count: 14,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 11,
      name: '合作商店',
      group_name: '交易中心',
      system: 1,
      goods_count: 12,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 13,
      name: '矩阵供应',
      group_name: '交易中心',
      system: 1,
      goods_count: 18,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 14,
      name: '同调轨迹',
      group_name: '交易中心',
      system: 1,
      goods_count: 10,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 20,
      name: '黑区净化',
      group_name: '凭证置换',
      system: 2,
      goods_count: 24,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 22,
      name: '多维变量',
      group_name: '凭证置换',
      system: 2,
      goods_count: 20,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 23,
      name: '梦境再构',
      group_name: '凭证置换',
      system: 2,
      goods_count: 16,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 41,
      name: '迭代校验',
      group_name: '凭证置换',
      system: 2,
      goods_count: 15,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 4,
      name: '日常补给',
      group_name: '组合补给',
      system: 3,
      goods_count: 8,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
    {
      shop_id: 15,
      name: '换装商店',
      group_name: '角色换装',
      system: 4,
      goods_count: 42,
      refresh_num_limit: 0,
      activity_id: 0,
      is_permanent: true,
    },
  ],
  total_shops: 115,
  total_goods: 3422,
}

export const OFFLINE_DAILY_GOODS_FALLBACK: ShopGoodsItem[] = [
  {
    goods_id: 2001001,
    item_id: 40102,
    name: '中级作战记录',
    rare: 3,
    icon_file: '40102.png',
    quality_frame: 'Item_blue.png',
    cost_id: 2,
    cost_name: '艾因索菲币',
    cost: 800,
    cheap_cost: 800,
    discount: 0,
    limit_num: 3,
    buy_times: 0,
    left_num: 3,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001002,
    item_id: 40202,
    name: '中级源质结晶',
    rare: 3,
    icon_file: '40202.png',
    quality_frame: 'Item_blue.png',
    cost_id: 2,
    cost_name: '艾因索菲币',
    cost: 800,
    cheap_cost: 800,
    discount: 0,
    limit_num: 3,
    buy_times: 0,
    left_num: 3,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001003,
    item_id: 40802,
    name: '三星启示录',
    rare: 3,
    icon_file: '40802.png',
    quality_frame: 'Item_blue.png',
    cost_id: 2,
    cost_name: '艾因索菲币',
    cost: 800,
    cheap_cost: 800,
    discount: 0,
    limit_num: 3,
    buy_times: 0,
    left_num: 3,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001004,
    item_id: 40301,
    name: '神力因子',
    rare: 4,
    icon_file: '40301.png',
    quality_frame: 'Item_purple.png',
    cost_id: 2,
    cost_name: '艾因索菲币',
    cost: 4000,
    cheap_cost: 4000,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001005,
    item_id: 40103,
    name: '高级作战记录',
    rare: 4,
    icon_file: '40103.png',
    quality_frame: 'Item_purple.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 20,
    cheap_cost: 20,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001006,
    item_id: 40203,
    name: '高级源质结晶',
    rare: 4,
    icon_file: '40203.png',
    quality_frame: 'Item_purple.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 20,
    cheap_cost: 20,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001007,
    item_id: 40803,
    name: '四星启示录',
    rare: 4,
    icon_file: '40803.png',
    quality_frame: 'Item_purple.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 20,
    cheap_cost: 20,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001008,
    item_id: 40602,
    name: '中级赋能模块',
    rare: 3,
    icon_file: '40602.png',
    quality_frame: 'Item_blue.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 50,
    cheap_cost: 50,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001009,
    item_id: 40603,
    name: '高级赋能模块',
    rare: 4,
    icon_file: '40603.png',
    quality_frame: 'Item_purple.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 30,
    cheap_cost: 30,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001010,
    item_id: 40603,
    name: '高级赋能模块',
    rare: 4,
    icon_file: '40603.png',
    quality_frame: 'Item_purple.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 150,
    cheap_cost: 150,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001011,
    item_id: 40401,
    name: '原质重构仪',
    rare: 4,
    icon_file: '40401.png',
    quality_frame: 'Item_purple.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 50,
    cheap_cost: 50,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001012,
    item_id: 40501,
    name: '精密显晰因子',
    rare: 5,
    icon_file: '40501.png',
    quality_frame: 'Item_yellow.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 100,
    cheap_cost: 100,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
  {
    goods_id: 2001013,
    item_id: 40701,
    name: '极品强化源质',
    rare: 5,
    icon_file: '40701.png',
    quality_frame: 'Item_yellow.png',
    cost_id: 1,
    cost_name: '移转之辉',
    cost: 200,
    cheap_cost: 200,
    discount: 0,
    limit_num: 1,
    buy_times: 0,
    left_num: 1,
    is_sold_out: false,
    refresh_cycle: 1,
    refresh_cycle_label: '每日限购',
  },
]

// ===========================================================================
// 商店系统管理 (/api/gm/shop)
// ===========================================================================

export async function fetchShopCatalog(): Promise<ApiResponse<ShopCatalogData>> {
  try {
    const res = await apiRequest<ShopCatalogData>('/api/gm/shop/catalog')
    if (res.code === 0 && res.data && res.data.shops?.length > 0) {
      return res
    }
  } catch {
    // 离线回退
  }
  return {
    code: 0,
    msg: 'success (offline fallback)',
    data: OFFLINE_SHOP_CATALOG_FALLBACK,
  }
}

export async function fetchShopGoods(shopId: number = 2, uid?: number): Promise<ApiResponse<ShopGoodsData>> {
  const query = new URLSearchParams()
  query.set('shop_id', String(shopId))
  if (uid) query.set('uid', String(uid))

  try {
    const res = await apiRequest<ShopGoodsData>(`/api/gm/shop/goods?${query.toString()}`)
    if (res.code === 0 && res.data && res.data.goods) {
      return res
    }
  } catch {
    // 离线回退
  }

  return {
    code: 0,
    msg: 'success (offline fallback)',
    data: {
      uid: uid || 10001,
      shop_id: shopId,
      shop_name: shopId === 2 ? '每日采购' : `商店 #${shopId}`,
      group_name: shopId === 2 ? '每日采购' : '常规商店',
      refresh_num_limit: shopId === 2 ? 20 : 0,
      goods: shopId === 2 ? OFFLINE_DAILY_GOODS_FALLBACK : [],
      total_goods: shopId === 2 ? OFFLINE_DAILY_GOODS_FALLBACK.length : 0,
    },
  }
}

export async function fetchShopStats(uid?: number): Promise<ApiResponse<ShopStatsData>> {
  const query = uid ? `?uid=${uid}` : ''
  try {
    const res = await apiRequest<ShopStatsData>(`/api/gm/shop/stats${query}`)
    if (res.code === 0 && res.data) {
      return res
    }
  } catch {
    // 离线回退
  }
  return {
    code: 0,
    msg: 'success (offline fallback)',
    data: {
      uid: uid || 10001,
      total_shops: 116,
      total_goods: 7250,
      daily_refresh_times: 0,
      daily_refresh_max: 20,
      sold_out_goods_count: 0,
    },
  }
}

export async function resetShopPurchase(uid: number, shopId?: number | 'all'): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/shop/reset_purchase', {
    method: 'POST',
    body: JSON.stringify({ uid, shop_id: shopId === 'all' ? undefined : shopId }),
  })
}
