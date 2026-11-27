import type { HeroEntry } from '../../api/heroes'
import heroesCatalog from '../../data/heroesCatalog.json'

export type FilterType = 'all' | 'unlocked' | 'oath' | 'favorite'
export type SortField = 'pinyin' | 'level' | 'star'
export type SortOrder = 'asc' | 'desc'

export interface StarInfo {
  safeLevel: number
  phase: number
  gradeName: string
  iconPath: string
  phaseText: string
}

export interface SleepingServant {
  id: number
  name: string
  race_name: string
  desc: string
}

export interface EquipStarStyle {
  border: string
  bg: string
  badge: string
  activeRing: string
  hover: string
  tagColor: 'warning' | 'accent' | 'default' | 'success'
}

export const sleepingServantsByRace: Record<number, SleepingServant> = {
  1: {
    id: 2510000,
    name: '星使·沉睡之子',
    race_name: '奥山',
    desc: '通过唤醒沉睡之子的真名，可以令其觉醒为奥山神系的指定一位五星专属钥从。',
  },
  2: {
    id: 2520000,
    name: '列王·沉睡之子',
    race_name: '尼罗',
    desc: '通过唤醒沉睡之子的真名，可以令其觉醒为尼罗神系的指定一位五星专属钥从。',
  },
  3: {
    id: 2530000,
    name: '式神·沉睡之子',
    race_name: '真樱',
    desc: '通过唤醒沉睡之子的真名，可以令其觉醒为真樱神系的指定一位五星专属钥从。',
  },
  4: {
    id: 2540000,
    name: '妖精·沉睡之子',
    race_name: '圣树',
    desc: '通过唤醒沉睡之子的真名，可以令其觉醒为圣树神系的指定一位五星专属钥从。',
  },
  5: {
    id: 2550000,
    name: '命者·沉睡之子',
    race_name: '众星',
    desc: '通过唤醒沉睡之子的真名，可以令其觉醒为众星神系的指定一位五星专属钥从。',
  },
  9: {
    id: 2590000,
    name: '方异·沉睡之子',
    race_name: '天垣',
    desc: '通过唤醒沉睡之子的真名，可以令其觉醒为天垣神系的指定一位五星专属钥从。',
  },
}

export const heroSubTabs = [
  { id: 'base', label: '基础' },
  { id: 'skills', label: '技能' },
  { id: 'servant', label: '钥从' },
  { id: 'equip', label: '刻印' },
  { id: 'transition', label: '跃迁' },
  { id: 'chips', label: '芯片' },
  { id: 'oath', label: '心链誓约' },
  { id: 'astrolabe', label: '神格' },
] as const

export function initialHeroIdFromUrl(): number | null {
  if (typeof window === 'undefined') return null
  const h = new URLSearchParams(window.location.search).get('hero')
  return h && Number(h) ? Number(h) : null
}

export function initialSubTabFromUrl(): string {
  if (typeof window === 'undefined') return 'base'
  const sub = new URLSearchParams(window.location.search).get('sub')
  return sub && heroSubTabs.some(t => t.id === sub) ? sub : 'base'
}

export function initialGradeFor(heroId: number): string {
  const cat = heroesCatalog.find(c => c.id === heroId)
  if (cat?.rare === 3) return 'S'
  if (cat?.rare === 2) return 'A'
  if (cat?.rare === 1) return 'B'
  return 'S'
}

// 选定角色的当前品阶与小等阶（从 hero.star 中动态解析 100~600，如 401->SS 超越一阶）
export function starInfoFor(hero: HeroEntry): StarInfo {
  const star = hero.star || 300
  const starLevel = Math.floor(star / 100) // 1=B, 2=A, 3=S, 4=SS, 5=SSS, 6=Ω
  const phase = star % 100 // 0=基础阶, 1=超越一阶, 2=超越二阶, 3=超越三阶, 4=超越四阶
  const safeLevel = Math.min(Math.max(starLevel, 1), 6)

  const gradeNames: Record<number, string> = {
    1: 'B',
    2: 'A',
    3: 'S',
    4: 'SS',
    5: 'SSS',
    6: 'Ω',
  }
  const gradeName = gradeNames[safeLevel] || 'S'
  const iconPath = `extracted_assets/items/grades/star_${safeLevel}.png`

  let phaseText = ''
  if (!hero.unlocked) {
    phaseText = '未招募'
  } else if (safeLevel === 6) {
    phaseText = '超越巅峰'
  } else if (phase === 0) {
    phaseText = '基础阶'
  } else {
    const phaseNums = ['', '一', '二', '三', '四']
    phaseText = `超越${phaseNums[phase] || phase}阶`
  }

  return { safeLevel, phase, gradeName, iconPath, phaseText }
}

