import type { PaidRightsPatch, RechargePointsPatch, RechargeResetScope, RechargeStatusData } from '../../api/account'
import { Award, CreditCard, RotateCw, ShieldAlert, Sparkles } from '@lucide/solid'
import { createEffect, createSignal, For, Show } from 'solid-js'
import { fetchRechargeStatus, resetRechargeScope, updatePaidRights, updateRechargePoints } from '../../api/account'
import { useConfirm } from '../../components/feedback/ConfirmDialog'
import { useToast } from '../../components/feedback/Toast'
import { PageHeader } from '../../components/layout/PageHeader'
import { Section } from '../../components/layout/Section'
import { Button } from '../../components/ui/Button'
import { Card, CardContent } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Checkbox'
import { Field, Input, Select } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'

const maxRechargePoints = 9_999_999
const maxTotalTierPoints = 30_000
const maxVersionTierPoints = 1_000
const quickRechargeStep = 648
const invalidPointsMessage = '请输入 0 ~ 9,999,999 的整数'

const battlepassOptions = [
  { value: '0', label: '免费合约' },
  { value: '201', label: '进阶合约' },
  { value: '202', label: '深度合约' },
] as const

const resetActions: Array<{
  scope: Exclude<RechargeResetScope, 'all'>
  label: string
  action: string
}> = [
  { scope: 'battlepass', label: '战令与领奖状态', action: '重设战令' },
  { scope: 'first_recharge', label: '首充双倍', action: '重设首充双倍' },
  { scope: 'noob_welfare', label: '新手福利', action: '重设新手福利' },
  { scope: 'total_recharge', label: '累充总额', action: '重设累充额度' },
]

function parsePointsDraft(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= maxRechargePoints ? parsed : null
}

function displayDeadline(timestamp: number | undefined) {
  return timestamp ? new Date(timestamp * 1000).toLocaleString('zh-CN', { hour12: false }) : '未购买'
}

