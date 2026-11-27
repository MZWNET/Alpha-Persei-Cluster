import type { HeroEntry, HeroFullDetail } from '../../api/heroes'
import heroDetailsCatalog from '../../data/heroDetailsCatalog.json'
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

interface CatalogItem {
  id: number
  name: string
  title: string
  official_name: string
  pinyin_initial: string
  full_pinyin_initials?: string
  race_id: number
  race_name: string
  race_icon: string
  element_id: number
  element_name: string
  element_icon: string
  rare: number
  unlock_star: number
  avatar: string
}

interface DetailCatalogServant {
  id: number
  name: string
  portrait: string
  stage?: number
}

interface DetailCatalogSkill {
  id: number
  name: string
  type: string
  icon: string
  level: number
  intensify: number
}

interface DetailCatalogHero {
  id: number
  name: string
  portrait: string
  module_supported?: boolean
  servant?: DetailCatalogServant
  skills?: DetailCatalogSkill[]
  astrolabes?: Array<{ id: number; name: string }>
}

interface DetailCatalogEquipPrefab {
  pos: number
  suit_name: string
  icon: string
  star?: number
}

interface DetailsCatalogShape {
  heroes: Record<string, DetailCatalogHero>
  equip_prefabs: Record<string, DetailCatalogEquipPrefab>
}

// 官方自机 84 位修正者离线预置元数据（严格对齐官方 Catalog，杜绝幻觉）
export const defaultHeroes: HeroEntry[] = (heroesCatalog as unknown as CatalogItem[]).map(cat => ({
  id: cat.id,
  name: cat.name,
  title: cat.title,
  official_name: cat.official_name,
  custom_name: '',
  display_name: cat.official_name,
  pinyin_initial: cat.pinyin_initial || '#',
  full_pinyin_initials: cat.full_pinyin_initials || '',
  race_id: cat.race_id,
  race_name: cat.race_name,
  race_icon: cat.race_icon,
  element_id: cat.element_id,
  element_name: cat.element_name,
  element_icon: cat.element_icon,
  star: cat.unlock_star || 200,
  grade_name: cat.rare === 3 ? 'S' : cat.rare === 2 ? 'A' : 'B',
  level: 1,
  unlocked: false,
  is_favorite: false,
  is_oath: false,
  oath_level: 0,
  avatar: cat.avatar,
}))

// 6 大神系 5 星沉睡之子钥从定义（品质 5 星金色，官方物品图标与立绘齐全）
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
  const cat = (heroesCatalog as unknown as CatalogItem[]).find(c => c.id === heroId)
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

const fallbackTransitionSkills = [
  {
    skills: [
      { id: 101, name: '强化因子·近战', icon: 'extracted_assets/equipskills/icon_id101.png', level: 3 },
      { id: 124, name: '审判官', icon: 'extracted_assets/equipskills/icon_id124.png', level: 3 },
    ],
  },
  {
    skills: [
      { id: 101, name: '强化因子·近战', icon: 'extracted_assets/equipskills/icon_id101.png', level: 3 },
      { id: 125, name: '处刑者', icon: 'extracted_assets/equipskills/icon_id125.png', level: 3 },
    ],
  },
  {
    skills: [
      { id: 103, name: '突变磁场', icon: 'extracted_assets/equipskills/icon_id103.png', level: 3 },
      { id: 121, name: '唤灵力场Ⅰ', icon: 'extracted_assets/equipskills/icon_id121.png', level: 3 },
    ],
  },
  {
    skills: [
      { id: 112, name: '演化颗粒Ⅲ', icon: 'extracted_assets/equipskills/icon_id112.png', level: 3 },
      { id: 113, name: '念动矢量Ⅲ', icon: 'extracted_assets/equipskills/icon_id113.png', level: 3 },
    ],
  },
  {
    skills: [
      { id: 126, name: '破甲兵装', icon: 'extracted_assets/equipskills/icon_id126.png', level: 3 },
      { id: 127, name: '以太眩击', icon: 'extracted_assets/equipskills/icon_id127.png', level: 3 },
    ],
  },
  {
    skills: [
      { id: 115, name: '演化颗粒Ⅳ', icon: 'extracted_assets/equipskills/icon_id115.png', level: 3 },
      { id: 116, name: '念动矢量Ⅳ', icon: 'extracted_assets/equipskills/icon_id116.png', level: 3 },
    ],
  },
]

const fallbackTransitionSlotNames = ['槽位一', '槽位二', '槽位三', '槽位四', '槽位五', '槽位六']

