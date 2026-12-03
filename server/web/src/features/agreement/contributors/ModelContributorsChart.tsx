import type { ContributorItem, ContributorVendor } from './data'
import { ChevronLeft, ChevronRight, Info, Pencil, Plus, RotateCcw, Trash2, Trophy } from '@lucide/solid'
import { For, Show, createMemo, createSignal } from 'solid-js'
import { useConfirm } from '../../../components/feedback/ConfirmDialog'
import { useToast } from '../../../components/feedback/Toast'
import { Badge } from '../../../components/ui/Badge'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Dialog } from '../../../components/ui/Dialog'
import { Field, Input, Select, TextArea } from '../../../components/ui/Field'
import { cn } from '../../../lib/classes'
import { contrastText } from '../../../lib/color'
import { ProviderLogo } from '../../ai-chat/providerBrand'
import { contributors, maxScore } from './data'
import { createStoredList } from './storedList'

type ModelEntry = ContributorItem & { id: string }
type ModelForm = Pick<ModelEntry, 'id' | 'name' | 'line1' | 'line2' | 'vendor' | 'rank' | 'score' | 'achievement'>

const vendorPresets: Record<ContributorVendor, { label: string; color: string }> = {
  google: { label: 'Google', color: '#16A34A' },
  openai: { label: 'OpenAI', color: '#27272A' },
  deepseek: { label: 'DeepSeek', color: '#2563EB' },
  anthropic: { label: 'Anthropic', color: '#C26E53' },
  zhipu: { label: '智谱 AI', color: '#EA580C' },
  moonshot: { label: 'Moonshot', color: '#06B6D4' },
  tencent: { label: '腾讯混元', color: '#6366F1' },
}
const vendorOptions = (Object.keys(vendorPresets) as ContributorVendor[]).map(id => ({
  value: id,
  label: vendorPresets[id].label,
}))

const defaultModels: ModelEntry[] = contributors.map((item, index) => ({ ...item, id: `default-${index}` }))

function isModelEntry(value: unknown): value is ModelEntry {
  const entry = value as Partial<ModelEntry> | null
  return (
    typeof entry?.id === 'string' &&
    typeof entry.name === 'string' &&
    typeof entry.line1 === 'string' &&
    typeof entry.line2 === 'string' &&
    typeof entry.vendorName === 'string' &&
    typeof entry.score === 'number' &&
    typeof entry.rank === 'number' &&
    typeof entry.barColor === 'string' &&
    typeof entry.textColor === 'string' &&
    typeof entry.achievement === 'string' &&
    Object.hasOwn(vendorPresets, entry.vendor ?? '')
  )
}

function ranked(models: ModelEntry[]): ModelEntry[] {
  return models.map((item, index) => ({ ...item, rank: index + 1 }))
}

