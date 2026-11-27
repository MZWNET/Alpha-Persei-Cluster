import type { ShopGoodsItem } from '../../api/shop'
import { Check } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { ItemSlot } from '../../components/items/ItemSlot'
import { cn } from '../../lib/classes'
import { currencyIconUrl } from './catalog'

export function GoodsGrid(props: { goods: readonly ShopGoodsItem[] }) {
  return (
    <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <For each={props.goods}>
        {item => (
          <div
            class={cn(
              'group relative flex items-center gap-3.5 rounded-2xl border bg-surface p-3.5 transition-colors',
              item.is_sold_out ? 'border-separator/40 opacity-75' : 'border-separator hover:border-accent/40',
            )}
          >
            <ItemSlot
              id={item.item_id}
              name={item.name}
              rare={item.rare}
              iconFile={item.icon_file}
              qualityFrame={item.quality_frame}
              size="lg"
              showCount={false}
              showAddButton={false}
            />
            <div class="flex h-full min-w-0 flex-1 flex-col justify-between py-0.5">
              <div>
                <div class="flex items-start justify-between gap-1">
                  <span class="truncate text-sm font-semibold leading-tight" title={item.name}>
                    {item.name}
                  </span>
                  <Show when={item.discount > 0}>
                    <span class="shrink-0 rounded bg-accent/20 px-1 py-px text-[10px] font-bold text-accent">
                      {item.discount / 10}折
                    </span>
                  </Show>
                </div>
                <div class="mt-0.5 truncate font-mono text-[11px] text-muted">
                  ID: {item.goods_id} · 物资: {item.item_id}
                </div>
              </div>

              <div class="mt-2 flex items-center gap-1.5">
                <img
                  src={currencyIconUrl(item.cost_id)}
                  alt={item.cost_name}
                  class="size-4 shrink-0 object-contain"
                  loading="lazy"
                  onError={e => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
                <span class="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {item.cheap_cost.toLocaleString()}
                </span>
                <Show when={item.cheap_cost < item.cost}>
                  <span class="font-mono text-xs tabular-nums text-muted line-through">
                    {item.cost.toLocaleString()}
                  </span>
                </Show>
                <span class="truncate text-[11px] text-muted">{item.cost_name}</span>
              </div>

              <div class="mt-1 flex items-center justify-between text-[10px] text-muted">
                <span>
                  持有:{' '}
                  <strong class="font-mono font-medium text-foreground">
                    {(item.user_balance ?? 0).toLocaleString()}
                  </strong>
                </span>
                <Show when={(item.user_item_count ?? 0) > 0}>
                  <span>
                    已有: <strong class="font-mono font-medium text-foreground">{item.user_item_count}</strong>
                  </span>
                </Show>
              </div>

              <div class="mt-2.5 flex items-center justify-between gap-2 border-t border-separator/40 pt-2">
                <div class="min-w-0 flex-1 text-[11px]">
                  <Show
                    when={item.limit_num === -1}
                    fallback={
                      <div class="flex items-center gap-1 truncate">
                        <span class={item.is_sold_out ? 'font-semibold text-danger' : 'text-muted'}>
                          {item.is_sold_out ? '已售罄' : `已购 ${item.buy_times}/${item.limit_num}`}
                        </span>
                        <span class="font-mono text-[10px] text-muted">({item.refresh_cycle_label})</span>
                      </div>
                    }
                  >
                    <span class="flex items-center gap-1 font-medium text-success">
                      <Check class="size-3" />
                      不限购
                    </span>
                  </Show>
                </div>
                <Show when={item.is_sold_out}>
                  <span class="inline-flex items-center rounded-md bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                    售罄
                  </span>
                </Show>
              </div>
            </div>
          </div>
        )}
      </For>
    </div>
  )
}