// 离线/服务未就绪时的兜底全量元数据生成
export function buildFallbackDetail(hero: HeroEntry, starInfo: StarInfo): HeroFullDetail {
  const catalog = heroDetailsCatalog as unknown as DetailsCatalogShape
  const catalogHero: Partial<DetailCatalogHero> = catalog.heroes[String(hero.id)] || {}

  const skills = (catalogHero.skills || []).map(s => {
    const isDodge = s.type === '闪避'
    return {
      id: s.id,
      name: s.name,
      type: s.type,
      icon: s.icon,
      level: 1,
      add_level: 0,
      total_level: 1,
      intensify: s.intensify || 0,
      is_dodge: isDodge,
    }
  })

  // 武装钥从（离线状态默认未装配，保留官方推荐专属钥从元数据）
  const catalogServant = catalogHero.servant || null
  const servant = {
    id: 0,
    name: '未装载',
    portrait: '',
    icon: '',
    stage: 0,
    equipped: false,
    is_universal: false,
    star: 5,
    type: 0,
    race_id: 0,
    race_name: '',
    desc: '',
    effect_desc: '',
    ...(catalogServant
      ? {
          exclusive_servant: {
            id: catalogServant.id,
            name: catalogServant.name,
            portrait: catalogServant.portrait,
            stage: catalogServant.stage || 5,
          },
        }
      : {}),
  }

  const equipPrefabs = Object.values(catalog.equip_prefabs || {})
  const slots = [1, 2, 3, 4, 5, 6].map(pos => {
    const prefab = equipPrefabs.find(p => p.pos === pos)
    return {
      pos,
      equipped: true,
      name: prefab ? prefab.suit_name : `槽位 ${pos}`,
      suit_name: prefab ? prefab.suit_name : '圣女的战旗',
      level: 60,
      star: 5,
      icon: prefab ? prefab.icon : 'extracted_assets/equips/suit_1.png',
      enchants: [
        { id: 1, name: '强攻', icon: 'extracted_assets/equipskills/icon_id1.png', level: 3 },
        { id: 2, name: '狂怒', icon: 'extracted_assets/equipskills/icon_id2.png', level: 3 },
      ],
    }
  })

  const transitions = [1, 2, 3, 4, 5, 6].map(slot_id => {
    const cfg = fallbackTransitionSkills[slot_id - 1]!
    const total_level = cfg.skills.reduce((sum, s) => sum + s.level, 0)
    return {
      slot_id,
      slot_name: fallbackTransitionSlotNames[slot_id - 1]!,
      total_level,
      icon: cfg.skills[0]?.icon || '',
      skills: cfg.skills,
    }
  })

  // 芯片适配非固定槽位，默认 4 槽位
  const chips = [
    {
      slot_id: 1,
      slot_name: '槽位 1',
      equipped: true,
      id: 101,
      name: '突击强化芯片',
      desc: '战术芯片，强化修正者突击效能与战术协调。',
      role_type_name: '基础模块',
      icon: 'extracted_assets/chips/101.png',
    },
    {
      slot_id: 2,
      slot_name: '槽位 2',
      equipped: true,
      id: 102,
      name: '连携运作芯片',
      desc: '战术芯片，提升修正者连携反应与奥义积累。',
      role_type_name: '连携',
      icon: 'extracted_assets/chips/102.png',
    },
    {
      slot_id: 3,
      slot_name: '槽位 3',
      equipped: false,
      id: 0,
      name: '未装配芯片',
      desc: '',
      role_type_name: '',
      icon: '',
    },
    {
      slot_id: 4,
      slot_name: '槽位 4',
      equipped: false,
      id: 0,
      name: '未装配芯片',
      desc: '',
      role_type_name: '',
      icon: '',
    },
  ]

  const allAstrolabes = catalogHero.astrolabes || []
  const activeAstrolabes = allAstrolabes.slice(0, 3)

  return {
    hero_id: hero.id,
    name: hero.official_name,
    portrait: `extracted_assets/portraits/${hero.id}.png`,
    base: {
      level: hero.level || 80,
      star: hero.star || 300,
      grade_name: starInfo.gradeName,
      phase: starInfo.phase,
      phase_text: starInfo.phaseText,
      weapon_level: 60,
      weapon_break: 4,
      module_level: catalogHero.module_supported ? 3 : 0,
      module_supported: catalogHero.module_supported ?? false,
      unlocked: hero.unlocked,
    },
    servant,
    skills,
    equips: {
      slots,
      active_suits: hero.star >= 600 ? ['官方推荐刻印 (Ω 2件套)'] : ['官方推荐刻印 (3件套)'],
      is_omega: hero.star >= 600,
      suit_need: hero.star >= 600 ? 2 : 3,
    },
    transitions,
    chips,
    astrolabe: {
      active: activeAstrolabes,
      all_nodes: allAstrolabes,
    },
    oath: {
      is_oath: hero.is_oath,
      nick: hero.custom_name || '',
      oath_level: hero.is_oath ? hero.oath_level || 1 : 0,
      oath_time: 0,
      plot_progress: 4,
      plot_max: 5,
      like_level: 5,
      like_roman: 'Ⅴ',
      like_title: '好感度五级',
      like_exp: 400,
      like_exp_max: 400,
      like_total_exp: 1000,
      has_trust: false,
      trust_level: 0,
      trust_title: '未开放',
      trust_exp: 0,
      trust_exp_max: 0,
      trust_mood: 2,
      mood_name: '平静',
      mood_buff: '+10%',
    },
  }
}
