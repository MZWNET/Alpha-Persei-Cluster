import type { GachaModelSettings, GachaPoolEntry } from '../../api/gacha'
import type { Tone } from '../../components/ui/tone'
import type { LucideIcon } from '@lucide/solid'
import { KeyRound, Sparkles, Swords, Target } from '@lucide/solid'
import expansionCatalogRaw from '../../data/expansion_pools_catalog.json'

interface ExpansionCatalogItem {
  pool_id: number
  pool_name?: string
  type_label?: string
  pool_group?: string
  hero_id?: number
  hero_name?: string
  activity_id?: number
  order?: number
  grade?: string
}

export type GachaCategory = 'precision_90' | 'precision_70' | 'standard' | 'servant'

export interface CategoryMeta {
  id: GachaCategory
  seriesKey: string
  title: string
  subTag: string
  desc: string
  pityCap: number
  softPityStart: number
  softPityEnd: number
  isOpenAllocation: boolean
  icon: LucideIcon
  tone: Tone
}

const activeFallbackIds = [10000, 10001, 10002, 5030601, 5030301, 5020301, 5020302, 5020303, 5020601, 5000303, 4080101]

// 离线静态回退目录（保障单文件离线秒开，涵盖 229 与 311 现役卡池）
const expansionItems = expansionCatalogRaw as ExpansionCatalogItem[]

export const offlineCatalog: GachaPoolEntry[] = expansionItems.map(item => ({
  id: item.pool_id,
  pool_id: item.pool_id,
  name: `[${item.type_label || ''}] ${item.hero_name || item.pool_name || item.pool_id}`,
  pool_name: item.pool_name || '',
  hero_name: item.hero_name || '',
  type: item.pool_group || 'hero_precision_70',
  type_label: item.type_label || '',
  enabled: activeFallbackIds.includes(item.pool_id),
  active: activeFallbackIds.includes(item.pool_id),
  pity_cap: item.pool_group === 'hero_precision_90' ? 90 : 70,
  activity_id: item.activity_id || 0,
  grade: item.grade || 'A',
  hero_id: item.hero_id || 0,
  order: item.order || 0,
}))

export const categories: CategoryMeta[] = [
  {
    id: 'precision_90',
    seriesKey: 'hero_precision_90',
    title: '90 抽锚定探测池',
    subTag: '特殊精准探测',
    desc: '最多 90 抽获得指定 UP。命中规则和概率曲线由当前模型决定。',
    pityCap: 90,
    softPityStart: 81,
    softPityEnd: 89,
    isOpenAllocation: true,
    icon: Target,
    tone: 'danger',
  },
  {
    id: 'precision_70',
    seriesKey: 'hero_precision_70',
    title: '70 抽扩充探测池',
    subTag: '扩充探测',
    desc: '70 抽小保底 50% 出 UP；若歪卡触发大保底防歪锁，下次出金 100% 必出 UP。',
    pityCap: 70,
    softPityStart: 66,
    softPityEnd: 69,
    isOpenAllocation: true,
    icon: Sparkles,
    tone: 'accent',
  },
  {
    id: 'standard',
    seriesKey: 'hero_standard_70',
    title: '常驻自选角色池',
    subTag: '自选标准探测',
    desc: '客户端原生支持 33 位常驻 S 级修正者自由自选；70 抽硬保底，不歪限定。',
    pityCap: 70,
    softPityStart: 66,
    softPityEnd: 69,
    isOpenAllocation: false,
    icon: Swords,
    tone: 'warning',
  },
  {
    id: 'servant',
    seriesKey: 'weapon_servant_70',
    title: '自选钥从探测池',
    subTag: '精准钥从探测',
    desc: '客户端原生支持 6 大神系 5 星沉睡之子定向选择；4 星钥从 10 抽必中保底。',
    pityCap: 70,
    softPityStart: 66,
    softPityEnd: 69,
    isOpenAllocation: false,
    icon: KeyRound,
    tone: 'success',
  },
]

const categoryIds: GachaCategory[] = ['precision_90', 'precision_70', 'standard', 'servant']

export const modelLabels = ['0 · 现行规则', '1 · 锚定规则修正', '2 · 查表校准', '3 · 手气反馈']

export const storageKeyGachaCat = 'gm_gacha_selected_cat'

export function categoryById(id: GachaCategory): CategoryMeta {
  return categories.find(c => c.id === id) || categories[0]!
}

export function initialSelectedCategory(): GachaCategory {
  if (typeof window === 'undefined') return 'precision_90'
  const hashQuery = window.location.hash.includes('?')
    ? window.location.hash.slice(window.location.hash.indexOf('?'))
    : ''
  const params = new URLSearchParams(window.location.search || hashQuery)
  const cat = params.get('gachaCat') as GachaCategory
  if (cat && categoryIds.includes(cat)) return cat
  const saved = localStorage.getItem(storageKeyGachaCat) as GachaCategory
  if (saved && categoryIds.includes(saved)) return saved
  return 'precision_90'
}

export function currentVersionLabel(version: string | undefined): string {
  return version || '229'
}

