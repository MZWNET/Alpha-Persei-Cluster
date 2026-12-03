import type { LucideIcon } from '@lucide/solid'
import type { Component } from 'solid-js'
import {
  Award,
  Bot,
  Boxes,
  Database,
  Info,
  LayoutDashboard,
  Settings,
  ShoppingBag,
  Sliders,
  Swords,
  Users,
  Mail,
} from '@lucide/solid'
import AccountsPanel from '../../features/accounts/AccountsPanel'
import AgreementPanel from '../../features/agreement/AgreementPanel'
import AIChatPanel from '../../features/ai-chat/AIChatPanel'
import BattlePassPanel from '../../features/battlepass/BattlePassPanel'
import GachaPanel from '../../features/gacha/GachaPanel'
import HeroesPanel from '../../features/heroes/HeroesPanel'
import InventoryPanel from '../../features/inventory/InventoryPanel'
import LaunchSettingsPanel from '../../features/launch-settings/LaunchSettingsPanel'
import MailPanel from '../../features/mail/MailPanel'
import OverviewPanel from '../../features/overview/OverviewPanel'
import ResourcesPanel from '../../features/resources/ResourcesPanel'
import SavesPanel from '../../features/saves/SavesPanel'
import SettingsPanel from '../../features/settings/SettingsPanel'
import ShopPanel from '../../features/shop/ShopPanel'

export interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  Panel: Component
  /** 该项是新分组的起点，渲染一条分隔线 */
  groupStart?: boolean
  badge?: string
}

export const navItems: NavItem[] = [
  { id: 'overview', label: '状态总览', icon: LayoutDashboard, Panel: OverviewPanel },
  { id: 'resources', label: '资源分发', icon: Boxes, Panel: ResourcesPanel },
  { id: 'launch', label: '启动配置', icon: Settings, Panel: LaunchSettingsPanel },
  { id: 'accounts', label: '账号数据', icon: Users, Panel: AccountsPanel },
  { id: 'saves', label: '存档管理', icon: Database, Panel: SavesPanel, badge: 'NEW' },
  { id: 'heroes', label: '角色状态', icon: Swords, Panel: HeroesPanel },
  { id: 'inventory', label: '资源背包', icon: Boxes, Panel: InventoryPanel },
  { id: 'mail', label: '邮件系统', icon: Mail, Panel: MailPanel },
  { id: 'gacha', label: '卡池管理', icon: Sliders, Panel: GachaPanel },
  { id: 'shop', label: '商店系统', icon: ShoppingBag, Panel: ShopPanel },
  { id: 'battlepass', label: '战令信息', icon: Award, Panel: BattlePassPanel },
  { id: 'aichat', label: 'AI修正者聊天', icon: Bot, Panel: AIChatPanel, badge: 'NEW' },
  { id: 'settings', label: '其他设置', icon: Settings, Panel: SettingsPanel, groupStart: true },
  { id: 'agreement', label: '关于', icon: Info, Panel: AgreementPanel },
]

export function tabIdFromHash(): string | null {
  const raw = window.location.hash.replace('#', '')
  const id = raw.split('?')[0]?.split('&')[0]
  if (id && navItems.some(item => item.id === id)) return id
  return null
}
