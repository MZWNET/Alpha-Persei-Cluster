// 虚拟滚动与布局常量
export const viewportHeight = 600
export const gridGap = 12
const gridMinWidth = 136
export const gridCardHeight = 168
const gridPadding = 12
export const rowHeights = { grid: gridCardHeight + gridGap, table: 48, list: 46 } as const
const overscan = 3

export const tableColumns = 'minmax(0,1.8fr) 100px 120px 100px 120px 110px'
export const listColumns = '80px minmax(0,1.8fr) 120px 90px 120px 60px'

export interface VirtualSlice<T> {
  slice: T[]
  offsetY: number
  totalHeight: number
}

export function computeVirtualSlice<T>(
  items: readonly T[],
  options: {
    columns: number
    rowHeight: number
    scrollTop: number
    viewportHeight: number
  },
): VirtualSlice<T> {
  const total = items.length
  const totalRows = Math.ceil(total / options.columns)
  const totalHeight = totalRows * options.rowHeight
  const height = options.viewportHeight || viewportHeight
  const startRow = Math.max(0, Math.floor(options.scrollTop / options.rowHeight) - overscan)
  const endRow = Math.min(totalRows, Math.ceil((options.scrollTop + height) / options.rowHeight) + overscan)
  const from = startRow * options.columns
  const to = Math.min(total, endRow * options.columns)
  return { slice: items.slice(from, to), offsetY: startRow * options.rowHeight, totalHeight }
}

export function gridColumnsForWidth(width: number): number {
  return Math.max(2, Math.floor((width - gridPadding * 2 + gridGap) / (gridMinWidth + gridGap)))
}
