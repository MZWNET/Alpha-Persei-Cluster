import type { CycleKind } from '../../api/account'

export const cycleLabels: Record<CycleKind, string> = {
  daily: '每日任务',
  weekly: '每周任务',
  seizure: '介质攫取',
  dream: '梦境再构',
  iteration: '迭代校验 · 常规',
  polyhedron: '多维变量',
  battlepass: '战令',
  mythic: '黑区净化',
}

export const cycleKinds = Object.keys(cycleLabels) as CycleKind[]

export const cycleStateLabels: Record<'pending' | 'ready' | 'claimed' | 'progress', string> = {
  pending: '未完成',
  ready: '已达成',
  claimed: '已领取',
  progress: '',
}

const resetDate = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatCycleResetDate(timestampSeconds: number): string {
  return resetDate.format(timestampSeconds * 1000)
}
