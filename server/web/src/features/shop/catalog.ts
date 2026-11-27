import type { ShopGoodsItem } from '../../api/shop'
import { resolveAssetUrl } from '../../api/client'

// 常用货币的图标文件映射（快速加载高清代币小图标）
const currencyIcons: Record<number, string> = {
  1: '1.png', // 移转之辉
  2: '2.png', // 艾因索菲币
  3: '3.png', // 友情点
  4: '4.png', // 吨吨值
  5: '5.png', // 修正者探测凭证
  19: '19.png', // 钥从探测凭证
  20: '20.png', // 精准探测凭证
  21: '21.png', // 常规探测凭证
  24: '24.png', // 换装券
  33: '33.png', // 偏移质素
  36: '36.png', // 共鸣辉芒
  38: '38.png', // 精确探测凭证
  40: '40.png', // 矩阵声望
  41: '41.png', // 残梦结晶
  42: '42.png', // 深梦核心
  43: '43.png', // 异变黑曜
  44: '44.png', // 映射仪
}

export function currencyIconUrl(costId: number): string {
  return resolveAssetUrl(`extracted_assets/items/${currencyIcons[costId] ?? '1.png'}`)
}

// 严格过滤刻印与角色本体，再按搜索词、限购与售罄筛选
export function filterGoods(
  goods: readonly ShopGoodsItem[],
  query: string,
  limitedOnly: boolean,
  soldOutOnly: boolean,
): ShopGoodsItem[] {
  const q = query.trim().toLowerCase()
  return goods.filter(g => {
    // 全星级刻印不开放展示
    const idStr = String(g.item_id)
    if ((g.item_id >= 400000 && g.item_id < 600000) || (idStr.length === 6 && /^[2-5][1-6]/.test(idStr))) {
      return false
    }
    // 角色本体（1000~1999）
    if (g.item_id >= 1000 && g.item_id < 2000) return false
    if (q) {
      const matchName = g.name.toLowerCase().includes(q)
      const matchGid = String(g.goods_id).includes(q)
      const matchIid = String(g.item_id).includes(q)
      if (!matchName && !matchGid && !matchIid) return false
    }
    if (limitedOnly && g.limit_num <= 0) return false
    if (soldOutOnly && !g.is_sold_out) return false
    return true
  })
}