export default function BattlePassPanel() {
  const server = useServer()
  const confirm = useConfirm()
  const toast = useToast()
  const [rechargeData, setRechargeData] = createSignal<RechargeStatusData | null>(null)
  const [rechargeLoading, setRechargeLoading] = createSignal(false)
  const [resettingScope, setResettingScope] = createSignal<RechargeResetScope | null>(null)
  const [rightsSaving, setRightsSaving] = createSignal(false)
  const [pointsSaving, setPointsSaving] = createSignal(false)
  const [battlepassTier, setBattlepassTier] = createSignal('0')
  const [totalPointsDraft, setTotalPointsDraft] = createSignal('0')
  const [versionPointsDraft, setVersionPointsDraft] = createSignal('0')
  let rechargeRequest = 0

  const loadRechargeStatus = async (uid = server.activeUid()) => {
    if (!uid) return
    const request = ++rechargeRequest
    setRechargeLoading(true)
    try {
      const result = await fetchRechargeStatus(uid)
      if (request === rechargeRequest && result.code === 0 && result.data) {
        setRechargeData(result.data)
      }
    } catch {
    } finally {
      if (request === rechargeRequest) setRechargeLoading(false)
    }
  }

  createEffect(
    () => server.activeUid(),
    uid => {
      void loadRechargeStatus(uid)
      return () => {
        rechargeRequest += 1
      }
    },
  )

  createEffect(
    () => String(rechargeData()?.battlepass?.pay_level ?? 0),
    value => {
      setBattlepassTier(value)
    },
  )

  createEffect(
    () => rechargeData(),
    data => {
      if (!data) return
      setTotalPointsDraft(String(data.total_recharge_num ?? 0))
      setVersionPointsDraft(String(data.time_limit_recharge_num ?? 0))
    },
  )

  const controlsBusy = () =>
    !rechargeData() || rightsSaving() || pointsSaving() || rechargeLoading() || resettingScope() !== null

  const parsedTotalPoints = () => parsePointsDraft(totalPointsDraft())
  const parsedVersionPoints = () => parsePointsDraft(versionPointsDraft())
  const pointsChanged = () => {
    const data = rechargeData()
    const nextTotal = parsedTotalPoints()
    const nextVersion = parsedVersionPoints()
    if (!data || nextTotal === null || nextVersion === null) return false
    return nextTotal !== (data.total_recharge_num ?? 0) || nextVersion !== (data.time_limit_recharge_num ?? 0)
  }

  const addQuickPoints = (delta: number) => {
    const currentTotal = parsedTotalPoints() ?? rechargeData()?.total_recharge_num ?? 0
    const currentVersion = parsedVersionPoints() ?? rechargeData()?.time_limit_recharge_num ?? 0
    setTotalPointsDraft(String(Math.min(maxRechargePoints, currentTotal + delta)))
    setVersionPointsDraft(String(Math.min(maxRechargePoints, currentVersion + delta)))
  }

  const fillMaxTierPoints = () => {
    setTotalPointsDraft(String(maxTotalTierPoints))
    setVersionPointsDraft(String(maxVersionTierPoints))
  }

  const savePoints = async () => {
    const uid = server.activeUid()
    const data = rechargeData()
    const nextTotal = parsedTotalPoints()
    const nextVersion = parsedVersionPoints()
    if (!uid || !data || nextTotal === null || nextVersion === null || controlsBusy() || !pointsChanged()) return

    const patch: RechargePointsPatch = {}
    if (nextTotal !== (data.total_recharge_num ?? 0)) patch.total_recharge_num = nextTotal
    if (nextVersion !== (data.time_limit_recharge_num ?? 0)) patch.time_limit_recharge_num = nextVersion

    setPointsSaving(true)
    try {
      const result = await updateRechargePoints(patch, uid)
      if (result.code !== 0) throw new Error(result.msg || '累充积分保存失败')
      if (server.activeUid() !== uid) return
      await loadRechargeStatus(uid)
      toast('success', '累充积分已保存')
    } catch (cause) {
      toast('danger', errorMessage(cause, '累充积分保存失败'))
    } finally {
      setPointsSaving(false)
    }
  }

  const changeRights = async (changes: PaidRightsPatch) => {
    const uid = server.activeUid()
    if (!uid || rightsSaving()) return false
    setRightsSaving(true)
    try {
      const result = await updatePaidRights(changes, uid)
      if (result.code !== 0) throw new Error(result.msg || '权益保存失败')
      if (server.activeUid() !== uid) return false
      await loadRechargeStatus(uid)
      toast('success', '权益状态已保存')
      return true
    } catch (cause) {
      toast('danger', errorMessage(cause, '权益保存失败'))
      return false
    } finally {
      setRightsSaving(false)
    }
  }

  const resetRecharge = async (scope: RechargeResetScope, label: string) => {
    const uid = server.activeUid()
    if (
      !(await confirm({ title: `重置${label}确认`, message: `确定要重置 UID ${uid} 的${label}吗？此操作不可撤销。` }))
    )
      return
    if (server.activeUid() !== uid) return
    setResettingScope(scope)
    try {
      const result = await resetRechargeScope(scope, uid)
      if (result.code === 0) {
        toast('success', `已成功重置【${label}】数据`)
        if (server.activeUid() === uid) await loadRechargeStatus(uid)
      } else {
        toast('danger', result.msg || `重置【${label}】失败`)
      }
    } catch (cause) {
      toast('danger', errorMessage(cause, '重置网络请求异常'))
    } finally {
      setResettingScope(null)
    }
  }

  const battlepassLabel = () => {
    const tier = rechargeData()?.battlepass?.pay_level
    return tier === 0 ? '未开通' : tier === 201 ? '进阶合约' : tier === 202 ? '深度合约' : '未就绪'
  }

  return (
    <div class="space-y-6">
      <PageHeader
        title="战令信息"
        description="针对当前活跃账号的付费状态、累充积分调节、战令档位、月卡权益、首充双倍及新手福利管理。"
      />
      <Section title="战令与充值状态管理" description="付费状态、累充积分调节、战令等级、首充双倍及新手福利管理">
        <Card class="flex h-full flex-col justify-between">
          <CardContent class="space-y-4 p-5">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-separator pb-3">
              <div class="flex items-center gap-2">
                <CreditCard class="size-4 text-accent" />
                <span class="text-sm font-semibold">目标玩家 UID:</span>
                <span class="font-mono text-sm font-bold text-accent">{server.activeUid() || 10001}</span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                class="h-7 gap-1 px-2 text-xs"
                disabled={rechargeLoading() || rightsSaving() || pointsSaving() || resettingScope() !== null}
                onClick={() => void loadRechargeStatus()}
              >
                <RotateCw class={cn('size-3.5', rechargeLoading() && 'animate-spin')} />
                刷新状态
              </Button>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div class="rounded-xl border border-separator bg-surface-secondary/40 p-3">
                <div class="text-xs text-muted">战令开通状态</div>
                <div class="mt-1 flex items-center gap-1.5 font-semibold">
                  <Award class="size-4 text-warning" />
                  <span>{battlepassLabel()}</span>
                </div>
                <div class="mt-1 font-mono text-[11px] text-muted">
                  经验(ID:14): {rechargeData()?.battlepass?.exp_14 ?? 0}
                </div>
              </div>

              <div class="rounded-xl border border-separator bg-surface-secondary/40 p-3">
                <div class="text-xs text-muted">累充总金额</div>
                <div class="mt-1 font-mono text-base font-bold text-success tabular-nums">
                  ¥{rechargeData()?.total_recharge_yuan?.toFixed(2) ?? '0.00'}
                </div>
                <div class="mt-1 text-[11px] text-muted tabular-nums">
                  常驻 {rechargeData()?.total_recharge_num ?? 0} · 限时 {rechargeData()?.time_limit_recharge_num ?? 0}{' '}
                  积分
                </div>
              </div>

              <div class="col-span-2 rounded-xl border border-separator bg-surface-secondary/40 p-3 sm:col-span-1">
                <div class="text-xs text-muted">首充双倍状态</div>
                <div class="mt-1 flex items-center gap-1.5 font-semibold">
                  <Sparkles class="size-4 text-accent" />
                  <span>已充 {rechargeData()?.first_recharge_ids?.length ?? 0} 档</span>
                </div>
                <div class="mt-1 text-[11px] text-muted">
                  {rechargeData()?.first_recharge_ids?.length
                    ? `已消ID: ${rechargeData()!.first_recharge_ids.slice(0, 3).join(',')}${rechargeData()!.first_recharge_ids.length > 3 ? '...' : ''}`
                    : '各档位首充双倍均保留'}
                </div>
              </div>
            </div>

            <div class="rounded-xl border border-separator/80 bg-surface-secondary/20 p-3 text-xs">
              <div class="mb-2 font-medium text-muted">附加福利与货币状态:</div>
              <div class="grid grid-cols-2 gap-2 font-mono text-[11px] sm:grid-cols-4">
                <div>首充领奖1: {rechargeData()?.noob_welfare?.fr_first_gear ? '已领' : '未领'}</div>
                <div>首充领奖2: {rechargeData()?.noob_welfare?.fr_second_gear ? '已领' : '未领'}</div>
                <div>18元签到天数: {rechargeData()?.noob_welfare?.fr_now_sign ?? 0} 天</div>
                <div>月卡新手福利标记: {rechargeData()?.noob_welfare?.mc_flag ? '已开启' : '未开启'}</div>
              </div>
            </div>

            <form
              class="space-y-3 rounded-xl border border-separator p-4"
              onSubmit={event => {
                event.preventDefault()
                void savePoints()
              }}
            >
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field
                  label="常驻累充积分"
                  description={`1 元 = 1 积分，常驻奖励最高档 ${maxTotalTierPoints.toLocaleString('en-US')}`}
                  error={parsedTotalPoints() === null ? invalidPointsMessage : ''}
                >
                  <Input
                    type="number"
                    inputmode="numeric"
                    min={0}
                    max={maxRechargePoints}
                    step={1}
                    class="font-mono tabular-nums"
                    value={totalPointsDraft()}
                    disabled={controlsBusy()}
                    onInput={event => setTotalPointsDraft(event.currentTarget.value)}
                  />
                </Field>
                <Field
                  label="版本限时累充积分"
                  description={`版本限时奖励进度，最高档 ${maxVersionTierPoints.toLocaleString('en-US')}`}
                  error={parsedVersionPoints() === null ? invalidPointsMessage : ''}
                >
                  <Input
                    type="number"
                    inputmode="numeric"
                    min={0}
                    max={maxRechargePoints}
                    step={1}
                    class="font-mono tabular-nums"
                    value={versionPointsDraft()}
                    disabled={controlsBusy()}
                    onInput={event => setVersionPointsDraft(event.currentTarget.value)}
                  />
                </Field>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={controlsBusy()}
                    onClick={() => addQuickPoints(quickRechargeStep)}
                  >
                    +{quickRechargeStep} 积分
                  </Button>
                  <Button size="sm" variant="secondary" disabled={controlsBusy()} onClick={fillMaxTierPoints}>
                    {`填入满档 (${maxTotalTierPoints.toLocaleString('en-US')} / ${maxVersionTierPoints.toLocaleString('en-US')})`}
                  </Button>
                </div>

                <Button size="sm" type="submit" loading={pointsSaving()} disabled={controlsBusy() || !pointsChanged()}>
                  保存累充
                </Button>
              </div>

              <p class="text-xs leading-relaxed text-muted">
                保存后在线同步至游戏内累计充值界面并保留已领档位；如需重领档位奖励可使用下方「重设累充额度」。
              </p>
            </form>

            <div class="space-y-4 rounded-xl border border-separator p-4">
              <Field label="本期战令档位" description="每周一05:00换期，保留档位；深度赠礼每期一封，切换不会重复发。">
                <Select
                  options={battlepassOptions}
                  value={battlepassTier()}
                  disabled={controlsBusy()}
                  onValueChange={value => {
                    const tier = Number(value)
                    if ([0, 201, 202].includes(tier)) {
                      const uid = server.activeUid()
                      const previous = battlepassTier()
                      setBattlepassTier(value)
                      void changeRights({ pay_level: tier as 0 | 201 | 202 }).then(saved => {
                        if (!saved && server.activeUid() === uid) setBattlepassTier(previous)
                      })
                    }
                  }}
                />
              </Field>
              <div class="text-xs text-muted">
                本期结束：{displayDeadline(rechargeData()?.battlepass?.cycle_end)} · 深度赠礼：
                {rechargeData()?.battlepass?.premium_gift_issued ? '本期已发' : '本期待发'}
              </div>

              <div class="flex items-center justify-between gap-4 border-t border-separator pt-3">
                <div class="min-w-0 space-y-1">
                  <div class="text-sm font-medium">恒定观测 · 长期权益</div>
                  <div class="text-xs text-muted">每日90移转之辉，关闭长期权益后已购余期仍有效。</div>
                  <div class="text-xs text-muted">
                    {rechargeData()?.small_month_card?.active ? '生效中' : '未生效'} · 今日
                    {rechargeData()?.small_month_card?.signed_today ? '已领取' : '未领取'}
                  </div>
                  <div class="break-words text-xs text-muted">
                    已购到期：{displayDeadline(rechargeData()?.small_month_card?.paid_until)}
                  </div>
                </div>
                <Switch
                  label="恒定观测长期权益"
                  checked={!!rechargeData()?.small_month_card?.long_term}
                  disabled={controlsBusy()}
                  onCheckedChange={value => void changeRights({ small_long_term: value })}
                />
              </div>

              <div class="flex items-center justify-between gap-4 border-t border-separator pt-3">
                <div class="min-w-0 space-y-1">
                  <div class="text-sm font-medium">百宝囊 · 自动续期</div>
                  <div class="text-xs text-muted">每30天自然轮换；关闭续期保留当前有效期，遗漏奖励通过邮件补发。</div>
                  <div class="text-xs text-muted">
                    {rechargeData()?.big_month_card?.active ? '生效中' : '未生效'} · 本期已结算
                    {rechargeData()?.big_month_card?.sign_days ?? 0}天 · 今日
                    {rechargeData()?.big_month_card?.signed_today ? '已领取' : '未领取'}
                  </div>
                  <div class="break-words text-xs text-muted">
                    本期结束：{displayDeadline(rechargeData()?.big_month_card?.cycle_end)}
                  </div>
                </div>
                <Switch
                  label="百宝囊自动续期"
                  checked={!!rechargeData()?.big_month_card?.auto_renew}
                  disabled={controlsBusy()}
                  onCheckedChange={value => void changeRights({ big_auto_renew: value })}
                />
              </div>

              <p class="text-xs leading-relaxed text-muted">
                周补给25,000经验；日活前三档追加4,000／5,000／6,000，周活前三档追加10,000／12,000／16,000。新增经验不占战令任务周额度。权益开关不计累充，游戏购买照常计入。
              </p>
            </div>
          </CardContent>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-separator p-5 pt-4">
            <div class="flex flex-wrap gap-2">
              <For each={resetActions}>
                {action => (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={controlsBusy()}
                    onClick={() => void resetRecharge(action.scope, action.label)}
                  >
                    <Show when={resettingScope() === action.scope}>
                      <RotateCw class="size-3.5 animate-spin" />
                    </Show>
                    {action.action}
                  </Button>
                )}
              </For>
            </div>

            <Button
              size="sm"
              variant="danger"
              class="gap-1.5"
              disabled={controlsBusy()}
              onClick={() => void resetRecharge('all', '全部付费数据')}
            >
              <Show when={resettingScope() === 'all'} fallback={<ShieldAlert class="size-3.5" />}>
                <RotateCw class="size-3.5 animate-spin" />
              </Show>
              全部付费重置
            </Button>
          </div>
        </Card>
      </Section>
    </div>
  )
}
