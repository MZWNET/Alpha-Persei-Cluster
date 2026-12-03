import type { ToolCategory, ToolContributorItem } from './data'
import { Bot, Box, Pencil, Plus, RotateCcw, Terminal, Trash2, Wrench } from '@lucide/solid'
import { Dynamic } from '@solidjs/web'
import { For, Show, createMemo, createSignal } from 'solid-js'
import { useConfirm } from '../../../components/feedback/ConfirmDialog'
import { useToast } from '../../../components/feedback/Toast'
import { Badge } from '../../../components/ui/Badge'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Dialog } from '../../../components/ui/Dialog'
import { Field, Input, Select } from '../../../components/ui/Field'
import { cn } from '../../../lib/classes'
import { tools } from './data'
import { createStoredList } from './storedList'

type FilterType = 'all' | ToolCategory
type ToolEntry = Pick<ToolContributorItem, 'name' | 'category' | 'categoryLabel' | 'role'> & { id: string }
type ToolStyle = Pick<ToolContributorItem, 'icon' | 'tagColor' | 'iconColor'>

const categories: Record<ToolCategory, ToolStyle & { label: string }> = {
  reverse: {
    label: '逆向与调试',
    icon: Terminal,
    tagColor: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20',
    iconColor: 'text-emerald-500',
  },
  engine: {
    label: '应用与引擎',
    icon: Box,
    tagColor: 'text-sky-500 bg-sky-500/10 border-sky-500/20',
    iconColor: 'text-sky-500',
  },
  agent: {
    label: '智能体工作台',
    icon: Bot,
    tagColor: 'text-violet-500 bg-violet-500/10 border-violet-500/20',
    iconColor: 'text-violet-500',
  },
}
const categoryIds = Object.keys(categories) as ToolCategory[]
const categoryOptions = categoryIds.map(id => ({ value: id, label: categories[id].label }))

// 内置工具按序号保留各自的图标与配色，自定义工具使用分类配色
const defaultTools: ToolEntry[] = tools.map((tool, index) => ({
  id: `default-${index}`,
  name: tool.name,
  category: tool.category,
  categoryLabel: tool.categoryLabel,
  role: tool.role,
}))
const defaultStyles = new Map<string, ToolStyle>(tools.map((tool, index) => [`default-${index}`, tool]))

function isToolEntry(value: unknown): value is ToolEntry {
  const entry = value as Partial<ToolEntry> | null
  return (
    typeof entry?.id === 'string' &&
    typeof entry.name === 'string' &&
    typeof entry.categoryLabel === 'string' &&
    typeof entry.role === 'string' &&
    Object.hasOwn(categories, entry.category ?? '')
  )
}

function ToolCard(props: { tool: ToolEntry; onEdit: () => void }) {
  const style = () => defaultStyles.get(props.tool.id) ?? categories[props.tool.category]
  return (
    <div class="group relative flex flex-col justify-between p-3.5 rounded-xl border border-separator/60 bg-surface-secondary/25 hover:bg-surface-secondary/70 transition-all duration-[var(--duration-fast)] hover:border-accent/40 hover:shadow-xs">
      <div>
        <div class="flex items-center justify-between gap-2 mb-2">
          <div class="size-8 rounded-lg flex items-center justify-center bg-surface border border-separator/60 transition-transform group-hover:scale-105 shadow-xs">
            <Dynamic component={style().icon} class={cn('size-4', style().iconColor)} />
          </div>
          <div class="flex items-center gap-1">
            <span class={cn('text-[10px] font-medium px-2 py-0.5 rounded-md border', style().tagColor)}>
              {props.tool.categoryLabel}
            </span>
            <IconButton label={`编辑 ${props.tool.name}`} size="sm" onClick={() => props.onEdit()}>
              <Pencil class="size-3.5" />
            </IconButton>
          </div>
        </div>

        <div class="font-bold text-foreground text-sm font-sans tracking-tight line-clamp-1 mb-1 group-hover:text-accent transition-colors">
          {props.tool.name}
        </div>

        <p class="text-[11px] text-muted leading-relaxed line-clamp-3">{props.tool.role}</p>
      </div>

      <div class="mt-3 pt-2 border-t border-separator/40 flex items-center justify-between text-[10px] text-muted/80">
        <span class="font-mono">BUILD TOOL</span>
        <span class="text-emerald-500 font-medium">✓ 已认证</span>
      </div>
    </div>
  )
}

