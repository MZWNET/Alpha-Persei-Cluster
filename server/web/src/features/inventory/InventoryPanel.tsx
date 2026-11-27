import type { MailDraftAttachment } from '../../lib/mailDraft'
import type { InventoryDisplayItem } from './catalog'
import { Inbox, LayoutGrid, Mail, RefreshCw, Rows3, Table2 } from '@lucide/solid'
import { For, Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js'
import { fetchInventoryItems, isDisplayOnlyItem } from '../../api/inventory'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Checkbox'
import { SearchInput, Select } from '../../components/ui/Field'
import { itemById } from '../../data/itemCatalog'
import { useElementSize } from '../../hooks/useElementSize'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { loadMailDraft, saveMailDraft } from '../../lib/mailDraft'
import { useServer } from '../../state/server'
import {
  defaultCatalogCount,
  draftAttachmentOf,
  filterInventoryItems,
  inventoryCategories,
  inventoryPageSizes,
  inventoryQualities,
  isInventoryCatalogItem,
  mergeCatalogHoldings,
} from './catalog'
import { DraftTray } from './DraftTray'
import { InventoryGridCard, InventoryListRow, InventoryTableRow } from './InventoryGrid'
import { ListViewHeader, TableViewHeader } from './InventoryTable'
import { computeVirtualSlice, gridColumnsForWidth, gridGap, rowHeights, viewportHeight } from './virtualLayout'

type ViewMode = 'grid' | 'table' | 'list'

const views: Array<{ id: ViewMode; label: string; icon: typeof LayoutGrid }> = [
  { id: 'grid', label: '网格卡片', icon: LayoutGrid },
  { id: 'table', label: '数据表格', icon: Table2 },
  { id: 'list', label: '紧凑列表', icon: Rows3 },
]

export default function InventoryPanel() {
  const { activeUid, isOnline, isAuthenticated, selectedSave } = useServer()
  const canLoadInventory = () => isOnline() && isAuthenticated() && activeUid() > 0
  const inventoryScope = () => `${selectedSave()}:${activeUid()}`

  const [holdings, setHoldings] = createSignal<{ scope: string; counts: Record<number, number> } | null>(null)
  const [inventoryError, setInventoryError] = createSignal('')
  const [isRefreshing, setIsRefreshing] = createSignal(false)
  let inventoryRequest = 0

  const hasHoldings = () => canLoadInventory() && holdings()?.scope === inventoryScope()
  const ownedMap = createMemo(() => {
    const current = holdings()
    return canLoadInventory() && current && current.scope === inventoryScope() ? current.counts : {}
  })

  // 2. 筛选与视图状态
  const [view, setView] = createSignal<ViewMode>('grid')
  const [query, setQuery] = createSignal('')
  const [category, setCategory] = createSignal('全部')
  const [quality, setQuality] = createSignal('all')
  const [showHistorical, setShowHistorical] = createSignal(false)
  const [onlyOwned, setOnlyOwned] = createSignal(false)

  // 3. 数据规模控制器与分页
  const [pageSizeOption, setPageSizeOption] = createSignal('48')
  const [page, setPage] = createSignal(1)

  // 4. 邮件草稿附件池
  const [mailDraft, setMailDraft] = createSignal<MailDraftAttachment[]>(loadMailDraft())
  const [isDraftModalOpen, setIsDraftModalOpen] = createSignal(false)

  const loadInventory = async () => {
    const request = ++inventoryRequest
    setIsRefreshing(true)
    setInventoryError('')
    try {
      const res = await fetchInventoryItems(activeUid())
      if (request !== inventoryRequest) return
      if (res.code !== 0 || !Array.isArray(res.data?.items)) {
        throw new Error(res.msg || '读取库存失败')
      }
      const counts: Record<number, number> = {}
      for (const item of res.data.items) {
        if (Number.isInteger(item.id) && item.num > 0 && isInventoryCatalogItem(item.id)) {
          counts[item.id] = (counts[item.id] ?? 0) + item.num
        }
      }
      setHoldings({ scope: inventoryScope(), counts })
    } catch (err) {
      if (request === inventoryRequest) {
        setHoldings(null)
        setInventoryError(errorMessage(err, '读取库存失败'))
      }
    } finally {
      if (request === inventoryRequest) setIsRefreshing(false)
    }
  }

  createEffect(
    () => [inventoryScope(), canLoadInventory()] as const,
    ([, can]) => {
      if (can) {
        void loadInventory()
      } else {
        setHoldings(null)
        setIsRefreshing(false)
        setInventoryError('')
      }
    },
  )

  onSettled(() => () => {
    inventoryRequest++
  })

  const mergedItems = createMemo(() => mergeCatalogHoldings(ownedMap()))

  const filtered = createMemo(() =>
    filterInventoryItems(mergedItems(), {
      query: query(),
      category: category(),
      quality: quality(),
      onlyOwned: onlyOwned(),
      showHistorical: showHistorical(),
    }),
  )

  const activePageSize = () => {
    const found = inventoryPageSizes.find(s => s.id === pageSizeOption())
    return found?.value ?? 48
  }

  const totalPages = () => (activePageSize() === -1 ? 1 : Math.max(1, Math.ceil(filtered().length / activePageSize())))

  const currentViewItems = () => {
    if (activePageSize() === -1) return filtered()
    const start = (page() - 1) * activePageSize()
    return filtered().slice(start, start + activePageSize())
  }

  /* ---------------- 视口与虚拟滚动计算 ---------------- */
  const viewport = useElementSize<HTMLDivElement>()
  const [scrollTop, setScrollTop] = createSignal(0)
  let viewportEl: HTMLDivElement | undefined
  const assignViewport = (node: HTMLDivElement) => {
    viewportEl = node
    viewport.ref(node)
  }
  const effectiveWidth = () =>
    viewport.width() > 0
      ? viewport.width()
      : viewportEl?.clientWidth || (typeof window !== 'undefined' && window.innerWidth ? window.innerWidth - 300 : 1200)

  const columns = () => (view() === 'grid' ? gridColumnsForWidth(effectiveWidth()) : 1)
  const rowHeight = () => rowHeights[view()]

  const virtual = () =>
    computeVirtualSlice(currentViewItems(), {
      columns: columns(),
      rowHeight: rowHeight(),
      scrollTop: scrollTop(),
      viewportHeight: viewport.height(),
    })

  const sliceItems = () => virtual().slice

  // 平滑滚动监听
  let scrollRaf = 0
  const handleScroll = () => {
    if (scrollRaf) return
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0
      setScrollTop(viewportEl?.scrollTop ?? 0)
    })
  }
  onSettled(() => () => {
    if (scrollRaf) cancelAnimationFrame(scrollRaf)
  })

  // 控制项变动时重置页码与滚动位置
  const controlKey = () =>
    `${query()}|${category()}|${quality()}|${onlyOwned()}|${showHistorical()}|${view()}|${pageSizeOption()}`
  createEffect(
    () => controlKey(),
    () => {
      setPage(1)
      if (viewportEl) viewportEl.scrollTop = 0
      setScrollTop(0)
    },
  )

  // 翻页时回到视口顶部
  createEffect(
    () => page(),
    () => {
      if (viewportEl) viewportEl.scrollTop = 0
      setScrollTop(0)
    },
  )

  const ownedTotalTypes = () =>
    mergedItems().filter(item => item.ownedCount > 0 && (showHistorical() || !item.historical)).length

  // 添加/移除邮件附件草稿
  const handleToggleDraft = (item: InventoryDisplayItem) => {
    if (!itemById.has(item.id) || isDisplayOnlyItem(item.id, item.type, item.name)) return
    const prev = mailDraft()
    const exists = prev.some(d => d.id === item.id)
    const next = exists ? prev.filter(d => d.id !== item.id) : [...prev, draftAttachmentOf(item)]
    setMailDraft(next)
    saveMailDraft(next)
  }

  const handleUpdateDraftCount = (id: number, count: number) => {
    const next = mailDraft().map(d => (d.id === id ? { ...d, count: Math.max(1, count) } : d))
    setMailDraft(next)
    saveMailDraft(next)
  }

  const handleClearDraft = () => {
    setMailDraft([])
    saveMailDraft([])
  }

  const isItemInDraft = (id: number) => mailDraft().some(d => d.id === id)
  const removeDraftAttachment = (id: number) => {
    const next = mailDraft().filter(d => d.id !== id)
    setMailDraft(next)
    saveMailDraft(next)
  }

  return (
    <div class="space-y-6">
      <PageHeader
        title="资源背包 · 资产监控"
        description="查看当前存档的货币、材料与刻印持仓，可将支持发放的物品加入邮件草稿。历史活动物品默认隐藏，显示后带有「历史」标记，仅供查看。"
        actions={
          <div class="flex items-center gap-2">
            <Button
              size="sm"
              variant={mailDraft().length > 0 ? 'secondary' : 'ghost'}
              class="relative gap-1.5"
              onClick={() => setIsDraftModalOpen(true)}
            >
              <Mail class="size-4" />
              <span>邮件草稿箱</span>
              <Show when={mailDraft().length > 0}>
                <span class="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-foreground leading-none">
                  {mailDraft().length}
                </span>
              </Show>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              class="gap-1.5"
              onClick={() => void loadInventory()}
              disabled={!canLoadInventory() || isRefreshing()}
            >
              <RefreshCw class={cn('size-4', isRefreshing() && 'animate-spin')} />
              <span>刷新库存</span>
            </Button>
          </div>
        }
      />

      <Card class="p-5 shadow-surface">
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="flex flex-wrap items-center gap-4 text-xs">
              <div class="flex items-center gap-1.5">
                <span class="text-muted">默认图鉴</span>
                <span class="font-mono font-semibold tabular-nums text-foreground">
                  {defaultCatalogCount.toLocaleString('en-US')} 项
                </span>
              </div>
              <div class="h-3.5 w-px bg-separator" />
              <div class="flex items-center gap-1.5">
                <span class="text-muted">当前已拥有</span>
                <span class="font-mono font-semibold tabular-nums text-accent">
                  {hasHoldings() ? `${ownedTotalTypes().toLocaleString('en-US')} 种` : '—'}
                </span>
              </div>
              <div class="h-3.5 w-px bg-separator" />
              <div class="flex items-center gap-1.5">
                <span class="text-muted">筛选命中</span>
                <span class="font-mono font-semibold tabular-nums text-success">
                  {filtered().length.toLocaleString('en-US')} 条
                </span>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-medium text-muted">单页显示:</span>
                <div class="flex items-center gap-1 rounded-xl bg-default/60 p-1">
                  <For each={inventoryPageSizes}>
                    {option => (
                      <Button
                        size="sm"
                        variant={pageSizeOption() === option.id ? 'secondary' : 'ghost'}
                        class={cn(
                          'h-7 px-2 text-xs font-mono tabular-nums',
                          pageSizeOption() === option.id && 'font-semibold',
                        )}
                        onClick={() => setPageSizeOption(option.id)}
                      >
                        {option.label}
                      </Button>
                    )}
                  </For>
                </div>
              </div>

              <div class="hidden sm:block h-4 w-px bg-separator" />

              <div class="flex items-center gap-2">
                <span
                  class="text-xs font-medium text-muted cursor-pointer select-none hover:text-foreground transition-colors duration-[var(--duration-fast)]"
                  onClick={() => setOnlyOwned(!onlyOwned())}
                >
                  仅看已拥有
                </span>
                <Switch checked={onlyOwned()} onCheckedChange={setOnlyOwned} label="仅看已拥有" />
              </div>

              <div class="hidden sm:block h-4 w-px bg-separator" />

              <div class="flex items-center gap-1 rounded-xl bg-default/60 p-1">
                <For each={views}>
                  {option => (
                    <Button
                      size="sm"
                      variant={view() === option.id ? 'secondary' : 'ghost'}
                      class={cn('h-7 gap-1 px-2.5 text-xs', view() === option.id && 'font-semibold')}
                      onClick={() => setView(option.id)}
                    >
                      <option.icon class="size-3.5" />
                      <span class="hidden sm:inline">{option.label}</span>
                    </Button>
                  )}
                </For>
              </div>
            </div>
          </div>

          <div class="border-t border-separator" />

          <div class="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query()}
              onValueChange={setQuery}
              placeholder="检索物品名称或 ID..."
              class="w-full sm:w-[280px]"
            />

            <Select
              options={inventoryCategories.map(c => ({ value: c, label: c }))}
              value={category()}
              onValueChange={setCategory}
              class="w-[140px]"
            />

            <Select
              options={inventoryQualities.map(q => ({ value: q.id, label: q.label }))}
              value={quality()}
              onValueChange={setQuality}
              class="w-[130px]"
            />

            <Select
              options={[
                { value: 'hide', label: '隐藏历史物品' },
                { value: 'show', label: '显示历史物品' },
              ]}
              value={showHistorical() ? 'show' : 'hide'}
              onValueChange={v => setShowHistorical(v === 'show')}
              class="w-[145px]"
            />

            <Show when={query() || category() !== '全部' || quality() !== 'all' || onlyOwned() || showHistorical()}>
              <Button
                size="sm"
                variant="ghost"
                class="text-xs text-muted hover:text-foreground"
                onClick={() => {
                  setQuery('')
                  setCategory('全部')
                  setQuality('all')
                  setShowHistorical(false)
                  setOnlyOwned(false)
                }}
              >
                重置筛选
              </Button>
            </Show>

            <div class="ms-auto flex items-center gap-3 text-xs text-muted">
              <span class="hidden md:inline">
                视口挂载 <span class="font-mono font-medium text-foreground">{virtual().slice.length}</span> 项
                （虚拟滚动中）
              </span>
              <div class="hidden md:block h-3.5 w-px bg-separator" />
              <span>
                <Show
                  when={activePageSize() === -1}
                  fallback={
                    <span>
                      第 <span class="font-mono font-semibold text-foreground">{page()}</span> /{' '}
                      <span class="font-mono">{totalPages()}</span> 页
                    </span>
                  }
                >
                  <span class="font-mono text-accent">全量直览</span>
                </Show>
              </span>
            </div>
          </div>
        </div>
      </Card>

      <Show when={inventoryError()}>
        <p role="alert" class="text-sm text-danger">
          {inventoryError()}
        </p>
      </Show>

      <div class="space-y-3">
        <div
          ref={assignViewport}
          onScroll={handleScroll}
          class="cp-scroll relative overflow-auto rounded-2xl border border-separator/50 bg-surface-secondary/40 shadow-inner"
          style={{ height: `${viewportHeight}px` }}
        >
          <Show
            when={filtered().length > 0}
            fallback={
              <div class="flex h-full min-h-[460px] flex-col items-center justify-center gap-2 text-center p-8">
                <Inbox class="size-8 text-muted opacity-60" />
                <p class="text-sm font-medium">未找到符合条件的物品</p>
                <p class="text-xs text-muted">可调整搜索和筛选条件，或选择显示历史物品。</p>
              </div>
            }
          >
            <Show when={view() !== 'grid' && currentViewItems().length > 0}>
              <Show when={view() === 'table'} fallback={<ListViewHeader />}>
                <TableViewHeader />
              </Show>
            </Show>

            <div style={{ height: `${virtual().totalHeight}px` }} class={view() === 'grid' ? 'p-3' : undefined}>
              <div
                style={{
                  transform: `translateY(${virtual().offsetY}px)`,
                  ...(view() === 'grid'
                    ? {
                        display: 'grid',
                        'grid-template-columns': `repeat(${columns()}, minmax(0, 1fr))`,
                        gap: `${gridGap}px`,
                      }
                    : {}),
                }}
              >
                <For each={sliceItems()}>
                  {item => (
                    <Show
                      when={view() === 'grid'}
                      fallback={
                        <Show
                          when={view() === 'table'}
                          fallback={
                            <InventoryListRow
                              item={item}
                              rowHeight={rowHeight()}
                              inDraft={isItemInDraft(item.id)}
                              onToggleDraft={handleToggleDraft}
                            />
                          }
                        >
                          <InventoryTableRow
                            item={item}
                            rowHeight={rowHeight()}
                            inDraft={isItemInDraft(item.id)}
                            onToggleDraft={handleToggleDraft}
                          />
                        </Show>
                      }
                    >
                      <InventoryGridCard
                        item={item}
                        ownedCount={item.ownedCount}
                        inDraft={isItemInDraft(item.id)}
                        onToggleDraft={handleToggleDraft}
                      />
                    </Show>
                  )}
                </For>
              </div>
            </div>
          </Show>
        </div>

        <div class="flex items-center justify-between pt-1">
          <span class="text-xs text-muted">
            <Show when={filtered().length > 0} fallback={<span>共 0 项结果</span>}>
              <Show
                when={activePageSize() === -1}
                fallback={
                  <span>
                    共 {filtered().length.toLocaleString('en-US')} 项，当前显示第 {(page() - 1) * activePageSize() + 1}{' '}
                    - {Math.min(filtered().length, page() * activePageSize())} 项
                  </span>
                }
              >
                <span>
                  已展示当前筛选的全部{' '}
                  <span class="font-mono font-medium text-foreground">{filtered().length.toLocaleString('en-US')}</span>{' '}
                  项，虚拟滚动已就绪
                </span>
              </Show>
            </Show>
          </span>

          <Show when={filtered().length > 0 && activePageSize() !== -1 && totalPages() > 1}>
            <div class="flex items-center gap-2">
              <Button size="sm" variant="ghost" disabled={page() <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                上一页
              </Button>
              <span class="font-mono text-xs tabular-nums text-foreground">
                {page()} / {totalPages()}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={page() >= totalPages()}
                onClick={() => setPage(p => Math.min(totalPages(), p + 1))}
              >
                下一页
              </Button>
            </div>
          </Show>
        </div>
      </div>

      <DraftTray
        open={isDraftModalOpen()}
        onClose={() => setIsDraftModalOpen(false)}
        draft={mailDraft()}
        onUpdateCount={handleUpdateDraftCount}
        onRemove={removeDraftAttachment}
        onClear={handleClearDraft}
      />
    </div>
  )
}
