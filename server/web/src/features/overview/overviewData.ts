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

export function getLinkDisplay(isOnline: boolean, state: string): LinkDisplay {
  if (!isOnline || state === 'unstarted') return { text: '未启动', tone: 'accent' }
  if (state === 'connected') return { text: '已连接', tone: 'success' }
  if (state === 'ready') return { text: '就绪', tone: 'warning' }
  return { text: '异常', tone: 'danger' }
}

export function getModules(status: OverviewStatusData | null, isOnline: boolean): ModuleMountStatus[] {
  const raw = status?.modules || []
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
    local: status?.uptime?.local_formatted || status?.uptime_formatted || '暂无数据',
    cumulative: status?.uptime?.cumulative_formatted || '暂无数据',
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
