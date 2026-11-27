import type { JSX } from '@solidjs/web'
import type { ParentProps } from 'solid-js'
import { cn } from '../../lib/classes'
import { listColumns, tableColumns } from './virtualLayout'

function HeaderCell(props: ParentProps<{ align?: 'end' }>) {
  return (
    <div class={cn('truncate px-4 text-xs font-medium text-muted', props.align === 'end' && 'text-end')}>
      {props.children}
    </div>
  )
}

export function TableViewHeader(): JSX.Element {
  return (
    <div
      class="sticky top-0 z-20 grid items-center border-b border-separator bg-surface shadow-xs"
      style={{ height: '38px', 'grid-template-columns': tableColumns }}
    >
      <HeaderCell>物品信息</HeaderCell>
      <HeaderCell>ID</HeaderCell>
      <HeaderCell>分类</HeaderCell>
      <HeaderCell>品质</HeaderCell>
      <HeaderCell align="end">持仓数量</HeaderCell>
      <HeaderCell align="end">草稿附件</HeaderCell>
    </div>
  )
}

export function ListViewHeader(): JSX.Element {
  return (
    <div
      class="sticky top-0 z-20 grid items-center border-b border-separator bg-surface shadow-xs"
      style={{ height: '38px', 'grid-template-columns': listColumns }}
    >
      <HeaderCell>ID</HeaderCell>
      <HeaderCell>物品信息</HeaderCell>
      <HeaderCell>分类</HeaderCell>
      <HeaderCell>品质</HeaderCell>
      <HeaderCell align="end">持仓</HeaderCell>
      <HeaderCell align="end">附件</HeaderCell>
    </div>
  )
}
