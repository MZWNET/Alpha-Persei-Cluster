import type { CatalogItem } from '../../data/itemCatalog'
import type { MailDraftAttachment } from '../../lib/mailDraft'
import { isDisplayOnlyItem, isHistoricalInventoryItem, isSigilSetBox, isTrialSkinFilm } from '../../api/inventory'
import { itemById, itemCatalog, itemSearchScore } from '../../data/itemCatalog'

export interface InventoryDisplayItem extends CatalogItem {
  category: string
  ownedCount: number
  historical: boolean
}

const hiddenInventoryItemIds = new Set([
  3,
  7,
  8,
  9,
  10,
  11,
  13, // 背包不展示的货币
  58,
  59,
  62,
  63,
  64,
  65,
  66,
  67,
  68,
  81,
  84,
  85, // 限时精确探测凭证
  48,
  49,
  50,
  51,
  52,
  83,
  53004,
  53005,
  53009,
  53018, // 限时常规探测凭证
  69, // 限时联动探测凭证
  78, // 限时特殊探测凭证
  4002,
  6000, // 默认背景和综合科办公室
  ...itemCatalog.filter(item => item.type === 5 && item.name.includes('测试')).map(item => item.id),
])

const hiddenInventoryItemIdRanges = [
  [31100, 31199],
  [31500, 31599], // 按等级的商店物资包
  [32001, 32018],
  [33101, 33105],
  [34001, 34099],
  [34100, 34153],
  [34501, 34517],
  [35002, 35005],
  [35101, 35106],
  [36434, 36443], // 刻印掉落预览和套装道具
] as const

for (const [firstId, lastId] of hiddenInventoryItemIdRanges) {
  for (let id = firstId; id <= lastId; id++) hiddenInventoryItemIds.add(id)
}

export function isInventoryCatalogItem(id: number) {
  const item = itemById.get(id)
  if (!item?.name.trim() || item.name.includes('道具')) return false
  return !hiddenInventoryItemIds.has(id) && !isSigilSetBox(id)
}

function isSigilFactionVariant(item: CatalogItem) {
  // 单件刻印的 prefab_id 千位对应 EquipCfg.race。
  return item.type === 7 && Math.floor(item.id / 1000) % 10 !== 0
}

const inventoryCatalog = itemCatalog.filter(item => isInventoryCatalogItem(item.id))

export const defaultCatalogCount = inventoryCatalog.filter(
  item => !isSigilFactionVariant(item) && !isHistoricalInventoryItem(item.id),
).length

// 保留的活动素材（求援通讯、补给清单、锤炼之证）
const eventPreviewTokenIds = new Set([54129, 53221, 54096])

// 官方物品类型映射分类标签（礼物纠正并合并归类，移除独立的赋能模块；试衣底片统一以培养材料/素材展示）
function getCategoryLabel(type: number, id?: number, name?: string): string {
  if (id && (isTrialSkinFilm(id, name) || eventPreviewTokenIds.has(id))) {
    return '培养材料'
  }
  switch (type) {
    case 1:
      return '通用货币'
    case 5:
      return '宝箱礼包'
    case 4:
    case 3:
    case 6:
      return '培养材料'
    case 7:
      return '刻印套装'
    case 20:
    case 26:
    case 14:
      return '个性装扮'
    case 10:
    default:
      return '其他道具'
  }
}

// 分类微胶囊徽章样式（方案 A 科技信息牌）
export function getCategoryBadgeStyle(type: number, id?: number, name?: string): string {
  if (id && (isTrialSkinFilm(id, name) || eventPreviewTokenIds.has(id))) {
    return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/25'
  }
  switch (type) {
    case 1:
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'
    case 5:
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25'
    case 4:
    case 3:
    case 6:
      return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/25'
    case 7:
      return 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/25'
    case 20:
    case 26:
    case 14:
      return 'bg-pink-500/10 text-pink-700 dark:text-pink-400 border-pink-500/25'
    default:
      return 'bg-slate-500/10 text-slate-700 dark:text-slate-400 border-slate-500/25'
  }
}

// 品质卡片边框与悬浮光晕（5★金 / 4★紫 / 3★蓝 / 2★绿 / 1★白）
export function getQualityCardBorder(rare: number): string {
  switch (rare) {
    case 5:
      return 'hover:border-amber-400/60 hover:shadow-[0_4px_16px_rgba(245,158,11,0.12)]'
    case 4:
      return 'hover:border-purple-400/60 hover:shadow-[0_4px_16px_rgba(168,85,247,0.12)]'
    case 3:
      return 'hover:border-blue-400/60 hover:shadow-[0_4px_16px_rgba(59,130,246,0.10)]'
    case 2:
      return 'hover:border-emerald-400/60 hover:shadow-[0_4px_16px_rgba(16,185,129,0.10)]'
    default:
      return 'hover:border-slate-400/40 hover:shadow-[0_4px_12px_rgba(148,163,184,0.08)]'
  }
}

export const inventoryCategories = [
  '全部',
  '通用货币',
  '宝箱礼包',
  '培养材料',
  '刻印套装',
  '个性装扮',
  '其他道具',
] as const

export const inventoryQualities = [
  { id: 'all', label: '全部品质' },
  { id: '5', label: '5★ 金色' },
  { id: '4', label: '4★ 紫色' },
  { id: '3', label: '3★ 蓝色' },
  { id: '2', label: '2★ 绿色' },
  { id: '1', label: '1★ 白色' },
] as const

export const inventoryPageSizes = [
  { id: '48', label: '48', value: 48 },
  { id: '96', label: '96', value: 96 },
  { id: '240', label: '240', value: 240 },
  { id: 'all', label: '全部', value: -1 },
] as const

export function isDisplayOnly(item: Pick<InventoryDisplayItem, 'id' | 'type' | 'name'>): boolean {
  return !itemById.has(item.id) || isDisplayOnlyItem(item.id, item.type, item.name)
}

export function mergeCatalogHoldings(ownedMap: Record<number, number>): InventoryDisplayItem[] {
  return inventoryCatalog.map(cat => ({
    ...cat,
    category: getCategoryLabel(cat.type, cat.id, cat.name),
    ownedCount: ownedMap[cat.id] ?? 0,
    historical: isHistoricalInventoryItem(cat.id),
  }))
}

export function filterInventoryItems(
  items: InventoryDisplayItem[],
  options: {
    query: string
    category: string
    quality: string
    onlyOwned: boolean
    showHistorical: boolean
  },
): InventoryDisplayItem[] {
  const q = options.query
    .trim()
    .toLowerCase()
    .replace(/^#(?=\d+$)/, '')
  const matches = items.filter(item => {
    if (item.historical && !options.showHistorical) return false

    // 1. 仅看已拥有
    if (options.onlyOwned && item.ownedCount <= 0) return false
    if (!options.onlyOwned && isSigilFactionVariant(item) && q !== String(item.id)) return false

    // 2. 分类筛选
    if (options.category !== '全部' && item.category !== options.category) return false

    // 3. 品质筛选
    if (options.quality !== 'all' && String(item.rare) !== options.quality) return false

    return !q || itemSearchScore(item, q) > 0
  })
  if (q) matches.sort((a, b) => itemSearchScore(b, q) - itemSearchScore(a, q))
  return matches
}

export function draftAttachmentOf(item: InventoryDisplayItem): MailDraftAttachment {
  return {
    id: item.id,
    name: item.name,
    rare: item.rare,
    icon_file: item.icon_file,
    quality_frame: item.quality_frame,
    count: 1,
  }
}
