import type { InventoryDisplayItem } from './catalog'
import { Check, Plus } from '@lucide/solid'
import { ItemSlot } from '../../components/items/ItemSlot'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'
import { getCategoryBadgeStyle, getQualityCardBorder, isDisplayOnly } from './catalog'
import { gridCardHeight, listColumns, tableColumns } from './virtualLayout'

function InventoryItemName(props: { item: InventoryDisplayItem; class?: string }) {
  return (
    <span class={cn('flex min-w-0 items-center gap-1.5 text-xs', props.class)}>
      <span
        class={cn('truncate', props.item.historical ? 'text-muted' : 'text-foreground group-hover:text-accent')}
        title={props.item.name}
      >
        {props.item.name}
      </span>
      {props.item.historical && (
        <span class="shrink-0 text-[10px] text-muted" title="历史物品，仅供查看">
          历史
        </span>
      )}
    </span>
  )
}

export function InventoryGridCard(props: {
  item: InventoryDisplayItem
  ownedCount: number
  inDraft: boolean
  onToggleDraft: (item: InventoryDisplayItem) => void
}) {
  const item = () => props.item
  const displayOnly = () => isDisplayOnly(item())
  const owned = () => props.ownedCount > 0
  return (
    <Card
      class={cn(
        'group relative flex flex-col items-center justify-between p-2.5 text-center border border-separator/60 rounded-xl bg-surface hover:bg-surface-secondary/70 shadow-xs transition-opacity duration-[var(--duration-base)]',
        getQualityCardBorder(item().rare),
        !owned() && 'opacity-65 hover:opacity-100',
      )}
      style={{ height: `${gridCardHeight}px` }}
    >
      {/* 上半部：正版品质框槽位 */}
      <div class="pt-0.5">
        <ItemSlot
          strictIcon
          id={item().id}
          name={item().name}
          rare={item().rare}
          iconFile={item().icon_file}
          qualityFrame={item().quality_frame}
          count={props.ownedCount}
          size="lg"
          showCount={owned()}
          showAddButton={!displayOnly()}
          isAdded={props.inDraft}
          onAdd={() => props.onToggleDraft(item())}
        />
      </div>

      {/* 下半部：科技信息底牌（标题居中醒目 + 规整胶囊标签） */}
      <div class="w-full min-w-0 px-0.5 pb-0.5">
        <InventoryItemName item={item()} class="justify-center font-semibold" />
        <div class="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
          <span class="inline-flex items-center rounded px-1.5 py-0.5 font-mono font-medium text-muted-foreground bg-muted/20 border border-separator/40 leading-none">
            #{item().id}
          </span>
          <span
            class={cn(
              'inline-flex items-center rounded px-1.5 py-0.5 font-medium border leading-none truncate max-w-[76px]',
              getCategoryBadgeStyle(item().type, item().id, item().name),
            )}
            title={item().category}
          >
            {item().category}
          </span>
        </div>
      </div>
    </Card>
  )
}

export function InventoryTableRow(props: {
  item: InventoryDisplayItem
  rowHeight: number
  inDraft: boolean
  onToggleDraft: (item: InventoryDisplayItem) => void
}) {
  const item = () => props.item
  return (
    <div
      class="grid items-center border-b border-separator/40 bg-surface hover:bg-surface-secondary/60"
      style={{ height: `${props.rowHeight}px`, 'grid-template-columns': tableColumns }}
    >
      <div class="flex min-w-0 items-center gap-2.5 px-4">
        <ItemSlot
          strictIcon
          id={item().id}
          name={item().name}
          rare={item().rare}
          iconFile={item().icon_file}
          qualityFrame={item().quality_frame}
          size="sm"
          showCount={false}
        />
        <InventoryItemName item={item()} class="font-medium" />
      </div>
      <div class="truncate px-4 font-mono text-xs text-muted">{item().id}</div>
      <div class="truncate px-4 text-xs text-muted">{item().category}</div>
      <div class="px-4">
        <span
          class={cn(
            'inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium leading-4',
            item().rare === 5
              ? 'bg-warning-soft text-warning-soft-foreground'
              : item().rare === 4
                ? 'bg-accent-soft text-accent-soft-foreground'
                : 'bg-muted/10 text-foreground',
          )}
        >
          {item().rare}★ 品质
        </span>
      </div>
      <div class="px-4 text-end font-mono text-xs font-medium tabular-nums">
        {props.item.ownedCount > 0 ? (
          <span class="text-foreground">{props.item.ownedCount.toLocaleString('en-US')}</span>
        ) : (
          <span class="text-muted/60">0</span>
        )}
      </div>
      <div class="px-4 text-end">
        {isDisplayOnly(item()) ? (
          <span class="text-[11px] text-muted-foreground/60 select-none">仅供展示</span>
        ) : (
          <Button
            size="sm"
            variant={props.inDraft ? 'secondary' : 'ghost'}
            class="gap-1 text-xs h-7 px-2"
            onClick={() => props.onToggleDraft(item())}
          >
            {props.inDraft ? (
              <>
                <Check class="size-3 text-success" />
                <span>已存草稿</span>
              </>
            ) : (
              <>
                <Plus class="size-3" />
                <span>加入附件</span>
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  )
}

export function InventoryListRow(props: {
  item: InventoryDisplayItem
  rowHeight: number
  inDraft: boolean
  onToggleDraft: (item: InventoryDisplayItem) => void
}) {
  const item = () => props.item
  return (
    <div
      class="grid items-center border-b border-separator/40 bg-surface hover:bg-surface-secondary/60"
      style={{ height: `${props.rowHeight}px`, 'grid-template-columns': listColumns }}
    >
      <div class="truncate px-4 font-mono text-[11px] text-muted">{item().id}</div>
      <div class="flex min-w-0 items-center gap-2.5 px-4">
        <ItemSlot
          strictIcon
          id={item().id}
          name={item().name}
          rare={item().rare}
          iconFile={item().icon_file}
          qualityFrame={item().quality_frame}
          size="sm"
          showCount={false}
        />
        <InventoryItemName item={item()} class="font-medium" />
      </div>
      <div class="truncate px-4 text-xs text-muted">{item().category}</div>
      <div class="px-4">
        <span
          class={cn(
            'inline-flex items-center gap-1 text-xs',
            item().rare === 5
              ? 'text-warning font-medium'
              : item().rare === 4
                ? 'text-accent font-medium'
                : 'text-muted',
          )}
        >
          {item().rare}★
        </span>
      </div>
      <div class="px-4 text-end font-mono text-xs tabular-nums">
        {props.item.ownedCount > 0 ? (
          <span class="font-semibold text-foreground">×{props.item.ownedCount.toLocaleString('en-US')}</span>
        ) : (
          <span class="text-muted/40">—</span>
        )}
      </div>
      <div class="px-4 text-end">
        {isDisplayOnly(item()) ? (
          <span class="text-[11px] text-muted-foreground/60 select-none">仅供展示</span>
        ) : (
          <Button
            size="sm"
            variant={props.inDraft ? 'secondary' : 'ghost'}
            class="size-7 px-0"
            aria-label="加入附件"
            onClick={() => props.onToggleDraft(item())}
          >
            {props.inDraft ? <Check class="size-3.5 text-success" /> : <Plus class="size-3.5" />}
          </Button>
        )}
      </div>
    </div>
  )
}
