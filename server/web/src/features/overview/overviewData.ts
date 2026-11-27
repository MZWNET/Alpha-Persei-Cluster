import type { ModuleMountStatus, OverviewStatusData } from '../../api/overview'
import type { Tone } from '../../components/ui/tone'

export interface MetricPoint {
  time: string
  memoryMb: number
  netKbps: number
}

export interface MetricChart {
  topTick: string
  midTick: string
  bottomTick: string
  curFormatted: string
  peakFormatted: string
  pointsStr: string
  areaStr: string
  lastCoord: { x: number; y: number }
}

export interface SignCalendarData {
  year: number
  month: number
  today: number
  signedDays: number[]
  signedDates: Set<string>
  isSignedToday: boolean
  totalSigned: number
  daysInMonth: number
}

export interface LinkDisplay {
  text: string
  tone: Tone
}

// 默认 42 大核心架构服务模块挂载矩阵（当后台离线时的自愈兜底基准，涵盖 7 大系统层）
const fallbackModules: ModuleMountStatus[] = [
  // 1. 基础网络与接入网关 (8 项)
  {
    id: 'server_net',
    name: 'server_net',
    code: '8102 网关与客户端握手分流',
    status: '就绪',
    desc: '8102 端口 · 客户端分流与握手',
    tone: 'success',
  },
  {
    id: 'core',
    name: 'core',
    code: '8105 TCP 主循环与网络中枢',
    status: '运行中',
    desc: '8105 TCP · 核心网络驱动与长连接',
    tone: 'success',
  },
  {
    id: 'login',
    name: 'login',
    code: '登录洪流与会话管线 (LoginPipeline)',
    status: '已挂载',
    desc: '10043/10001/10011 登录洪流突发调度',
    tone: 'success',
  },
  {
    id: 'battle_server',
    name: 'battle_server',
    code: '6105 UDP 物理战斗服 (KCP)',
    status: '已就绪',
    desc: '20B对称无conv · 局内同步与战毕结算',
    tone: 'success',
  },
  {
    id: 'https_sdk',
    name: 'https_sdk',
    code: '443 HTTPS 原生 SDK 直通鉴权',
    status: '已就绪',
    desc: '免密直通/区服列表/适龄提示/公告接管',
    tone: 'success',
  },
  {
    id: 'cdn_proxy',
    name: 'cdn_proxy',
    code: '官方 CDN 智能穿透抓包网关',
    status: '本地模式',
    desc: '双向流式零内存代理落盘',
    tone: 'default',
  },
  {
    id: 'dns_server',
    name: 'dns_server',
    code: '本地轻量 UDP:53 DNS 服务',
    status: '本地拦截',
    desc: '局域网域名解析与无感劫持',
    tone: 'default',
  },
  {
    id: 'server_daemon',
    name: 'server_daemon',
    code: '双进程守护与崩溃自愈巡检',
    status: '已就绪',
    desc: '心跳保活/异常捕获/崩溃自愈重启机制',
    tone: 'success',
  },

  // 2. 核心中枢、编解码与响应生成 (4 项)
  {
    id: 'generator',
    name: 'generator',
    code: '全协议响应生成器与动态组帧引擎',
    status: '运行中',
    desc: '业务查库/动态序列化/响应帧装配调度',
    tone: 'success',
  },
  {
    id: 'codec',
    name: 'codec',
    code: '协议编解码中枢 (Protobuf/结构体)',
    status: '运行中',
    desc: '200+ 协议双向序列化与动态逆向组包',
    tone: 'success',
  },
  {
    id: 'account_db',
    name: 'account_db',
    code: 'SQLite 核心数据层 (217张业务表)',
    status: '就绪',
    desc: '每线程独立连接/事务管控/原子持久化',
    tone: 'success',
  },
  {
    id: 'operations',
    name: 'operations',
    code: 'CS协议操作码与业务逻辑分发',
    status: '已挂载',
    desc: '操作类注册/协议分发/逻辑落库调度',
    tone: 'success',
  },

  // 3. 修正者养成与战术系统 (6 项)
  {
    id: 'hero_service',
    name: 'hero_service',
    code: '修正者养成与神格重构系统',
    status: '已挂载',
    desc: '63位自机全星级/等级/突破/跃迁',
    tone: 'success',
  },
  {
    id: 'equip_service',
    name: 'equip_service',
    code: '刻印赋能与专属钥从同调',
    status: '已挂载',
    desc: '82套专属刻印/品阶/神系重构',
    tone: 'success',
  },
  {
    id: 'servant_service',
    name: 'servant_service',
    code: '钥从觉醒与沉睡之子召唤系统',
    status: '已挂载',
    desc: '沉睡之子唤醒/神系专属钥从超越',
    tone: 'success',
  },
  {
    id: 'chip_service',
    name: 'chip_service',
    code: '修正者神格芯片管理系统',
    status: '已挂载',
    desc: '芯片插槽/方案配置/词条自检',
    tone: 'success',
  },
  {
    id: 'cooperation_skill_server',
    name: 'cooperation_skill',
    code: '连携奥义与组合技能中枢',
    status: '已挂载',
    desc: '连携出场计量/熟练度进度/奥义组合',
    tone: 'success',
  },
  {
    id: 'team_server',
    name: 'team_server',
    code: '预设编队与助战派遣服务',
    status: '已挂载',
    desc: '编队增量记录/关卡推荐阵容持久化',
    tone: 'success',
  },

  // 4. 资产、经济与物资流转 (5 项)
  {
    id: 'inventory_service',
    name: 'inventory_service',
    code: '背包物资与全道具资产管理',
    status: '已挂载',
    desc: '1,757项纯净资产/自选箱/表情原子差量',
    tone: 'success',
  },
  {
    id: 'shop_service',
    name: 'shop_service',
    code: '采购商城与计费货架交易系统',
    status: '已挂载',
    desc: '115个官方货架/限购管控与周期重置',
    tone: 'success',
  },
  {
    id: 'mail_service',
    name: 'mail_service',
    code: '全服邮件与系统奖励分发',
    status: '已挂载',
    desc: '补偿/附件/全局邮件分发通道',
    tone: 'success',
  },
  {
    id: 'fatigue_service',
    name: 'fatigue_service',
    code: '体力自然恢复与消耗结算服务',
    status: '已挂载',
    desc: '360秒滴答递增/耐力药剂核销/溢出暂存',
    tone: 'success',
  },
  {
    id: 'periodic_gift_service',
    name: 'periodic_gift_service',
    code: '周期连续时间礼包与月卡',
    status: '已挂载',
    desc: '7日/14日/月卡周期订阅管理',
    tone: 'success',
  },

  // 5. 抽卡、关卡与核心玩法 (8 项)
  {
    id: 'draw_service',
    name: 'draw_service',
    code: '4大保底抽卡与防歪机制',
    status: '已挂载',
    desc: '199卡池全量清单/软保底线性递增',
    tone: 'success',
  },
  {
    id: 'stage_service',
    name: 'stage_service',
    code: '关卡章节与挑战进度预设',
    status: '已挂载',
    desc: '主线/困难/支线三表体系/关卡进程检视',
    tone: 'success',
  },
  {
    id: 'polyhedron_service',
    name: 'polyhedron_service',
    code: '多维变量 (肉鸽玩法) 状态机',
    status: '已挂载',
    desc: '信标选择/终端强化/记忆宝藏探索',
    tone: 'success',
  },
  {
    id: 'rogueteam_service',
    name: 'rogueteam_service',
    code: '虚构推演 (肉鸽小队/88xxx) 状态机',
    status: '已挂载',
    desc: '28科技树/7列分支地图生成与多维掉落',
    tone: 'success',
  },
  {
    id: 'weekly_challenge_service',
    name: 'weekly_challenge',
    code: '历战轮回与黑区净化周常中枢',
    status: '已挂载',
    desc: '梦境再构/黑区异变/周期积分结算',
    tone: 'success',
  },
  {
    id: 'autochess_service',
    name: 'autochess_service',
    code: '决斗王自走棋 PVE/PVP 对弈',
    status: '已挂载',
    desc: '自走棋对弈状态机与羁绊结算',
    tone: 'success',
  },
  {
    id: 'minigame_service',
    name: 'minigame_service',
    code: '常驻小游戏与活动玩法调度',
    status: '已挂载',
    desc: '浮光绎曲音乐会/鸣律探微等',
    tone: 'success',
  },
  {
    id: 'activity_lottery',
    name: 'activity_lottery',
    code: '限时活动扭蛋与抽奖奖池引擎',
    status: '已挂载',
    desc: '活动代币消耗/分级奖池与大奖轮换',
    tone: 'success',
  },

  // 6. 好感羁绊与后宅休闲 (5 项)
  {
    id: 'backhome_service',
    name: 'backhome_service',
    code: '游园街委托与后宅烹饪经营',
    status: '已挂载',
    desc: '游园街委托/全菜谱研发/好感度',
    tone: 'success',
  },
  {
    id: 'trust_service',
    name: 'trust_service',
    code: '修正者好感度与心境羁绊系统',
    status: '已挂载',
    desc: '信物交互/心境物语/剧情语音解锁',
    tone: 'success',
  },
  {
    id: 'oath_service',
    name: 'oath_service',
    code: '修正者誓约系统与专属婚书',
    status: '已挂载',
    desc: '纯爱信物交付/誓约仪式/婚书落盘',
    tone: 'success',
  },
  {
    id: 'peripheral_service',
    name: 'peripheral_service',
    code: '外围系统与个性化偏好配置',
    status: '已挂载',
    desc: '大厅场景/音乐切换/名片装扮',
    tone: 'success',
  },
  {
    id: 'archive_service',
    name: 'archive_service',
    code: '图鉴档案与剧情画廊收集系统',
    status: '已挂载',
    desc: '敌兵图鉴/插画原画/音乐唱片收藏',
    tone: 'success',
  },

  // 7. 中枢引擎与周期调度 (6 项)
  {
    id: 'ai_bot_service',
    name: 'ai_bot_service',
    code: 'AI 修正者大语言对话中枢',
    status: '已挂载',
    desc: '多模型大语言交互与人设拟真',
    tone: 'success',
  },
  {
    id: 'achievement_service',
    name: 'achievement_service',
    code: '成就动态自愈引擎中枢',
    status: '已挂载',
    desc: '478/478全成就实时驱动与弹窗',
    tone: 'success',
  },
  {
    id: 'event_bus',
    name: 'event_bus',
    code: '全局事件总线引擎 (EventBus)',
    status: '运行中',
    desc: 'STAGE_PASS/HERO_UP/ITEM_CHANGE核心广播',
    tone: 'success',
  },
  {
    id: 'task_listener',
    name: 'task_listener',
    code: '日常与周常任务驱动监听器',
    status: '已挂载',
    desc: '任务目标判定/进度更新/数据监听',
    tone: 'success',
  },
  {
    id: 'illustrated_listener',
    name: 'illustrated_listener',
    code: '图鉴全量解锁与动态索引体系',
    status: '已挂载',
    desc: '自机立绘/怪物/神系情报实时穿透',
    tone: 'success',
  },
  {
    id: 'lazy_timer',
    name: 'lazy_timer',
    code: '跨日刷新与周期惰性定时引擎',
    status: '运行中',
    desc: '自然日刷新判定/心跳脉冲/跨周重置',
    tone: 'success',
  },
]

