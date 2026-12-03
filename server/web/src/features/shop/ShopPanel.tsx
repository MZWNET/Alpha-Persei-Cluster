import type { ShopCatalogData, ShopGoodsItem, ShopStatsData } from '../../api/shop'
import type { JSX } from '@solidjs/web'
import { Ban, Filter, LayoutGrid, RotateCcw, ShoppingBag, Sparkles, Store, Table, Tag } from '@lucide/solid'
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js'
import { fetchShopCatalog, fetchShopGoods, fetchShopStats, resetShopPurchase } from '../../api/shop'
import { useConfirm } from '../../components/feedback/ConfirmDialog'
import { useToast } from '../../components/feedback/Toast'
import { PageHeader } from '../../components/layout/PageHeader'
import { StatCard } from '../../components/layout/StatCard'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { SearchInput } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'
import { filterGoods } from './catalog'
import { GoodsGrid } from './GoodsGrid'
import { GoodsTable } from './GoodsTable'

export default function ShopPanel() {
  const { activeUid } = useServer()
  const confirm = useConfirm()
  const toast = useToast()

  const [catalog, setCatalog] = createSignal<ShopCatalogData>({ groups: [], shops: [], total_shops: 0, total_goods: 0 })
  const [activeGroup, setActiveGroup] = createSignal('daily')
  const [selectedShopId, setSelectedShopId] = createSignal(2)
  const [goods, setGoods] = createSignal<ShopGoodsItem[]>([])
  const [stats, setStats] = createSignal<ShopStatsData | null>(null)
  const [loadError, setLoadError] = createSignal('')
  const [loadingGoods, setLoadingGoods] = createSignal(false)

  const [searchQuery, setSearchQuery] = createSignal('')
  const [filterLimitedOnly, setFilterLimitedOnly] = createSignal(false)
  const [filterSoldOutOnly, setFilterSoldOutOnly] = createSignal(false)
  const [viewMode, setViewMode] = createSignal<'grid' | 'table'>('grid')

  const [actionLoading, setActionLoading] = createSignal(false)

  const loadCatalogAndStats = async () => {
    try {
      const [catRes, statRes] = await Promise.all([fetchShopCatalog(), fetchShopStats(activeUid())])
      if (catRes.code !== 0 || !catRes.data) throw new Error(catRes.msg || '加载商店目录失败')
      if (statRes.code !== 0 || !statRes.data) throw new Error(statRes.msg || '加载商店统计失败')
      setCatalog(catRes.data)
      setStats(statRes.data)
      setLoadError('')
    } catch (e) {
      setLoadError(errorMessage(e, '加载商店目录失败'))
    }
  }

  const loadGoods = async (shopId: number) => {
    setLoadingGoods(true)
    setGoods([])
    try {
      const res = await fetchShopGoods(shopId, activeUid())
      if (res.code !== 0 || !res.data) throw new Error(res.msg || '加载商店商品失败')
      if (shopId === selectedShopId()) {
        setGoods(res.data.goods)
      }
    } catch (e) {
      if (shopId === selectedShopId()) toast('danger', errorMessage(e, '加载商店商品失败'))
    } finally {
      if (shopId === selectedShopId()) setLoadingGoods(false)
    }
  }

  createEffect(
    () => activeUid(),
    () => {
      void loadCatalogAndStats()
    },
  )
  createEffect(
    () => [selectedShopId(), activeUid()] as const,
    ([shopId]) => {
      void loadGoods(shopId)
    },
  )

  const shopsInActiveGroup = createMemo(() => {
    const groupDef = catalog().groups.find(g => g.id === activeGroup())
    if (!groupDef) return catalog().shops
    if (activeGroup() === 'all') return catalog().shops
    const idSet = new Set(groupDef.shop_ids)
    return catalog().shops.filter(s => idSet.has(s.shop_id))
  })

  const currentShopMeta = createMemo(() => catalog().shops.find(s => s.shop_id === selectedShopId()))

  const filteredGoods = createMemo(() => filterGoods(goods(), searchQuery(), filterLimitedOnly(), filterSoldOutOnly()))

  const handleGroupChange = (groupId: string) => {
    setActiveGroup(groupId)
    const groupDef = catalog().groups.find(g => g.id === groupId)
    const firstShopId = groupDef?.shop_ids[0]
    if (groupDef && firstShopId !== undefined && !groupDef.shop_ids.includes(selectedShopId())) {
      setSelectedShopId(firstShopId)
    }
  }

  // 仅刷新周期售罄商品（重置每日/每周/每月限购、每日商店与每日体力）
  const handleResetPurchase = async (targetShopId?: number) => {
    const uid = activeUid()
    if (
      !(await confirm({
        title: targetShopId === undefined ? '全服商店周期重置确认' : `刷新商店 #${targetShopId} 周期商品确认`,
        message:
          targetShopId === undefined
            ? '确定要重置全服商店周期商品和每日体力吗？'
            : `确定要重置商店 #${targetShopId} 的周期限购与售罄状态吗？`,
      }))
    ) {
      return
    }
    if (activeUid() !== uid) return
    setActionLoading(true)
    try {
      const res = await resetShopPurchase(activeUid(), targetShopId)
      if (res.code === 0) {
        toast(
          'success',
          res.msg ||
            (targetShopId !== undefined
              ? `商店 #${targetShopId} 周期限购已重置，售罄商品已全部恢复！`
              : '全服周期商品已刷新，每日商店与每日体力已恢复！'),
        )
        await Promise.all([loadCatalogAndStats(), loadGoods(selectedShopId())])
      } else {
        toast('danger', res.msg || '刷新周期商品失败')
      }
    } catch (e) {
      toast('danger', `网络异常: ${errorMessage(e)}`)
    } finally {
      setActionLoading(false)
    }
  }

  const viewToggle = (mode: 'grid' | 'table', label: string, icon: JSX.Element) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={viewMode() === mode ? 'true' : 'false'}
      onClick={() => setViewMode(mode)}
      class={cn(
        'flex size-7 items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
        viewMode() === mode ? 'bg-accent text-accent-foreground' : 'text-muted hover:text-foreground',
      )}
    >
      {icon}
    </button>
  )

  return (
    <div class="space-y-6">
      <PageHeader
        title="商店系统"
        description="全服 115 个官方交易区与商城货架检视、每日/每周/每月周期商品配额重置与限购管控（永久限购与换装皮肤受安全保护）。"
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={actionLoading()}
              onClick={() => void handleResetPurchase(selectedShopId())}
            >
              <RotateCcw class="size-4 text-accent" />
              {actionLoading() ? '正在重置...' : '刷新本商店周期商品'}
            </Button>
            <Button size="sm" disabled={actionLoading()} onClick={() => void handleResetPurchase(undefined)}>
              <Sparkles class="size-4 text-accent" />
              {actionLoading() ? '正在刷新...' : '全服周期重置(含体力)'}
            </Button>
          </>
        }
      />

      <Show when={loadError()}>{error => <Alert tone="danger">{error()}</Alert>}</Show>

      <Show when={stats()}>
        {stats => (
          <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatCard
              label="在架官方商店"
              value={String(stats().total_shops)}
              unit="个交易区"
              icon={Store}
              tone="accent"
            />
            <StatCard label="全服收录商品" value={String(stats().total_goods)} unit="项配置" icon={ShoppingBag} />
            <StatCard
              label="今日每日采购刷新"
              value={`${stats().daily_refresh_times} / ${stats().daily_refresh_max}`}
              unit="次"
              icon={RotateCcw}
              tone={stats().daily_refresh_times >= 20 ? 'danger' : 'warning'}
            />
            <StatCard
              label="当前限购已售罄"
              value={String(stats().sold_out_goods_count || 0)}
              unit="项商品"
              icon={Tag}
              tone={stats().sold_out_goods_count > 0 ? 'danger' : 'success'}
            />
          </div>
        )}
      </Show>

      <Card class="space-y-5 p-5">
        <div class="flex flex-wrap items-center gap-2 border-b border-separator pb-3">
          <For each={catalog().groups}>
            {grp => (
              <button
                type="button"
                onClick={() => handleGroupChange(grp.id)}
                class={cn(
                  'rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                  activeGroup() === grp.id
                    ? 'bg-accent font-semibold text-accent-foreground'
                    : 'text-muted hover:bg-surface-secondary hover:text-foreground',
                )}
              >
                {grp.name}
              </button>
            )}
          </For>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs text-muted">
            <span class="flex items-center gap-1.5 font-semibold text-foreground">
              当前业务区下属商店 ({shopsInActiveGroup().length})
            </span>
            <Show when={currentShopMeta()}>
              {meta => (
                <span>
                  当前选中：<strong class="text-foreground">{meta().name}</strong> (ID: {meta().shop_id} · 共{' '}
                  {goods().length} 件商品)
                </span>
              )}
            </Show>
          </div>

          <div class="cp-scroll flex max-h-28 flex-wrap gap-2 overflow-y-auto p-1">
            <For each={shopsInActiveGroup()}>
              {shop => {
                const isSelected = () => shop.shop_id === selectedShopId()
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedShopId(shop.shop_id)}
                    class={cn(
                      'flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                      isSelected()
                        ? 'border-accent bg-accent/15 font-semibold text-accent'
                        : 'border-separator bg-surface text-muted hover:border-accent/40 hover:text-foreground',
                    )}
                  >
                    <span>{shop.name}</span>
                    <span
                      class={cn(
                        'rounded-full px-1.5 py-px font-mono text-[10px] tabular-nums',
                        isSelected() ? 'bg-accent text-accent-foreground' : 'bg-surface-secondary text-muted',
                      )}
                    >
                      {shop.goods_count}
                    </span>
                  </button>
                )
              }}
            </For>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-separator pt-2">
          <SearchInput
            class="max-w-md flex-1"
            value={searchQuery()}
            onValueChange={setSearchQuery}
            placeholder="搜索商品名称 / 道具 ID / 商品 ID"
          />

          <div class="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={filterLimitedOnly() ? 'true' : 'false'}
              onClick={() => setFilterLimitedOnly(prev => !prev)}
              class={cn(
                'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                filterLimitedOnly()
                  ? 'border-accent bg-accent/10 font-medium text-accent'
                  : 'border-separator text-muted hover:bg-surface-secondary',
              )}
            >
              <Filter class="size-3.5" />
              仅看有限购
            </button>

            <button
              type="button"
              aria-pressed={filterSoldOutOnly() ? 'true' : 'false'}
              onClick={() => setFilterSoldOutOnly(prev => !prev)}
              class={cn(
                'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                filterSoldOutOnly()
                  ? 'border-danger bg-danger/10 font-medium text-danger'
                  : 'border-separator text-muted hover:bg-surface-secondary',
              )}
            >
              <Ban class="size-3.5" />
              仅看已售罄
            </button>

            <div class="flex items-center rounded-lg border border-separator bg-surface p-0.5">
              {viewToggle('grid', '网格视图', <LayoutGrid class="size-3.5" />)}
              {viewToggle('table', '表格视图', <Table class="size-3.5" />)}
            </div>
          </div>
        </div>

        <Show
          when={!loadingGoods()}
          fallback={<div class="py-16 text-center text-sm text-muted">正在拉取货架商品及已购状态...</div>}
        >
          <Show
            when={filteredGoods().length > 0}
            fallback={
              <EmptyState
                icon={<ShoppingBag class="size-8 stroke-1" />}
                title="暂无符合条件的商品"
                description="请调整搜索关键词或重置筛选条件"
              />
            }
          >
            <Show when={viewMode() === 'grid'} fallback={<GoodsTable goods={filteredGoods()} />}>
              <GoodsGrid goods={filteredGoods()} />
            </Show>
          </Show>
        </Show>
      </Card>
    </div>
  )
}