export function visibleHeroes(
  heroes: HeroEntry[],
  filterType: FilterType,
  keyword: string,
  sortField: SortField,
  sortOrder: SortOrder,
): HeroEntry[] {
  let list = heroes.slice()

  if (filterType === 'unlocked') {
    list = list.filter(h => h.unlocked)
  } else if (filterType === 'oath') {
    list = list.filter(h => h.is_oath)
  } else if (filterType === 'favorite') {
    list = list.filter(h => h.is_favorite)
  }

  // 关键字搜索支持官方名、自定义爱称、称号、拼音首字母、全拼缩写、ID、属性、神系
  const kw = keyword.trim().toLowerCase()
  if (kw) {
    list = list.filter(h => {
      return (
        String(h.id).includes(kw) ||
        h.official_name.toLowerCase().includes(kw) ||
        (h.custom_name || '').toLowerCase().includes(kw) ||
        h.name.toLowerCase().includes(kw) ||
        h.title.toLowerCase().includes(kw) ||
        h.pinyin_initial.toLowerCase().includes(kw) ||
        (h.full_pinyin_initials || '').toLowerCase().includes(kw) ||
        h.race_name.toLowerCase().includes(kw) ||
        h.element_name.toLowerCase().includes(kw)
      )
    })
  }

  list.sort((a, b) => {
    let diff = 0
    if (sortField === 'level') {
      diff = a.level - b.level
    } else if (sortField === 'star') {
      diff = a.star - b.star
    } else {
      diff = a.pinyin_initial.localeCompare(b.pinyin_initial, 'zh-CN')
    }
    if (diff === 0) diff = a.id - b.id
    return sortOrder === 'asc' ? diff : -diff
  })

  return list
}

export function equipStarStyle(star: number): EquipStarStyle {
  if (star >= 5) {
    return {
      border: 'border-amber-400',
      bg: 'bg-amber-500/10',
      badge: 'bg-amber-500 text-black',
      activeRing: 'border-warning bg-warning/10 ring-1 ring-warning/40 shadow-xs',
      hover: 'hover:border-warning/40 hover:bg-surface-secondary/40',
      tagColor: 'warning',
    }
  }
  if (star === 4) {
    return {
      border: 'border-purple-400',
      bg: 'bg-purple-500/10',
      badge: 'bg-purple-500 text-white',
      activeRing: 'border-purple-400 bg-purple-500/10 ring-1 ring-purple-400/40 shadow-xs',
      hover: 'hover:border-purple-400/40 hover:bg-surface-secondary/40',
      tagColor: 'accent',
    }
  }
  if (star === 3) {
    return {
      border: 'border-blue-400',
      bg: 'bg-blue-500/10',
      badge: 'bg-blue-500 text-white',
      activeRing: 'border-blue-400 bg-blue-500/10 ring-1 ring-blue-400/40 shadow-xs',
      hover: 'hover:border-blue-400/40 hover:bg-surface-secondary/40',
      tagColor: 'default',
    }
  }
  return {
    border: 'border-emerald-400',
    bg: 'bg-emerald-500/10',
    badge: 'bg-emerald-500 text-white',
    activeRing: 'border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400/40 shadow-xs',
    hover: 'hover:border-emerald-400/40 hover:bg-surface-secondary/40',
    tagColor: 'success',
  }
}

const slotRomanNumerals = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ']

export function slotRoman(pos: number): string {
  return slotRomanNumerals[pos - 1] || String(pos)
}
