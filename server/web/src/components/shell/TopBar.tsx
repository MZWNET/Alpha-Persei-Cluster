import type { LucideIcon } from '@lucide/solid'
import {
  Award,
  Bot,
  Boxes,
  Database,
  Hexagon,
  Info,
  LayoutDashboard,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  Settings,
  ShoppingBag,
  Sliders,
  Sun,
  Swords,
  Trophy,
  Users,
  Wrench,
} from '@lucide/solid'
import { For, Show, createMemo, createSignal, onSettled } from 'solid-js'
import { cn } from '../../lib/classes'
import { useServer } from '../../state/server'
import { useTheme } from '../../state/theme'
import { IconButton } from '../ui/Button'
import { SearchInput, Select } from '../ui/Field'

interface SearchEntry {
  id: string
  title: string
  desc: string
  category: string
  keywords: string[]
  tabId: string
  icon: LucideIcon
}

type SearchResult =
  | Omit<SearchEntry, 'keywords'>
  | {
      id: string
      title: string
      desc: string
      category: string
      icon: LucideIcon
      action: () => void
    }

const searchIndex: SearchEntry[] = [
  {
    id: 'overview',
    title: '状态总览',
    desc: '服务运行状态、网络链路、在线人数、系统指标与控制台实时输出流',
    category: '导航',
    tabId: 'overview',
    keywords: ['总览', '状态', '概览', '链路', '端口', '日志', '指标', '签到', 'overview'],
    icon: LayoutDashboard,
  },
  {
    id: 'resources',
    title: '资源分发',
    desc: 'PC、Android、iPhone清单分发、安装包兼容副本与资源更新',
    category: '导航',
    tabId: 'resources',
    keywords: ['资源分发', 'iOS', 'iPhone', '清单', '307', '308', '331', '版本', '更新'],
    icon: Boxes,
  },
  {
    id: 'launch',
    title: '启动配置',
    desc: '管理监听端口、启动存档、CDN 和内核重启',
    category: '导航',
    tabId: 'launch',
    keywords: ['启动参数', '端口', 'DNS', 'CDN', '重启', '日志'],
    icon: Settings,
  },
  {
    id: 'accounts',
    title: '账号数据',
    desc: '账号档案、等级体力、修改昵称与签名、更换头像、贴纸画卷、快捷拓展坞',
    category: '导航',
    tabId: 'accounts',
    keywords: ['账号', '用户', '头像', '昵称', '签名', '体力', '贴纸', '画卷', 'admin', 'account'],
    icon: Users,
  },
  {
    id: 'heroes',
    title: '角色状态',
    desc: '全修正者图鉴、品阶神格、专属钥从同调、心链羁绊誓约',
    category: '导航',
    tabId: 'heroes',
    keywords: ['角色', '修正者', '神格', '钥从', '专属', '誓约', '心链', 'hero', 'heroes'],
    icon: Swords,
  },
  {
    id: 'inventory',
    title: '资源背包',
    desc: '资产全图鉴监控、货币素材、刻印分类、快捷添加至邮件草稿箱',
    category: '导航',
    tabId: 'inventory',
    keywords: ['背包', '道具', '资源', '刻印', '素材', '移转之辉', '草稿', 'inventory', 'item'],
    icon: Boxes,
  },
  {
    id: 'mail',
    title: '邮件系统',
    desc: 'GM 邮件拟制、物品附件多选投递、正文参数校验、投递历史审计',
    category: '导航',
    tabId: 'mail',
    keywords: ['邮件', '发邮件', '附件', 'GM', '投递', '审计', 'mail'],
    icon: Mail,
  },
  {
    id: 'gacha',
    title: '卡池管理',
    desc: '90抽必中、70抽扩充、自选钥从、大保底防歪锁定、保底抽数微调与预设方案',
    category: '导航',
    tabId: 'gacha',
    keywords: ['卡池', '抽卡', '探测', '保底', '防歪', '70抽', '90抽', '自选', 'gacha', 'draw'],
    icon: Sliders,
  },
  {
    id: 'shop',
    title: '商店系统',
    desc: '115 个官方交易区货架检视、每日/每周/每月周期商品配额重置与限购管控',
    category: '导航',
    tabId: 'shop',
    keywords: ['商店', '商城', '货架', '采购', '重置商品', '限购', '直购', 'shop', 'goods'],
    icon: ShoppingBag,
  },
  {
    id: 'battlepass',
    title: '战令信息',
    desc: '检视与重设大月卡战令档位、月卡权益、首充双倍、新手福利与累充记录',
    category: '导航',
    tabId: 'battlepass',
    keywords: ['战令', '大月卡', '首充', '充值', '双倍', '累充', '新手福利', '月卡', 'recharge', 'battlepass'],
    icon: Award,
  },
  {
    id: 'aichat',
    title: 'AI修正者聊天',
    desc: 'AI 修正者智能体对话、原装人设调谐、多模型装配、节日与生日邮件自动派发',
    category: '导航',
    tabId: 'aichat',
    keywords: ['ai', '聊天', '对话', '人设', '问候', '修正者聊天', '大模型', 'aichat', 'chat'],
    icon: Bot,
  },
  {
    id: 'settings',
    title: '其他设置',
    desc: '控制台基础设置、存档备份、服务热重载、战令与充值重置、功勋册、IDE 工具集',
    category: '导航',
    tabId: 'settings',
    keywords: ['设置', '配置', '运维', '备份', '热更', '热重载', 'settings', 'config'],
    icon: Settings,
  },
  {
    id: 'agreement',
    title: '关于',
    desc: '本项目的少量功能描述、可能的故障排障 FAQ、权限原理、数据隐私与个人声明',
    category: '导航',
    tabId: 'agreement',
    keywords: [
      '关于',
      '客服',
      '权限',
      '协议',
      '隐私',
      '安全',
      'faq',
      '排障',
      '端口',
      '管理员',
      '免责',
      '声明',
      'agreement',
      'about',
    ],
    icon: Info,
  },
  {
    id: 'action-hot-reload',
    title: '服务配置热重载',
    desc: '免重启即时热更公告配置、卡池调度方案与商店周期商品配置',
    category: '快捷操作',
    tabId: 'settings',
    keywords: ['热更', '热重载', '重载配置', 'reload', 'hot_reload'],
    icon: RefreshCw,
  },
  {
    id: 'action-backup',
    title: '备份当前存档',
    desc: '为面板当前选择的存档生成带精确时间戳的备份',
    category: '快捷操作',
    tabId: 'settings',
    keywords: ['备份', '数据库备份', 'backup', 'db', '快照'],
    icon: Database,
  },
  {
    id: 'action-hall-of-fame',
    title: '项目构建功勋册',
    desc: '检视参与项目研发的大模型出力指数与实战任务记录',
    category: '功勋谱',
    tabId: 'agreement',
    keywords: ['功勋册', '模型榜', '大模型', '排名', 'Gemini', 'DeepSeek', 'Claude', 'hall of fame'],
    icon: Trophy,
  },
  {
    id: 'action-ide-tools',
    title: '参与构建的 IDE 与工程工具链',
    desc: '检视 IDA Pro、WinDBG、AssetStudio、Unity 等工程工具环境',
    category: '功勋谱',
    tabId: 'agreement',
    keywords: ['ide', '工具', 'ida', 'windbg', 'x64dbg', 'assetstudio', 'antigravity', 'vscode'],
    icon: Wrench,
  },
]

