import type { ApiResponse } from './client'
import { apiRequest, getActiveUid } from './client'

export interface HeroStatsData {
  owned_count: number
  total_official: number
  oath_count: number
  favorite_count: number
  omega_count: number
}

export interface HeroEntry {
  id: number
  name: string
  title: string
  official_name: string
  custom_name?: string
  display_name: string
  pinyin_initial: string
  full_pinyin_initials?: string
  race_id: number
  race_name: string
  race_icon: string
  element_id: number
  element_name: string
  element_icon: string
  star: number
  grade_name: string
  level: number
  unlocked: boolean
  is_favorite: boolean
  is_oath: boolean
  oath_level: number
  avatar: string
}

interface HeroBaseDetail {
  level: number
  star: number
  grade_name: string
  phase: number
  phase_text: string
  weapon_level: number
  weapon_break: number
  module_level: number
  module_supported: boolean
  unlocked: boolean
}

export interface HeroServantDetail {
  id: number
  name: string
  portrait: string
  icon?: string
  stage: number
  equipped?: boolean
  is_universal?: boolean
  star?: number
  type?: number
  race_id?: number
  race_name?: string
  desc?: string
  effect_desc?: string
  exclusive_servant?: {
    id: number
    name: string
    portrait: string
    stage?: number
    owned?: boolean
    desc?: string
    race_id?: number
    race_name?: string
  }
}

export interface HeroSkillItem {
  id: number
  name: string
  type: string
  icon: string
  level: number
  add_level?: number
  total_level?: number
  intensify: number
  is_dodge?: boolean
}

interface HeroEquipEnchant {
  id: number
  name: string
  icon: string
  level: number
}

export interface HeroEquipSlot {
  pos: number
  equipped: boolean
  name: string
  suit_name: string
  level: number
  star: number
  icon: string
  enchants: HeroEquipEnchant[]
}

interface HeroEquipsData {
  slots: HeroEquipSlot[]
  active_suits: string[]
  is_omega?: boolean
  suit_need?: number
}

export interface HeroTransitionSkill {
  id: number
  name: string
  icon: string
  level: number
}

interface HeroTransitionSlot {
  slot_id: number
  slot_name: string
  total_level: number
  icon: string
  skills: HeroTransitionSkill[]
}

export interface HeroChipItem {
  slot_id: number
  slot_name?: string
  equipped?: boolean
  id: number
  name: string
  desc?: string
  icon?: string
  picture_id?: string
  role_type_id?: number
  role_type_name?: string
  cost?: number
}

interface HeroAstrolabeNode {
  id: number
  name: string
}

interface HeroAstrolabeData {
  active: HeroAstrolabeNode[]
  all_nodes: HeroAstrolabeNode[]
}

interface HeroOathDetail {
  is_oath: boolean
  nick: string
  oath_level: number
  oath_time: number
  plot_progress: number
  plot_max?: number
  // 一阶好感 (Like / 基础档案好感)
  like_level?: number
  like_roman?: string
  like_title?: string
  like_exp?: number
  like_exp_max?: number
  like_total_exp?: number
  // 二阶专属交心 (Trust)
  has_trust?: boolean
  trust_level?: number
  trust_title?: string
  trust_exp?: number
  trust_exp_max?: number
  trust_mood?: number
  mood_name?: string
  mood_rate?: number
  mood_buff?: string
}

export interface HeroFullDetail {
  hero_id: number
  name: string
  portrait: string
  base: HeroBaseDetail
  servant: HeroServantDetail
  skills: HeroSkillItem[]
  equips: HeroEquipsData
  transitions: HeroTransitionSlot[]
  chips: HeroChipItem[]
  astrolabe: HeroAstrolabeData
  oath: HeroOathDetail
}

// ===========================================================================
// 玩家角色 (/api/gm/heroes)
// ===========================================================================

export async function fetchHeroesList(
  uid: number = getActiveUid(),
): Promise<ApiResponse<{ heroes: HeroEntry[]; total: number; stats?: HeroStatsData }>> {
  return apiRequest(`/api/gm/heroes/list?uid=${uid}`)
}

export async function fetchHeroDetail(
  heroId: number,
  uid: number = getActiveUid(),
): Promise<ApiResponse<HeroFullDetail>> {
  return apiRequest(`/api/gm/heroes/detail?uid=${uid}&hero_id=${heroId}`)
}