export function isVersion311(currentVersion: string): boolean {
  return currentVersion === '311'
}

// 全链路版本守卫：判定目标卡池是否属于 Build 311 独有卡池
function isPool311Exclusive(pool: GachaPoolEntry): boolean {
  return Boolean(
    pool.is_version_locked || String(pool.id).startsWith('503') || pool.id === 5030601 || pool.id === 5030301,
  )
}

// 判定当前运行环境下是否受版本锁定禁止开启
export function isPoolLocked(pool: GachaPoolEntry, isVer311: boolean): boolean {
  return !isVer311 && isPool311Exclusive(pool)
}

export function activePoolIds(pools: GachaPoolEntry[]): number[] {
  return pools.filter(p => p.enabled || p.active).map(p => p.id)
}

export function poolsOfCategory(pools: GachaPoolEntry[], seriesKey: string): GachaPoolEntry[] {
  return pools.filter(p => p.type === seriesKey)
}

export function activePoolsInCategory(pools: GachaPoolEntry[], seriesKey: string): GachaPoolEntry[] {
  return pools.filter(p => p.type === seriesKey && (p.enabled || p.active))
}

export interface PoolFilterState {
  keyword: string
  grade: 'all' | 'A' | 'B' | 'C'
  status: 'all' | 'active' | 'inactive'
  version: 'all' | '311' | '229' | 'legacy'
}

export const defaultPoolFilter: PoolFilterState = {
  keyword: '',
  grade: 'all',
  status: 'all',
  version: 'all',
}

export function filterPools(pools: GachaPoolEntry[], filter: PoolFilterState): GachaPoolEntry[] {
  const q = filter.keyword.trim().toLowerCase()
  const words = q ? q.split(/\s+/).filter(Boolean) : []

  return pools.filter(p => {
    // 关键词切词多项检索
    if (words.length > 0) {
      const matchAll = words.every(w => {
        const matchName = (p.name || '').toLowerCase().includes(w)
        const matchHero = (p.hero_name || '').toLowerCase().includes(w)
        const matchPool = (p.pool_name || '').toLowerCase().includes(w)
        const matchId = String(p.id).includes(w)
        return matchName || matchHero || matchPool || matchId
      })
      if (!matchAll) return false
    }

    // 版本来源过滤
    if (filter.version === '311' && ![5030601, 5030301].includes(p.id)) return false
    if (filter.version === '229' && ![5020301, 5020302, 5020303, 5020601].includes(p.id)) return false
    if (filter.version === 'legacy' && [5030601, 5030301, 5020301, 5020302, 5020303, 5020601].includes(p.id))
      return false

    // 安全评级过滤
    if (filter.grade !== 'all' && p.grade !== filter.grade) return false

    // 状态过滤
    const isActive = Boolean(p.enabled || p.active)
    if (filter.status === 'active' && !isActive) return false
    if (filter.status === 'inactive' && isActive) return false

    return true
  })
}

// 基于版本的软保起点：90 池查表模式锚定规则下移至 66，手气反馈校准参数下移至 61
export function softPityStartFor(category: CategoryMeta, model: GachaModelSettings | null): number {
  if (category.id === 'precision_90' && model && model.mode >= 2 && model.anchor_legacy) return 66
  if (
    category.id !== 'precision_90' &&
    model?.mode === 3 &&
    model.main_base === 1.6 &&
    model.main_target === 2.4 &&
    model.main_margin === 0.005 &&
    (model.feedback_strength > 0 || model.feedback_bias !== 0)
  ) {
    return 61
  }
  return category.softPityStart
}

// 90 池锚定规则判定：mode 1 或查表且未锚定 legacy 时保底前出金 55% UP
export function isCorrectedAnchor(model: GachaModelSettings | null): boolean {
  return model?.mode === 1 || Boolean(model && model.mode >= 2 && !model.anchor_legacy)
}

export function pityPercent(sinceSsr: number, pityCap: number): number {
  return Math.round((sinceSsr / pityCap) * 100)
}

export function pityBarTone(sinceSsr: number, softStart: number, pityCap: number): Tone {
  if (sinceSsr + 1 >= softStart) return 'warning'
  if (sinceSsr >= pityCap) return 'danger'
  return 'accent'
}

export function clampPity(value: number, pityCap: number): number {
  return Math.max(0, Math.min(pityCap, value))
}

export function historyStatsOf(records: { rare: string }[]): {
  ssr: number
  sr: number
  r: number
  total: number
} {
  let ssr = 0
  let sr = 0
  let r = 0
  for (const item of records) {
    if (item.rare === 'SSR') ssr++
    else if (item.rare === 'SR') sr++
    else r++
  }
  return { ssr, sr, r, total: records.length }
}

export function isServantRecord(rec: { item_id: number; img: string }): boolean {
  return (
    String(rec.item_id).startsWith('23') ||
    String(rec.item_id).startsWith('24') ||
    String(rec.item_id).startsWith('25') ||
    (Boolean(rec.img) && rec.img.includes('servants'))
  )
}