export function TopBar(props: { onSelectTab?: (key: string) => void }) {
  const theme = useTheme()
  const server = useServer()
  const [searchQuery, setSearchQuery] = createSignal('')
  const [isSearchOpen, setSearchOpen] = createSignal(false)
  let searchContainer: HTMLDivElement | undefined

  const saveOptions = createMemo(() => {
    const options = server.saves().map(save => ({
      value: save.filename,
      label: `${save.name} · Lv.${save.level} · ${save.nick}`,
    }))
    if (!server.selectedSave()) {
      options.unshift({
        value: '',
        label: server.saveCatalogLoading() ? '读取存档…' : server.saveCatalogError() ? '存档加载失败' : '暂无存档',
      })
    }
    return options
  })

  const searchResults = createMemo<SearchResult[]>(() => {
    const query = searchQuery().trim().toLowerCase()
    if (!query) return []

    const dynamicItems: SearchResult[] = []
    if (/^\d{3,8}$/.test(query)) {
      const targetUid = Number.parseInt(query, 10)
      dynamicItems.push({
        id: `uid-${targetUid}`,
        title: `切换受控目标 UID 至 ${targetUid}`,
        desc: `将控制面板当前操作人环境切换为玩家 UID: ${targetUid}`,
        category: '账号操作',
        icon: Users,
        action: () => {
          server.setActiveUid(targetUid)
          props.onSelectTab?.('accounts')
        },
      })
    }

    const matched: SearchResult[] = searchIndex
      .filter(
        item =>
          item.title.toLowerCase().includes(query) ||
          item.desc.toLowerCase().includes(query) ||
          item.keywords.some(keyword => keyword.toLowerCase().includes(query)),
      )
      .map(({ keywords: _keywords, ...item }) => item)
    return [...dynamicItems, ...matched]
  })

  const handleSelectResult = (item: SearchResult) => {
    if ('action' in item) {
      item.action()
    } else if (item.tabId && props.onSelectTab) {
      const contributor = item.id === 'action-hall-of-fame' || item.id === 'action-ide-tools'
      if (contributor) {
        const url = new URL(window.location.href)
        url.searchParams.set('tab', 'dev')
        window.history.replaceState(null, '', url.toString())
      }
      props.onSelectTab(item.tabId)
      if (contributor) window.dispatchEvent(new PopStateEvent('popstate'))
    }
    setSearchQuery('')
    setSearchOpen(false)
  }

  onSettled(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainer && !searchContainer.contains(event.target as Node)) setSearchOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  })

  return (
    <header class="sticky top-0 z-40 border-b border-separator bg-background/85 backdrop-blur-xl">
      <div class="mx-auto flex h-14 w-full max-w-[1600px] items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <div class="flex min-w-0 items-center gap-2.5">
          <span class="grid size-8 shrink-0 place-items-center rounded-2xl bg-foreground text-background">
            <Hexagon class="size-4" strokeWidth={2.5} />
          </span>
          <span class="hidden truncate text-sm font-semibold tracking-tight lg:inline">{server.consoleName()}</span>
        </div>

        <span class="hidden shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-xs font-medium leading-4 text-accent-soft-foreground lg:inline">
          当前 UID: {server.activeUid()}
        </span>

        <div class="min-w-0 flex-1 md:w-72 md:flex-none xl:w-80">
          <Select
            options={saveOptions()}
            value={server.selectedSave()}
            disabled={server.saveCatalogLoading() || server.saves().length === 0}
            onValueChange={filename => server.selectSave(filename)}
            class="h-8 text-xs"
          />
        </div>

        <button
          type="button"
          title={`缺少渠道信息时的默认业务版本；游戏连接按渠道原生BASE独立判定 (Build ${server.resVersionInfo()?.current_version || '229'})`}
          onClick={() => {
            const list = server.resVersionInfo()?.supported_versions || ['229', '311', '321']
            const current = server.resVersionInfo()?.current_version || '229'
            const next = list[(list.indexOf(current) + 1) % list.length] || '229'
            void server.switchVersion(next)
          }}
          class={cn(
            'hidden shrink-0 cursor-pointer select-none rounded-md px-1.5 py-0.5 text-xs font-medium leading-4 transition-opacity duration-[var(--duration-fast)] hover:opacity-85 md:block',
            server.resVersionInfo()?.current_version !== '229'
              ? 'bg-accent-soft text-accent-soft-foreground'
              : 'bg-muted/10 text-foreground',
          )}
        >
          默认业务: Build {server.resVersionInfo()?.current_version || '229'}
          <Show when={server.resVersionLoading()}> 切换中...</Show>
        </button>

        <div class="ms-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <div ref={searchContainer} class="relative hidden w-[260px] xl:block">
            <div
              class="relative"
              onFocusIn={() => {
                if (searchQuery().trim()) setSearchOpen(true)
              }}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  const first = searchResults()[0]
                  if (first) handleSelectResult(first)
                } else if (event.key === 'Escape') {
                  setSearchOpen(false)
                }
              }}
            >
              <SearchInput
                value={searchQuery()}
                onValueChange={value => {
                  setSearchQuery(value)
                  setSearchOpen(value.trim().length > 0)
                }}
                placeholder="搜索面板 / 战令 / UID..."
              />
            </div>

            <Show when={isSearchOpen() && searchResults().length > 0}>
              <div class="cp-scroll absolute top-full right-0 left-0 z-50 mt-1.5 max-h-[360px] space-y-1 overflow-y-auto rounded-xl border border-separator/80 bg-surface p-1.5 shadow-xl">
                <div class="flex items-center justify-between px-2 py-1 text-[10px] font-semibold tracking-wider text-muted uppercase">
                  <span>匹配到 {searchResults().length} 项结果</span>
                  <span class="font-mono text-[9px]">按 Enter 直达首项</span>
                </div>
                <For each={searchResults()}>
                  {item => (
                    <div
                      onClick={() => handleSelectResult(item)}
                      class="group flex cursor-pointer items-start gap-2.5 rounded-lg p-2 transition-colors duration-[var(--duration-fast)] hover:bg-surface-hover"
                    >
                      <div class="flex size-7 shrink-0 items-center justify-center rounded-md border border-separator/50 bg-surface-secondary transition-colors duration-[var(--duration-fast)] group-hover:border-accent/30 group-hover:bg-accent/15">
                        <item.icon class="size-3.5 text-muted transition-colors duration-[var(--duration-fast)] group-hover:text-accent" />
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-1.5">
                          <span class="truncate text-xs font-semibold text-foreground transition-colors duration-[var(--duration-fast)] group-hover:text-accent">
                            {item.title}
                          </span>
                          <span class="shrink-0 rounded bg-surface-secondary px-1.5 py-0.2 text-[10px] font-medium text-muted">
                            {item.category}
                          </span>
                        </div>
                        <p class="mt-0.5 line-clamp-1 text-[11px] leading-tight text-muted">{item.desc}</p>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </div>

          <IconButton
            label={theme.resolved() === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
            size="sm"
            onClick={() => theme.setMode(theme.resolved() === 'dark' ? 'light' : 'dark')}
          >
            <Show when={theme.resolved() === 'dark'} fallback={<Moon class="size-4" />}>
              <Sun class="size-4" />
            </Show>
          </IconButton>

          <Show when={server.authEnabled()}>
            <div title="锁定控制台 (退出当前管理会话)">
              <IconButton label="锁定控制台" size="sm" class="text-muted" onClick={() => void server.logoutAdmin()}>
                <Lock class="size-4" />
              </IconButton>
            </div>
          </Show>

          <span class="mx-1 hidden h-5 w-px bg-separator sm:block" />

          <div class="flex select-none items-center gap-2.5" title={`操作人：${server.operatorName()}`}>
            <span class="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-xs font-medium text-white">
              {server.operatorName() ? server.operatorName().slice(0, 1).toUpperCase() : '管'}
            </span>
            <div class="hidden leading-tight sm:block">
              <div class="text-[13px] font-medium">
                {server.operatorName() === 'admin' ? '系统管理员' : server.operatorName()}
              </div>
              <div class="font-mono text-[11px] text-muted">{server.operatorName()}</div>
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}
