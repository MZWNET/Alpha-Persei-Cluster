import type { JSX } from '@solidjs/web'
import { Paperclip, Plus, Search, Sparkles, X } from '@lucide/solid'
import { For, Show, createMemo, createSignal, onSettled } from 'solid-js'
import { isDisplayOnlyItem, isTrialSkinFilm } from '../../api/inventory'
import { ItemSlot } from '../../components/items/ItemSlot'
import { Button } from '../../components/ui/Button'
import { itemById, itemCatalog, itemName, itemSearchScore, quickMailItems } from '../../data/itemCatalog'
import { cn } from '../../lib/classes'

interface Suggestion {
  id: number
  name: string
  rare: number
  icon_file: string
  quality_frame: string
  score: number
}

function highlightMatch(text: string, query: string): JSX.Element {
  const trimmed = query.trim()
  if (!trimmed) return <span>{text}</span>

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))

  return (
    <span>
      <For each={parts}>
        {part =>
          part.toLowerCase() === trimmed.toLowerCase() ? (
            <span class="font-black text-foreground dark:text-white bg-accent/20 dark:bg-accent/35 px-0.5 rounded shadow-xs">
              {part}
            </span>
          ) : (
            <span class="text-muted-foreground">{part}</span>
          )
        }
      </For>
    </span>
  )
}

