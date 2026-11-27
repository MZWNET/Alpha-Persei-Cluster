import type { DrawRecordItem, GachaModelSettings, GachaPoolEntry, PityGroupState } from '../../api/gacha'
import type { GachaCategory, PoolFilterState } from './catalog'
import { RefreshCw, ShieldCheck } from '@lucide/solid'
import { Show, createEffect, createMemo, createSignal } from 'solid-js'
import { getSelectedSave } from '../../api/client'
import { applyGachaPreset, fetchGachaPools, setGachaPity, toggleGachaPool } from '../../api/gacha'
import { IconBadge } from '../../components/layout/IconBadge'
import { PageHeader } from '../../components/layout/PageHeader'
import { Section } from '../../components/layout/Section'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { GACHA_HISTORY_OFFLINE_FALLBACK } from '../../data/gacha_history_fallback'
import { cn } from '../../lib/classes'
import { useServer } from '../../state/server'
import {
  activePoolIds,
  activePoolsInCategory,
  categories,
  categoryById,
  defaultPoolFilter,
  filterPools,
  initialSelectedCategory,
  isCorrectedAnchor,
  isPoolLocked,
  isVersion311,
  offlineCatalog,
  poolsOfCategory,
  softPityStartFor,
  storageKeyGachaCat,
  currentVersionLabel,
} from './catalog'
import { CategoryNav } from './CategoryNav'
import { DrawModelPanel } from './DrawModelPanel'
import { HistoryTable } from './HistoryTable'
import { PityEditor } from './PityEditor'
import { PoolBrowser } from './PoolBrowser'
import { VersionPresets } from './VersionPresets'

interface ToastMessage {
  tone: 'success' | 'error' | 'warning'
  text: string
}

const toastDurationMs = 3500

