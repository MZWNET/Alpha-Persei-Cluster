import type { ShopGoodsItem } from '../../api/shop'
import { For, Show } from 'solid-js'
import { ItemSlot } from '../../components/items/ItemSlot'
import { currencyIconUrl } from './catalog'

export function GoodsTable(props: { goods: readonly ShopGoodsItem[] }) {
  return (
    <div class="overflow-x-auto rounded-xl border border-separator">
      <table class="w-full border-collapse text-start text-xs">
        <thead>
          <tr class="border-b border-separator bg-surface-secondary/50 text-muted">
            <th class="p-3 text-start font-medium">商品物资</th>
            <th class="p-3 text-start font-medium">配置ID</th>
            <th class="p-3 text-start font-medium">售价与代币</th>
            <th class="p-3 text-start font-medium">限购限额</th>
            <th class="p-3 text-start font-medium">当前已购</th>
            <th class="p-3 text-start font-medium">刷新周期</th>
            <th class="p-3 text-end font-medium">限购状态</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-separator">
          <For each={props.goods}>
            {item => (
              <tr class="transition-colors hover:bg-surface-secondary/30">
                <td class="p-3">
                  <div class="flex items-center gap-2.5">
                    <ItemSlot
                      id={item.item_id}
                      name={item.name}
                      rare={item.rare}
                      iconFile={item.icon_file}
                      qualityFrame={item.quality_frame}
                      size="sm"
                      showCount={false}
                    />
                    <div>
                      <div class="font-semibold text-foreground">{item.name}</div>
                      <div class="text-[10px] text-muted">物资 ID: {item.item_id}</div>
                    </div>
                  </div>
                </td>
                <td class="p-3 font-mono text-muted">{item.goods_id}</td>
                <td class="p-3">
                  <div class="flex items-center gap-1.5">
                    <img
                      src={currencyIconUrl(item.cost_id)}
                      alt=""
                      class="size-3.5 object-contain"
                      onError={e => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                    <span class="font-mono font-semibold">{item.cheap_cost}</span>
                    <span class="text-muted">{item.cost_name}</span>
                  </div>
                </td>
                <td class="p-3">
                  <Show when={item.limit_num === -1} fallback={<span class="font-mono">{item.limit_num} 件</span>}>
                    <span class="font-medium text-success">不限购</span>
                  </Show>
                </td>
                <td class="p-3 font-mono">
                  <span class={item.is_sold_out ? 'font-semibold text-danger' : ''}>{item.buy_times}</span>
                </td>
                <td class="p-3 text-muted">{item.refresh_cycle_label}</td>
                <td class="p-3 text-end">
                  <Show
                    when={item.limit_num === -1}
                    fallback={
                      <Show when={item.is_sold_out} fallback={<span class="text-muted">余 {item.left_num} 件</span>}>
                        <span class="inline-flex items-center rounded-md bg-danger/15 px-2 py-0.5 text-xs font-semibold text-danger">
                          已售罄
                        </span>
                      </Show>
                    }
                  >
                    <span class="font-medium text-success">无限量</span>
                  </Show>
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  )
}