export function AttachmentPicker(props: {
  onAdd: (item: {
    id: number
    name: string
    rare: number
    icon_file: string
    quality_frame: string
    count: number
  }) => void
  onForbidden: (message: string) => void
}) {
  const [searchTerm, setSearchTerm] = createSignal('')
  const [selectedCatalogItem, setSelectedCatalogItem] = createSignal<Suggestion | null>(null)
  const [manualCount, setManualCount] = createSignal('100')
  const [isDropdownOpen, setIsDropdownOpen] = createSignal(false)
  let searchContainerRef: HTMLDivElement | undefined

  onSettled(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef && !searchContainerRef.contains(e.target as Node)) {
        setIsDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  })

  const searchSuggestions = createMemo<Suggestion[]>(() => {
    const q = searchTerm().trim().toLowerCase()
    if (!q) return []

    const selected = selectedCatalogItem()
    if (
      selected &&
      (`${selected.name} (ID: ${selected.id})` === searchTerm() ||
        selected.name === searchTerm() ||
        String(selected.id) === searchTerm())
    ) {
      return []
    }

    const matches: Suggestion[] = []
    for (const item of itemCatalog) {
      if (isDisplayOnlyItem(item.id, item.type, item.name)) continue
      const score = itemSearchScore(item, q)
      if (score > 0) {
        matches.push({
          id: item.id,
          name: itemName(item),
          rare: item.rare,
          icon_file: item.icon_file,
          quality_frame: item.quality_frame,
          score,
        })
      }
    }

    matches.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (b.rare !== a.rare) return b.rare - a.rare
      return a.id - b.id
    })

    return matches.slice(0, 20)
  })

  const handleSelectSuggestion = (item: Suggestion) => {
    setSelectedCatalogItem(item)
    setSearchTerm(`${item.name} (ID: ${item.id})`)
    setIsDropdownOpen(false)
  }

  const handleClearSearch = () => {
    setSearchTerm('')
    setSelectedCatalogItem(null)
    setIsDropdownOpen(false)
  }

  const handleManualAdd = () => {
    let target = selectedCatalogItem()

    if (!target) {
      const trimmed = searchTerm().trim()
      if (!trimmed) return

      if (/^\d+$/.test(trimmed)) {
        const idNum = Number.parseInt(trimmed, 10)
        const info = itemById.get(idNum)
        target = {
          id: idNum,
          name: info ? itemName(info) : `道具 #${idNum}`,
          rare: info?.rare ?? 0,
          icon_file: info?.icon_file ?? '',
          quality_frame: info?.quality_frame || 'Item_box.webp',
          score: 0,
        }
      } else if (searchSuggestions().length > 0) {
        target = searchSuggestions()[0] ?? null
      }
    }

    if (!target) return

    if (isDisplayOnlyItem(target.id, itemById.get(target.id)?.type, target.name)) {
      const isFilm = isTrialSkinFilm(target.id, target.name)
      props.onForbidden(
        isFilm
          ? `物品「${target.name}」(ID: ${target.id}) 属于限时试衣底片，未实现对应协议，仅供图鉴展示，禁止通过邮件发送！`
          : `物品「${target.name}」(ID: ${target.id}) 仅供图鉴展示，无法通过邮件发送！`,
      )
      return
    }

    const count = Number.parseInt(manualCount(), 10)
    if (Number.isNaN(count) || count <= 0) return

    props.onAdd({
      id: target.id,
      name: target.name,
      rare: target.rare,
      icon_file: target.icon_file,
      quality_frame: target.quality_frame,
      count,
    })

    setSearchTerm('')
    setSelectedCatalogItem(null)
    setManualCount('100')
    setIsDropdownOpen(false)
  }

  return (
    <div class="rounded-xl border border-separator/60 bg-surface-secondary/40 p-3.5" ref={searchContainerRef}>
      <div class="mb-2.5 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <Paperclip class="size-4 text-accent" />
          <span class="text-xs font-semibold">附件智能检索与录入</span>
        </div>
        <span class="text-[11px] text-muted">支持中文全名搜索 / ID 直输</span>
      </div>

      <div class="relative mb-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-0 flex-1 basis-full sm:min-w-[140px] sm:basis-auto">
            <Search class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="输入物品全名（如：探测、移转）或 ID..."
              value={searchTerm()}
              onInput={e => {
                setSearchTerm(e.currentTarget.value)
                setSelectedCatalogItem(null)
                setIsDropdownOpen(true)
              }}
              onFocus={() => {
                if (searchTerm().trim()) setIsDropdownOpen(true)
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleManualAdd()
                } else if (e.key === 'Escape') {
                  setIsDropdownOpen(false)
                }
              }}
              class="h-8.5 w-full rounded-lg border border-separator/80 bg-surface pl-8 pr-7 text-xs text-foreground placeholder:text-muted transition-colors duration-[var(--duration-fast)] focus:border-accent focus:outline-none"
            />
            <Show when={searchTerm()}>
              <button
                type="button"
                aria-label="清空输入"
                onClick={handleClearSearch}
                class="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-muted hover:text-foreground"
              >
                <X class="size-3.5" />
              </button>
            </Show>
          </div>

          <div class="w-24 shrink-0">
            <input
              type="number"
              placeholder="数量"
              value={manualCount()}
              min={1}
              onInput={e => setManualCount(e.currentTarget.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleManualAdd()
                }
              }}
              class="h-8.5 w-full rounded-lg border border-separator/80 bg-surface px-3 font-mono text-xs text-foreground placeholder:text-muted transition-colors duration-[var(--duration-fast)] focus:border-accent focus:outline-none"
            />
          </div>

          <Button
            size="sm"
            variant="secondary"
            class="h-8.5 shrink-0 gap-1 whitespace-nowrap px-3 text-xs font-medium"
            onClick={handleManualAdd}
            disabled={!selectedCatalogItem() && !searchTerm().trim()}
          >
            <Plus class="size-3.5" />
            装入待发
          </Button>
        </div>

        <Show when={isDropdownOpen() && searchTerm().trim()}>
          <div class="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-separator bg-surface shadow-2xl">
            <div class="cp-scroll max-h-64 space-y-1 overflow-y-auto p-1.5">
              <Show
                when={searchSuggestions().length > 0}
                fallback={
                  <div class="py-4 text-center text-xs text-muted">
                    未检索到与 “<span class="font-semibold text-foreground">{searchTerm()}</span>” 匹配的道具
                  </div>
                }
              >
                <For each={searchSuggestions()}>
                  {item => (
                    <div
                      onClick={() => handleSelectSuggestion(item)}
                      class="group flex cursor-pointer items-center gap-2.5 rounded-lg p-2 transition-colors duration-[var(--duration-fast)] hover:bg-surface-secondary/80"
                    >
                      <div class="pointer-events-none shrink-0">
                        <ItemSlot
                          strictIcon
                          id={item.id}
                          name={item.name}
                          rare={item.rare}
                          iconFile={item.icon_file}
                          qualityFrame={item.quality_frame}
                          size="sm"
                          showCount={false}
                          showAddButton={false}
                        />
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="truncate text-xs font-medium">{highlightMatch(item.name, searchTerm())}</div>
                        <div class="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-muted">
                          <span>ID: {highlightMatch(String(item.id), searchTerm())}</span>
                          <span class="text-[10px] text-muted-foreground">· 品质 {item.rare}★</span>
                        </div>
                      </div>
                      <span class="shrink-0 pr-1 text-[11px] font-medium text-accent opacity-0 transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100">
                        点击装选
                      </span>
                    </div>
                  )}
                </For>
              </Show>
            </div>
            <Show when={searchSuggestions().length > 0}>
              <div class="flex items-center justify-between border-t border-separator/50 bg-surface-secondary/40 px-3 py-1 text-[10px] text-muted">
                <span>共找到 {searchSuggestions().length} 个相关物品</span>
                <span>点击条目选中并填入，或直接按回车装入</span>
              </div>
            </Show>
          </div>
        </Show>
      </div>

      <div>
        <div class="mb-1.5 flex items-center gap-1 text-[11px] text-muted">
          <Sparkles class="size-3 text-warning" />
          <span>常用调试资产（点击直接装入待发清单）：</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <For each={quickMailItems}>
            {preset => (
              <button
                type="button"
                onClick={() => props.onAdd(preset)}
                class={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-md border border-separator/80 bg-surface px-2 py-0.5 text-xs text-muted transition-colors duration-[var(--duration-fast)] hover:border-accent hover:text-accent',
                )}
              >
                <span>{preset.name}</span>
                <span class="font-mono text-[10px] text-muted-foreground">+{preset.count}</span>
              </button>
            )}
          </For>
        </div>
      </div>
    </div>
  )
}