export default function IDEContributorsGrid() {
  const confirm = useConfirm()
  const toast = useToast()
  const [toolList, saveTools, resetTools] = createStoredList('gm_ide_contributors', defaultTools, isToolEntry)
  const [filter, setFilter] = createSignal<FilterType>('all')
  const [form, setForm] = createSignal<ToolEntry | null>(null)

  const filteredTools = createMemo(() => {
    const current = filter()
    return current === 'all' ? toolList() : toolList().filter(tool => tool.category === current)
  })
  const isEditing = () => toolList().some(tool => tool.id === form()?.id)
  const patchForm = (patch: Partial<ToolEntry>) => setForm(current => current && { ...current, ...patch })

  const saveForm = () => {
    const draft = form()!
    const name = draft.name.trim()
    const entry: ToolEntry = {
      id: draft.id,
      name,
      category: draft.category,
      categoryLabel: draft.categoryLabel.trim() || categories[draft.category].label,
      role: draft.role.trim() || '参与工程开发与环境构建。',
    }
    if (isEditing()) {
      saveTools(toolList().map(tool => (tool.id === entry.id ? entry : tool)))
      toast('success', `已更新工具「${name}」信息`)
    } else {
      saveTools([...toolList(), entry])
      toast('success', `已添加工具「${name}」`)
    }
    setForm(null)
  }

  const deleteTool = async () => {
    const draft = form()!
    if (
      !(await confirm({ title: '删除工具确认', message: `确定要删除工具「${draft.name}」吗？`, confirmLabel: '删除' }))
    )
      return
    saveTools(toolList().filter(tool => tool.id !== draft.id))
    setForm(null)
    toast('success', `已删除工具「${draft.name}」`)
  }

  const restoreDefaults = async () => {
    if (
      !(await confirm({
        title: '重置工具链名录确认',
        message:
          '确定要将参与构建的 IDE 与工具链清单恢复为默认清单吗？所有自定义新增、修改和删除的工具条目都会被重置。',
        confirmLabel: '确认恢复默认',
      }))
    ) {
      return
    }
    resetTools()
    setFilter('all')
    toast('info', '已恢复默认工具链名录')
  }

  return (
    <Card class="p-6 border border-separator/60 bg-surface shadow-sm space-y-6">
      {/* 顶部标题栏与筛选器 */}
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-separator pb-4">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <Wrench class="size-5 text-accent" />
            <h3 class="text-base font-bold text-foreground tracking-tight">
              参与构建的 IDE 与工程工具链 (IDEs & Engineering Toolchains)
            </h3>
            <Badge tone="accent" class="font-mono text-xs">
              {toolList().length} Tools
            </Badge>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-secondary border border-separator text-muted">
              排名不分先后
            </span>
          </div>
          <p class="text-xs text-muted mt-1 leading-relaxed">
            本项目从底层协议逆向、汇编断点调试、引擎资产解包、WinUI
            原生构建到多智能体自主结对开发所依仗的核心工具环境（支持自定义增删改）。
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            class="gap-1.5"
            onClick={() =>
              setForm({ id: `custom-${Date.now()}`, name: '', category: 'agent', categoryLabel: '', role: '' })
            }
          >
            <Plus class="size-3.5" />
            添加工具
          </Button>
          <Button size="sm" variant="ghost" class="gap-1.5" onClick={() => void restoreDefaults()}>
            <RotateCcw class="size-3.5" />
            恢复默认
          </Button>
        </div>
      </div>

      {/* 分类筛选标签 */}
      <div
        role="group"
        aria-label="工具分类筛选"
        class="flex w-fit items-center gap-1.5 p-1 rounded-xl bg-surface-secondary/70 border border-separator/50"
      >
        <For each={['all', ...categoryIds] as FilterType[]}>
          {id => (
            <button
              type="button"
              aria-pressed={filter() === id ? 'true' : 'false'}
              onClick={() => setFilter(id)}
              class={cn(
                'px-2.5 py-1 rounded-lg text-xs font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                filter() === id
                  ? 'bg-surface text-foreground font-bold shadow-xs border border-separator/60'
                  : 'text-muted hover:text-foreground',
              )}
            >
              {id === 'all'
                ? `全部 (${toolList().length})`
                : `${categories[id].label} (${toolList().filter(tool => tool.category === id).length})`}
            </button>
          )}
        </For>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
        <For each={filteredTools()}>{tool => <ToolCard tool={tool} onEdit={() => setForm({ ...tool })} />}</For>
      </div>

      <Dialog
        open={form() !== null}
        onClose={() => setForm(null)}
        title={isEditing() ? '编辑工程工具' : '添加工程工具'}
        footer={
          <>
            <Show when={isEditing() && toolList().length > 1}>
              <Button size="sm" variant="ghost" class="mr-auto gap-1.5 text-danger" onClick={() => void deleteTool()}>
                <Trash2 class="size-3.5" />
                删除工具
              </Button>
            </Show>
            <Button size="sm" variant="secondary" onClick={() => setForm(null)}>
              取消
            </Button>
            <Button size="sm" disabled={!form()?.name.trim()} onClick={saveForm}>
              保存
            </Button>
          </>
        }
      >
        <Show when={form()}>
          {draft => (
            <div class="space-y-4">
              <Field label="名字">
                <Input
                  value={draft().name}
                  onInput={event => patchForm({ name: event.currentTarget.value })}
                  placeholder="例如：Cursor / Wireshark / Fiddler"
                />
              </Field>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="类型">
                  <Select
                    options={categoryOptions}
                    value={draft().category}
                    onValueChange={value => patchForm({ category: value as ToolCategory })}
                  />
                </Field>
                <Field label="细分子标签（可选）">
                  <Input
                    value={draft().categoryLabel}
                    onInput={event => patchForm({ categoryLabel: event.currentTarget.value })}
                    placeholder={categories[draft().category].label}
                  />
                </Field>
              </div>
              <Field label="功能">
                <Input
                  value={draft().role}
                  onInput={event => patchForm({ role: event.currentTarget.value })}
                  placeholder="简述该工具在开发或逆向中的作用"
                />
              </Field>
            </div>
          )}
        </Show>
      </Dialog>
    </Card>
  )
}