export default function ModelContributorsChart() {
  const confirm = useConfirm()
  const toast = useToast()
  const [models, saveModels, resetModels] = createStoredList('gm_model_contributors', defaultModels, isModelEntry)
  const [selectedId, setSelectedId] = createSignal(models()[0]!.id)
  const [form, setForm] = createSignal<ModelForm | null>(null)

  const selectedModel = createMemo(() => models().find(item => item.id === selectedId()) ?? models()[0]!)
  const isEditing = () => models().some(item => item.id === form()?.id)
  const patchForm = (patch: Partial<ModelForm>) => setForm(current => current && { ...current, ...patch })

  const moveSelected = (delta: -1 | 1) => {
    const next = [...models()]
    const index = next.findIndex(item => item.id === selectedId())
    const target = index + delta
    if (target < 0 || target >= next.length) return
    next.splice(target, 0, next.splice(index, 1)[0]!)
    saveModels(ranked(next))
  }

  const saveForm = () => {
    const draft = form()!
    const current = models().find(item => item.id === draft.id)
    const vendor = vendorPresets[draft.vendor]
    const barColor = current?.vendor === draft.vendor ? current.barColor : vendor.color
    const name = draft.name.trim()
    const entry: ModelEntry = {
      id: draft.id,
      rank: 0,
      name,
      line1: draft.line1.trim() || name,
      line2: draft.line2.trim(),
      vendor: draft.vendor,
      vendorName: vendor.label,
      score: Math.max(1, Math.min(maxScore, draft.score || 1)),
      barColor,
      textColor: current?.barColor === barColor ? current.textColor : contrastText(barColor),
      achievement: draft.achievement.trim() || '参与项目协作与专项支持。',
    }
    const next = models().filter(item => item.id !== draft.id)
    next.splice(Math.max(0, Math.min(next.length, Math.round(draft.rank || next.length + 1) - 1)), 0, entry)
    saveModels(ranked(next))
    setSelectedId(draft.id)
    setForm(null)
    toast('success', current ? `已更新模型「${name}」信息` : `已添加模型「${name}」`)
  }

  const deleteModel = async () => {
    const draft = form()!
    if (
      !(await confirm({
        title: '删除模型确认',
        message: `确定要从功勋榜删除模型「${draft.name}」吗？`,
        confirmLabel: '删除',
      }))
    ) {
      return
    }
    saveModels(ranked(models().filter(item => item.id !== draft.id)))
    setForm(null)
    toast('success', `已从功勋榜删除模型「${draft.name}」`)
  }

  const restoreDefaults = async () => {
    if (
      !(await confirm({
        title: '恢复默认模型功勋榜确认',
        message: '确定要将模型贡献榜单恢复为初始默认列表与排名吗？自定义增删与调整过的排序将被覆盖。',
        confirmLabel: '确认恢复默认',
      }))
    ) {
      return
    }
    resetModels()
    setSelectedId(defaultModels[0]!.id)
    toast('info', '已恢复默认模型功勋榜')
  }

  return (
    <Card class="p-6 border border-separator/60 bg-surface shadow-sm space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-separator pb-4">
        <div>
          <div class="flex items-center gap-2">
            <Trophy class="size-5 text-amber-500" />
            <h3 class="text-base font-bold text-foreground tracking-tight">项目构建参与者 (Model Contributors Hall)</h3>
            <Badge tone="accent" class="font-mono text-xs">
              {models().length} Models
            </Badge>
          </div>
          <p class="text-xs text-muted mt-1 leading-relaxed">
            本项目全链路逆向、双端协议适配、WinUI 3 启动中枢及 Web
            控制台的构建参与模型参与者，依贡献和使用排名（支持添加、编辑与自定义排名）。
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            class="gap-1.5"
            onClick={() =>
              setForm({
                id: `custom-${Date.now()}`,
                name: '',
                line1: '',
                line2: '',
                vendor: 'google',
                rank: models().length + 1,
                score: 10,
                achievement: '',
              })
            }
          >
            <Plus class="size-3.5" />
            添加模型
          </Button>
          <Button size="sm" variant="ghost" class="gap-1.5" onClick={() => void restoreDefaults()}>
            <RotateCcw class="size-3.5" />
            恢复默认
          </Button>
        </div>
      </div>

      <div class="p-4 rounded-xl border border-separator/60 bg-surface-secondary/30 transition-all">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 flex-wrap">
            <span
              class="inline-flex items-center justify-center size-6 rounded-md font-mono text-xs font-bold text-white shadow-xs"
              style={{ 'background-color': selectedModel().barColor }}
            >
              #{selectedModel().rank}
            </span>
            <span class="font-bold text-foreground text-sm font-sans tracking-tight">{selectedModel().name}</span>
            <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface border border-separator/60 text-xs text-foreground/80">
              <ProviderLogo
                model={selectedModel().name}
                provider={selectedModel().vendor}
                class="size-3.5 object-contain"
              />
              <span class="font-medium text-[11px]">{selectedModel().vendorName}</span>
            </div>
          </div>
          <div class="flex items-center gap-2 self-start sm:self-auto">
            <span class="text-xs text-muted font-sans">出力指数:</span>
            <span class="font-mono font-bold text-sm" style={{ color: selectedModel().barColor }}>
              {selectedModel().score}%
            </span>
            <IconButton
              label="排名上移"
              size="sm"
              disabled={selectedModel().rank === 1}
              onClick={() => moveSelected(-1)}
            >
              <ChevronLeft class="size-3.5" />
            </IconButton>
            <IconButton
              label="排名下移"
              size="sm"
              disabled={selectedModel().rank === models().length}
              onClick={() => moveSelected(1)}
            >
              <ChevronRight class="size-3.5" />
            </IconButton>
            <IconButton
              label={`编辑 ${selectedModel().name}`}
              size="sm"
              onClick={() => setForm({ ...selectedModel() })}
            >
              <Pencil class="size-3.5" />
            </IconButton>
          </div>
        </div>

        <div class="mt-2.5 flex items-start gap-1.5 text-xs text-muted leading-relaxed">
          <Info class="size-3.5 text-muted/70 shrink-0 mt-0.5" />
          <span>{selectedModel().achievement}</span>
        </div>
      </div>

      <div class="relative overflow-x-auto pb-4 pt-1">
        <div class="select-none py-2 pl-12 pr-6" style={{ 'min-width': `${models().length * 52}px` }}>
          <div class="relative h-[230px]">
            <div class="absolute inset-0 pointer-events-none flex flex-col justify-between pt-2 pb-0">
              <For each={[50, 40, 30, 20, 10]}>
                {mark => (
                  <div class="w-full flex items-center gap-2">
                    <span class="text-[10px] font-mono text-muted/50 w-5 text-right">{mark}</span>
                    <div class="flex-1 border-b border-dashed border-separator/35" />
                  </div>
                )}
              </For>
              <div class="w-full flex items-center gap-2">
                <span class="text-[10px] font-mono text-muted/50 w-5 text-right">0</span>
                <div class="flex-1 border-b border-separator/60" />
              </div>
            </div>

            <div class="relative h-full flex items-end justify-between pl-7">
              <For each={models()}>
                {item => {
                  const isSelected = () => selectedModel().id === item.id
                  return (
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      aria-pressed={isSelected() ? 'true' : 'false'}
                      aria-label={`${item.name}，出力指数 ${item.score}%`}
                      class="group relative flex flex-col items-center justify-end h-full w-[46px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-md"
                    >
                      <div
                        class={cn(
                          'w-[34px] rounded-t-md transition-all duration-[var(--duration-fast)] flex flex-col items-center justify-start pt-1.5',
                          isSelected()
                            ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface scale-[1.03] shadow-md z-10'
                            : 'hover:opacity-90 hover:scale-[1.02]',
                        )}
                        style={{
                          height: `${(item.score / maxScore) * 100}%`,
                          'background-color': item.barColor,
                        }}
                      >
                        <span
                          class="text-xs font-bold font-mono select-none drop-shadow-xs"
                          style={{ color: item.textColor }}
                        >
                          {item.score}
                        </span>
                      </div>
                    </button>
                  )
                }}
              </For>
            </div>
          </div>

          <div class="flex items-center justify-between pl-7 pt-2.5 pb-1">
            <For each={models()}>
              {item => {
                const isSelected = () => selectedModel().id === item.id
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    title={`${item.vendorName}: ${item.name}`}
                    aria-label={`选择 ${item.name}`}
                    class="w-[46px] flex items-center justify-center cursor-pointer transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-md"
                  >
                    <ProviderLogo
                      model={item.name}
                      provider={item.vendor}
                      class={cn(
                        'size-5 shrink-0 object-contain transition-all',
                        isSelected() ? 'scale-110 drop-shadow-xs' : 'opacity-85 hover:opacity-100',
                      )}
                    />
                  </button>
                )
              }}
            </For>
          </div>

          <div class="flex items-start justify-between pl-7 h-[130px] pt-1.5 overflow-visible">
            <For each={models()}>
              {item => {
                const isSelected = () => selectedModel().id === item.id
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    class="w-[46px] relative flex justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-md"
                  >
                    <div
                      class="absolute top-1 right-[23px] origin-top-right transition-transform"
                      style={{ transform: 'rotate(-50deg)' }}
                    >
                      <div class="text-right whitespace-nowrap leading-[1.25]">
                        <div
                          class={cn(
                            'text-[11px] font-semibold font-sans tracking-tight transition-colors',
                            isSelected()
                              ? 'text-accent font-bold underline decoration-accent/60 underline-offset-2'
                              : 'text-foreground/90 hover:text-foreground',
                          )}
                        >
                          {item.line1}
                        </div>
                        <Show when={item.line2}>
                          <div
                            class={cn(
                              'text-[10px] font-medium font-sans tracking-tight transition-colors',
                              isSelected() ? 'text-accent/90' : 'text-muted hover:text-muted-foreground',
                            )}
                          >
                            {item.line2}
                          </div>
                        </Show>
                      </div>
                    </div>
                  </button>
                )
              }}
            </For>
          </div>
        </div>
      </div>

      <Dialog
        open={form() !== null}
        onClose={() => setForm(null)}
        title={isEditing() ? '编辑模型' : '添加模型'}
        footer={
          <>
            <Show when={isEditing() && models().length > 1}>
              <Button size="sm" variant="ghost" class="mr-auto gap-1.5 text-danger" onClick={() => void deleteModel()}>
                <Trash2 class="size-3.5" />
                删除模型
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
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="厂商">
                  <Select
                    options={vendorOptions}
                    value={draft().vendor}
                    onValueChange={value => patchForm({ vendor: value as ContributorVendor })}
                  />
                </Field>
                <Field label="模型名称">
                  <Input
                    value={draft().name}
                    onInput={event => patchForm({ name: event.currentTarget.value })}
                    placeholder="例如：Gemini 3.8 Flash high"
                  />
                </Field>
                <Field label="图表首行（可选）">
                  <Input
                    value={draft().line1}
                    onInput={event => patchForm({ line1: event.currentTarget.value })}
                    placeholder={draft().name || '默认使用模型名称'}
                  />
                </Field>
                <Field label="图表次行（可选）">
                  <Input
                    value={draft().line2}
                    onInput={event => patchForm({ line2: event.currentTarget.value })}
                    placeholder="例如：Flash (high)"
                  />
                </Field>
                <Field label={`排名位次（1 ~ ${models().length + (isEditing() ? 0 : 1)}）`}>
                  <Input
                    type="number"
                    min={1}
                    max={models().length + (isEditing() ? 0 : 1)}
                    value={draft().rank}
                    onInput={event => patchForm({ rank: event.currentTarget.valueAsNumber })}
                  />
                </Field>
                <Field label={`出力指数（1 ~ ${maxScore}）`}>
                  <Input
                    type="number"
                    min={1}
                    max={maxScore}
                    value={draft().score}
                    onInput={event => patchForm({ score: event.currentTarget.valueAsNumber })}
                  />
                </Field>
              </div>
              <Field label="贡献说明">
                <TextArea
                  value={draft().achievement}
                  onInput={event => patchForm({ achievement: event.currentTarget.value })}
                  placeholder="简述该模型在项目中的贡献"
                />
              </Field>
            </div>
          )}
        </Show>
      </Dialog>
    </Card>
  )
}