export default function GachaPanel() {
  const server = useServer()
  const selectedSave = () => server.selectedSave()

  const [modelState, setModelState] = createSignal<{
    save: string
    settings: GachaModelSettings
  } | null>(null)
  const model = () => {
    if (!server.isOnline()) return null
    const state = modelState()
    return state?.save === selectedSave() ? state.settings : null
  }
  const setModel = (settings: GachaModelSettings | null) => {
    if (getSelectedSave() === selectedSave()) {
      setModelState(settings ? { save: selectedSave(), settings } : null)
    }
  }

  const currentVersion = () => currentVersionLabel(server.resVersionInfo()?.current_version)
  const isVer311 = () => isVersion311(currentVersion())

  const [selectedCat, setSelectedCat] = createSignal<GachaCategory>(initialSelectedCategory())

  const handleSelectCat = (catId: GachaCategory) => {
    setSelectedCat(catId)
    localStorage.setItem(storageKeyGachaCat, catId)
  }

  const [pools, setPools] = createSignal<GachaPoolEntry[]>(offlineCatalog)
  const [loading, setLoading] = createSignal(false)
  const [presetLoading, setPresetLoading] = createSignal(false)
  const [operatingPid, setOperatingPid] = createSignal<number | null>(null)
  const [toastMsg, setToastMsg] = createSignal<ToastMessage | null>(null)

  const [pityStates, setPityStates] = createSignal<Record<string, PityGroupState>>({
    hero_precision_90: {
      pool_group: 'hero_precision_90',
      since_ssr: 12,
      since_sr: 3,
      total_draws: 82,
      is_up_guaranteed: 0,
      pity_cap: 90,
    },
    hero_precision_70: {
      pool_group: 'hero_precision_70',
      since_ssr: 45,
      since_sr: 6,
      total_draws: 185,
      is_up_guaranteed: 1,
      pity_cap: 70,
    },
    hero_standard_70: {
      pool_group: 'hero_standard_70',
      since_ssr: 28,
      since_sr: 2,
      total_draws: 128,
      is_up_guaranteed: 0,
      pity_cap: 70,
    },
    weapon_servant_70: {
      pool_group: 'weapon_servant_70',
      since_ssr: 0,
      since_sr: 0,
      total_draws: 40,
      is_up_guaranteed: 0,
      pity_cap: 70,
    },
  })

  const [historyByGroup, setHistoryByGroup] =
    createSignal<Record<string, DrawRecordItem[]>>(GACHA_HISTORY_OFFLINE_FALLBACK)

  const [savingPity, setSavingPity] = createSignal(false)
  const [poolFilter, setPoolFilter] = createSignal<PoolFilterState>(defaultPoolFilter)

  const curCatMeta = () => categoryById(selectedCat())
  const curPityState = () =>
    pityStates()[curCatMeta().seriesKey] || {
      pool_group: curCatMeta().seriesKey,
      since_ssr: 0,
      since_sr: 0,
      total_draws: 0,
      is_up_guaranteed: 0,
      pity_cap: curCatMeta().pityCap,
    }

  const showToast = (tone: ToastMessage['tone'], text: string) => {
    setToastMsg({ tone, text })
    window.setTimeout(setToastMsg, toastDurationMs, null)
  }

  let gachaRequestSeq = 0
  const loadGachaData = async () => {
    const seq = ++gachaRequestSeq
    if (!server.isOnline()) {
      setPools(offlineCatalog)
      return
    }
    setLoading(true)
    try {
      const res = await fetchGachaPools(server.activeUid())
      if (seq !== gachaRequestSeq) return
      if (res.data) {
        if (res.data.pools && res.data.pools.length > 0) {
          setPools(res.data.pools)
        }
        if (res.data.pity_states) {
          setPityStates(prev => ({ ...prev, ...res.data.pity_states }))
        }
        if (res.data.history_by_group) {
          const incoming = res.data.history_by_group
          setHistoryByGroup(prev => {
            const next = { ...prev }
            for (const [k, v] of Object.entries(incoming)) {
              if (Array.isArray(v)) {
                next[k] = v
              }
            }
            return next
          })
        }
      }
    } catch (err) {
      console.warn('[Gacha] 获取卡池信息失败:', err)
      setPools(prev => (prev && prev.length > 0 ? prev : offlineCatalog))
    } finally {
      if (seq === gachaRequestSeq) setLoading(false)
    }
  }

  createEffect(
    () => [server.activeUid(), server.isOnline()] as const,
    () => {
      void loadGachaData()
    },
  )

  const handleTogglePool = async (poolId: number, targetEnabled: boolean) => {
    const currentPools = pools()
    if (targetEnabled) {
      const curPool = currentPools.find(p => p.id === poolId)
      if (curPool && isPoolLocked(curPool, isVer311())) {
        showToast('warning', '当前处于 Build 229 兼容基线模式，禁止启用 Build 311 专属卡池！')
        return
      }
    }

    // 渲染下限兜底：当前分类下在架卡池仅剩 1 个时强阻断下架
    if (!targetEnabled) {
      const curPool = currentPools.find(p => p.id === poolId)
      const curGroup = curPool?.type || curCatMeta().seriesKey
      const activeInGroup = currentPools.filter(p => p.type === curGroup && (p.enabled || p.active))
      if (activeInGroup.length <= 1) {
        showToast('error', '开放卡池不可低于 1 个，客户端至少需要保留 1 个在架卡池以保障探测界面正常渲染！')
        return
      }
    }

    setOperatingPid(poolId)
    setPools(prev => prev.map(p => (p.id === poolId ? { ...p, enabled: targetEnabled, active: targetEnabled } : p)))
    try {
      const res = await toggleGachaPool(poolId, targetEnabled)
      if (res.code === 0) {
        showToast('success', `卡池 #${poolId} 已${targetEnabled ? '成功上架' : '已下架'}并同步活动`)
      } else {
        showToast('error', res.msg || '切换卡池状态失败')
        await loadGachaData()
      }
    } catch (err: unknown) {
      showToast('error', `操作异常: ${err instanceof Error ? err.message : String(err)}`)
      await loadGachaData()
    } finally {
      setOperatingPid(null)
    }
  }

  const handleSavePity = async (targetCount: number, guaranteed: boolean) => {
    setSavingPity(true)
    try {
      const res = await setGachaPity(
        curCatMeta().seriesKey,
        targetCount,
        curCatMeta().id === 'precision_70' ? guaranteed : undefined,
        server.activeUid(),
      )
      if (res.code === 0) {
        showToast('success', `${curCatMeta().title} 垫抽数已保存为 ${targetCount}`)
        setPityStates(prev => ({
          ...prev,
          [curCatMeta().seriesKey]: {
            ...prev[curCatMeta().seriesKey],
            pool_group: curCatMeta().seriesKey,
            since_ssr: targetCount,
            is_up_guaranteed: guaranteed ? 1 : 0,
            pity_cap: prev[curCatMeta().seriesKey]?.pity_cap ?? curCatMeta().pityCap,
            since_sr: prev[curCatMeta().seriesKey]?.since_sr ?? 0,
            total_draws: prev[curCatMeta().seriesKey]?.total_draws ?? 0,
          },
        }))
      } else {
        showToast('error', res.msg || '保存垫抽数失败')
      }
    } catch (err: unknown) {
      showToast('error', `网络异常: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSavingPity(false)
    }
  }

  const handleApplyPreset = async (presetKey: string) => {
    if (!isVer311() && presetKey === 'theme44_pioneer') {
      showToast(
        'warning',
        '当前处于 Build 229 兼容基线模式，禁止应用 Build 311 专属先锋卡池预设！请先在版本管理中切换至 Build 311。',
      )
      return
    }
    setPresetLoading(true)
    try {
      const res = await applyGachaPreset(presetKey)
      if (res.code === 0) {
        showToast('success', res.msg || `已成功应用预设 [${presetKey}]`)
        await loadGachaData()
      } else {
        showToast('error', res.msg || '切换预设失败')
      }
    } catch (err: unknown) {
      showToast('error', `网络异常: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setPresetLoading(false)
    }
  }

  const activeIds = createMemo(() => activePoolIds(pools()))
  const isPioneer311Active = createMemo(() => activeIds().includes(5030601) && activeIds().includes(5030301))
  const isBaseline229Active = createMemo(() => activeIds().includes(5020601) && activeIds().includes(5020301))
  const totalActivePoolsCount = createMemo(() => pools().filter(p => p.enabled || p.active).length)
  const categoryPools = createMemo(() => poolsOfCategory(pools(), curCatMeta().seriesKey))
  const activePoolsInCat = createMemo(() => activePoolsInCategory(pools(), curCatMeta().seriesKey))
  const filteredCatalogPools = createMemo(() => filterPools(categoryPools(), poolFilter()))

  const curHistoryRecords = createMemo<DrawRecordItem[]>(() => historyByGroup()[curCatMeta().seriesKey] || [])

  const modelAnchorText = () => {
    if (model() === null) return '连接服务后显示当前模型的锚定规则。'
    return isCorrectedAnchor(model())
      ? '保底前出金时有 55% 概率命中 UP，非 UP 不清零，第 90 抽必出 UP。'
      : '每次出金均命中当期 UP。'
  }

  return (
    <div class="space-y-6">
      <PageHeader
        title="卡池与探测调度"
        description="沙盒环境四大核心卡池体系（90抽必中、70抽扩充、常驻自选、自选钥从）调度中枢。精准监控独立保底状态机，支持实时热更上下架与抽卡历史溯源。"
        actions={
          <div class="flex items-center gap-2">
            <IconButton
              label="刷新卡池与保底数据"
              size="sm"
              variant="secondary"
              onClick={() => void loadGachaData()}
              disabled={loading() || presetLoading()}
            >
              <RefreshCw class={cn('size-4', (loading() || presetLoading()) && 'animate-spin')} />
            </IconButton>
            <Badge tone="accent">目标账号: {server.activeUid()}</Badge>
          </div>
        }
      />

      <DrawModelPanel save={selectedSave()} isOnline={server.isOnline()} onApplied={setModel} />

      <Show when={toastMsg()}>
        {toast => (
          <Alert tone={toast().tone === 'success' ? 'success' : toast().tone === 'warning' ? 'warning' : 'danger'}>
            {toast().text}
          </Alert>
        )}
      </Show>

      <VersionPresets
        currentVersion={currentVersion()}
        isVer311={isVer311()}
        isPioneer311Active={isPioneer311Active()}
        isBaseline229Active={isBaseline229Active()}
        totalActivePoolsCount={totalActivePoolsCount()}
        presetLoading={presetLoading()}
        onApplyPreset={key => void handleApplyPreset(key)}
      />

      <CategoryNav
        categories={categories}
        pityStates={pityStates()}
        poolsBySeries={seriesKey => activePoolsInCategory(pools(), seriesKey).length}
        selectedCat={selectedCat()}
        softPityStart={cat => softPityStartFor(cat, model())}
        onSelect={handleSelectCat}
      />

      <div class="grid grid-cols-1 items-stretch gap-6 lg:h-[800px] lg:grid-cols-2">
        <div class="flex min-h-0 flex-col gap-6 lg:h-full">
          <div class="flex flex-none flex-col">
            <PityEditor
              meta={curCatMeta()}
              pityState={curPityState()}
              softPityStart={softPityStartFor(curCatMeta(), model())}
              modelText={modelAnchorText()}
              activeUid={server.activeUid()}
              hasPioneer90={activeIds().includes(5030601)}
              hasPioneer70={activeIds().includes(5030301)}
              saving={savingPity()}
              onSave={(count, guaranteed) => void handleSavePity(count, guaranteed)}
            />
          </div>

          <div class="flex min-h-0 flex-1 flex-col">
            <HistoryTable
              title="抽卡历史记录"
              description={`${curCatMeta().title}探测明细（最近最多 100 条）`}
              records={curHistoryRecords()}
            />
          </div>
        </div>

        <div class="flex min-h-0 flex-col lg:h-full">
          <Show
            when={curCatMeta().isOpenAllocation}
            fallback={
              <Section
                title="稳态体系运行机制"
                description="官方常态化自选机制保障"
                class="h-full min-h-0 flex flex-1 flex-col"
              >
                <Card class="flex h-full min-h-0 flex-1 flex-col space-y-4 overflow-y-auto p-5">
                  <div class="flex items-start gap-3">
                    <IconBadge icon={ShieldCheck} tone="success" size="md" />
                    <div class="space-y-1">
                      <div class="text-sm font-semibold">自选体系已在游戏内全量接管</div>
                      <div class="text-xs leading-relaxed text-muted">
                        对于{curCatMeta().title}
                        ，游戏客户端原生提供了完备的自选面板交互界面。玩家进入探测主界面后，可随时切换 33 位常驻老 S
                        角色或 6 大神系沉睡之子，无需通过管理面板频繁调换卡池 ID。
                      </div>
                    </div>
                  </div>

                  <div class="space-y-2.5 rounded-xl border border-separator bg-surface-secondary/30 p-4">
                    <div class="text-xs font-semibold text-foreground">为什么此分类无需调配历史卡池？</div>
                    <ul class="list-inside list-disc space-y-1.5 text-xs leading-relaxed text-muted">
                      <li>官方在游戏版本迭代中，已将早期单卡池的专属 UI Prefab 逐步剔除或收敛至通用自选容器；</li>
                      <li>下发不存在专属 Prefab 的历史旧卡池可能导致客户端在切换卡池切页时抛出空引用异常；</li>
                      <li>
                        保持现役官方推荐稳态在架集合（4080101 自选精准、10001 常规、10000 新人，及 10002
                        钥从），既能满足全角色/全钥从定向获取，又能保证 100% 稳定运行。
                      </li>
                    </ul>
                  </div>
                </Card>
              </Section>
            }
          >
            <PoolBrowser
              title="开放卡池配置"
              description={`调度 ${curCatMeta().title} 在架卡池，支持实时热更上下架（至少保留 1 个）`}
              pools={categoryPools()}
              filteredPools={filteredCatalogPools()}
              filter={poolFilter()}
              activeInCat={activePoolsInCat().length}
              totalActive={totalActivePoolsCount()}
              isVer311={isVer311()}
              operatingPid={operatingPid()}
              onFilterChange={setPoolFilter}
              onToggle={(poolId, enabled) => void handleTogglePool(poolId, enabled)}
            />
          </Show>
        </div>
      </div>
    </div>
  )
}