export function getLinkDisplay(isOnline: boolean, state: string): LinkDisplay {
  if (!isOnline || state === 'unstarted') return { text: '未启动', tone: 'accent' }
  if (state === 'connected') return { text: '已连接', tone: 'success' }
  if (state === 'ready') return { text: '就绪', tone: 'warning' }
  return { text: '异常', tone: 'danger' }
}

export function getModules(status: OverviewStatusData | null, isOnline: boolean): ModuleMountStatus[] {
  const raw = status?.modules || fallbackModules
  if (!isOnline) {
    return raw.map(mod => ({
      ...mod,
      status: '未启动',
      tone: 'accent' as Tone,
    }))
  }
  return raw
}

export function getSignCalendar(status: OverviewStatusData | null): SignCalendarData {
  const now = new Date()
  const sign = status?.sign_in
  const year = sign?.year ?? now.getFullYear()
  const month = sign?.month ?? now.getMonth() + 1
  const todayDay = sign?.today ?? now.getDate()
  const signedDays = sign?.signed_days ?? []

  const signedDates = new Set(
    sign?.signed_dates ??
      signedDays.map(day => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`),
  )

  return {
    year,
    month,
    today: todayDay,
    signedDays,
    signedDates,
    isSignedToday: sign?.is_signed_today ?? false,
    totalSigned: sign?.total_signed ?? signedDays.length,
    daysInMonth: new Date(year, month, 0).getDate(),
  }
}

export function getSignProgress(data: SignCalendarData): number {
  return Math.min(100, Math.round((data.totalSigned / (data.daysInMonth || 30)) * 100))
}

export function getUptimeText(
  status: OverviewStatusData | null,
  isOnline: boolean,
): { local: string; cumulative: string } {
  if (!isOnline) return { local: '未启动', cumulative: '未启动' }
  return {
    local: status?.uptime?.local_formatted || status?.uptime_formatted || '0小时 0分 0秒',
    cumulative: status?.uptime?.cumulative_formatted || '86小时 40分',
  }
}

export function initialMetricHistory(): MetricPoint[] {
  const initial: MetricPoint[] = []
  const now = Date.now()
  for (let i = 14; i >= 0; i--) {
    const t = new Date(now - i * 1000)
    initial.push({
      time: String(t.getSeconds()).padStart(2, '0'),
      memoryMb: 0,
      netKbps: 0,
    })
  }
  return initial
}

export function appendMetricPoint(prev: MetricPoint[], memoryMb: number, netKbps: number): MetricPoint[] {
  const now = new Date()
  const time = String(now.getSeconds()).padStart(2, '0')
  return [
    ...prev.slice(1),
    {
      time,
      memoryMb: Math.round(memoryMb * 10) / 10,
      netKbps: Math.round(netKbps * 10) / 10,
    },
  ]
}

// 内存图表：动态单位纵轴（MB/GB 自动切换）与 300x70 视窗坐标
export function buildMemChart(history: MetricPoint[], serverPeakMem: number): MetricChart {
  const memValues = history.map(p => p.memoryMb)
  const curVal = memValues[memValues.length - 1] ?? 0
  const peakVal = Math.max(...memValues, curVal, serverPeakMem)

  const maxVal = Math.max(...memValues, serverPeakMem, 10)
  const yMax = Math.max(60, Math.ceil((maxVal * 1.15) / 20) * 20)
  const yMid = yMax / 2

  const isGb = yMax >= 1024
  const topTick = isGb ? `${(yMax / 1024).toFixed(1)} GB` : `${Math.round(yMax)} MB`
  const midTick = isGb ? `${(yMid / 1024).toFixed(1)} GB` : `${Math.round(yMid)} MB`
  const bottomTick = isGb ? '0 GB' : '0 MB'

  const curFormatted = isGb ? `${(curVal / 1024).toFixed(2)} GB` : `${curVal.toFixed(1)} MB`
  const peakFormatted = isGb ? `${(peakVal / 1024).toFixed(2)} GB` : `${peakVal.toFixed(1)} MB`

  const coords = history.map((p, idx) => chartCoord(idx, p.memoryMb, yMax))
  const pointsStr = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
  const areaStr = `0,64 ${pointsStr} 300,64`

  return {
    topTick,
    midTick,
    bottomTick,
    curFormatted,
    peakFormatted,
    pointsStr,
    areaStr,
    lastCoord: coords[coords.length - 1] || { x: 300, y: 64 },
  }
}

// 网络图表：空闲时保留 10 KB/s 量程底线，图线平直贴底
export function buildNetChart(history: MetricPoint[]): MetricChart {
  const netValues = history.map(p => p.netKbps)
  const curVal = netValues[netValues.length - 1] ?? 0
  const peakVal = Math.max(...netValues, curVal)

  const maxVal = Math.max(...netValues, 0)
  const yMax = Math.max(10, Math.ceil((maxVal * 1.25) / 5) * 5)
  const yMid = yMax / 2

  const isMb = yMax >= 1024
  const topTick = isMb ? `${(yMax / 1024).toFixed(1)} MB/s` : `${Math.round(yMax)} KB/s`
  const midTick = isMb ? `${(yMid / 1024).toFixed(1)} MB/s` : `${Math.round(yMid)} KB/s`
  const bottomTick = isMb ? '0 MB/s' : '0 KB/s'

  const curFormatted = isMb ? `${(curVal / 1024).toFixed(2)} MB/s` : `${curVal.toFixed(1)} KB/s`
  const peakFormatted = isMb ? `${(peakVal / 1024).toFixed(2)} MB/s` : `${peakVal.toFixed(1)} KB/s`

  const coords = history.map((p, idx) => chartCoord(idx, p.netKbps, yMax))
  const pointsStr = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
  const areaStr = `0,64 ${pointsStr} 300,64`

  return {
    topTick,
    midTick,
    bottomTick,
    curFormatted,
    peakFormatted,
    pointsStr,
    areaStr,
    lastCoord: coords[coords.length - 1] || { x: 300, y: 64 },
  }
}

function chartCoord(idx: number, value: number, yMax: number): { x: number; y: number } {
  const w = 300
  const h = 70
  const padTop = 6
  const padBottom = 6
  const plotH = h - padTop - padBottom
  const x = (idx / 14) * w
  const ratio = Math.min(1, Math.max(0, value / (yMax || 1)))
  const y = h - padBottom - ratio * plotH
  return { x, y }
}

export function logLineClass(line: string, wideFrameRules: boolean): string {
  if (line.includes('[ERROR]') || line.includes('FAIL')) return 'text-danger font-medium'
  if (line.includes('[WARN]')) return 'text-warning font-medium'
  const isFrame = wideFrameRules
    ? line.includes('[FRAME]') ||
      line.includes('CS_') ||
      line.includes('SC_') ||
      line.includes('cs_') ||
      line.includes('sc_') ||
      line.includes('[PUSH') ||
      line.includes('[TCP')
    : line.includes('[FRAME]') || line.includes('CS_') || line.includes('SC_')
  if (isFrame) return 'text-accent font-medium'
  if (line.includes('[INFO]')) return wideFrameRules ? 'text-foreground/80' : 'text-foreground/90'
  return 'text-foreground/90'
}

export function filterLogLines(lines: string[], query: string): string[] {
  const q = query.trim().toLowerCase()
  if (!q) return lines
  return lines.filter(line => line.toLowerCase().includes(q))
}

export interface CalendarDayCell {
  day: number
  isOutsideMonth: boolean
  isSigned: boolean
  isToday: boolean
}

// 本月日历网格：周日为起始列（原 HeroUI en 默认），前置补齐上月占位
export function buildMonthGrid(data: SignCalendarData): CalendarDayCell[][] {
  const leading = new Date(data.year, data.month - 1, 1).getDay()
  const cells: CalendarDayCell[] = []
  for (let i = 0; i < leading; i++) {
    cells.push({ day: 0, isOutsideMonth: true, isSigned: false, isToday: false })
  }
  for (let day = 1; day <= data.daysInMonth; day++) {
    const dateStr = `${data.year}-${String(data.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    cells.push({
      day,
      isOutsideMonth: false,
      isSigned: data.signedDates.has(dateStr),
      isToday: day === data.today,
    })
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: 0, isOutsideMonth: true, isSigned: false, isToday: false })
  }
  const weeks: CalendarDayCell[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7))
  }
  return weeks
}
