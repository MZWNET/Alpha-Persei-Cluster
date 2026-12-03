import type { GachaModelRange, GachaModelSettings } from '../../api/gacha'
import type { NumberFieldSpec } from './modelFit'
import { For, Show, createEffect, createSignal } from 'solid-js'
import { fetchGachaModel, fetchGachaModelRange, saveGachaModel } from '../../api/gacha'
import { useToast } from '../../components/feedback/Toast'
import { Section } from '../../components/layout/Section'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/classes'
import { modelLabels } from './catalog'
import {
  feedbackBiasSpec,
  feedbackStrengthSpec,
  fittedTargetOf,
  finiteField,
  legacyBaseSpec,
  mainBaseSpec,
  mainMarginSpec,
  mainRangeValid,
  mainTargetSpec,
  assertMainBase,
  rangeHasWindow,
  rangeKeyOf,
  targetFits,
  usesMainTable,
} from './modelFit'

const rangeDebounceMs = 180

interface RangeResult {
  key: string
  range?: GachaModelRange
}

export function DrawModelPanel(props: {
  save: string
  isOnline: boolean
  onApplied: (settings: GachaModelSettings | null) => void
}) {
  const toast = useToast()
  const [draft, setDraft] = createSignal<GachaModelSettings | null>(null)
  const [applied, setApplied] = createSignal<GachaModelSettings | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [loadError, setLoadError] = createSignal('')
  const [rangeResult, setRangeResult] = createSignal<RangeResult | null>(null)

  const base = () => draft()?.main_base
  const anchorLegacy = () => draft()?.anchor_legacy ?? false
  const currentRange = () => {
    const result = rangeResult()
    return result?.key === rangeKeyOf(base(), anchorLegacy()) ? result : null
  }

  // 选档切换时清空面板状态，对齐旧版按存档重建的语义
  createEffect(
    () => props.save,
    (_save, prev) => {
      if (prev === undefined) return
      setDraft(null)
      setApplied(null)
      setLoadError('')
      setRangeResult(null)
    },
  )

  createEffect(
    () => props.isOnline,
    isOnline => {
      if (!isOnline) return
      const controller = new AbortController()
      fetchGachaModel(controller.signal)
        .then(({ data }) => {
          if (!controller.signal.aborted && data) {
            setDraft(data)
            setApplied(data)
            props.onApplied(data)
          }
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) {
            setLoadError(error.message)
          }
        })
      return () => controller.abort()
    },
  )

  createEffect(
    () => [props.isOnline, usesMainTable(draft()), base(), anchorLegacy()] as const,
    ([isOnline, usesTable, currentBase, currentAnchor]) => {
      if (!isOnline || !usesTable || !mainRangeValid(currentBase)) return
      const controller = new AbortController()
      const timer = window.setTimeout(() => {
        const key = rangeKeyOf(currentBase, currentAnchor)
        fetchGachaModelRange(assertMainBase(currentBase), currentAnchor, controller.signal)
          .then(({ data }) => {
            if (!controller.signal.aborted) setRangeResult({ key, range: data })
          })
          .catch(() => {
            if (!controller.signal.aborted) setRangeResult({ key })
          })
      }, rangeDebounceMs)
      return () => {
        window.clearTimeout(timer)
        controller.abort()
      }
    },
  )

  const save = async () => {
    const current = draft()
    if (!current) return
    setBusy(true)
    try {
      const { data, msg } = await saveGachaModel(current)
      if (data) {
        setDraft(data)
        setApplied(data)
        props.onApplied(data)
        toast('success', msg || '抽卡模型配置已保存')
      }
    } catch (error) {
      toast('danger', error instanceof Error ? error.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  const numberInput = (spec: NumberFieldSpec) => (
    <label class="flex flex-col gap-1 text-sm">
      <span>{spec.label}</span>
      <input
        type="number"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        required
        class="rounded-xl border border-separator bg-surface px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        value={draft() && Number.isFinite(draft()![spec.field]) ? finiteField(draft()![spec.field]) : ''}
        onChange={event => {
          const value = event.currentTarget.valueAsNumber
          setDraft(prev => (prev ? { ...prev, [spec.field]: value } : prev))
        }}
      />
    </label>
  )

  return (
    <Section title="抽卡模型" description="设置应用于当前存档，从下一笔抽卡生效。">
      <Card class="p-4">
        <Show
          when={draft() !== null && props.isOnline}
          fallback={
            <Show
              when={!props.isOnline}
              fallback={
                <Show when={loadError()} fallback={<p class="text-sm text-muted">正在读取模型配置…</p>}>
                  <p role="alert" class="text-sm text-danger">
                    {loadError()}
                  </p>
                </Show>
              }
            >
              <p class="text-sm text-muted">连接服务后可调整抽卡模型。</p>
            </Show>
          }
        >
          <form
            class="space-y-4"
            onSubmit={event => {
              event.preventDefault()
              void save()
            }}
          >
            <fieldset disabled={busy()} class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label class="flex flex-col gap-1 text-sm">
                <span>模型</span>
                <select
                  class="rounded-xl border border-separator bg-surface px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                  value={draft()!.mode}
                  onChange={event => {
                    const mode = Number(event.currentTarget.value) as GachaModelSettings['mode']
                    setDraft({ ...draft()!, mode })
                  }}
                >
                  <For each={modelLabels}>{(label, index) => <option value={index()}>{label}</option>}</For>
                </select>
              </label>
              <Show
                when={draft()!.mode < 2}
                fallback={
                  <>
                    {numberInput(mainBaseSpec)}
                    {numberInput(mainTargetSpec)}
                    {numberInput(mainMarginSpec)}
                    <label class="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={draft()!.anchor_legacy}
                        onChange={event => setDraft({ ...draft()!, anchor_legacy: event.currentTarget.checked })}
                      />
                      90 池出金即 UP
                    </label>
                  </>
                }
              >
                {numberInput(legacyBaseSpec)}
              </Show>
              <Show when={draft()!.mode === 3}>
                {numberInput(feedbackStrengthSpec)}
                {numberInput(feedbackBiasSpec)}
              </Show>
            </fieldset>
            <Show when={usesMainTable(draft())}>
              <p
                role="status"
                class={cn(
                  'text-xs text-muted',
                  currentRange()?.range && !targetFits(fittedTargetOf(draft()), currentRange()?.range) && 'text-danger',
                )}
              >
                综合目标与补正相加后，须落在 70 池与当前 90 池规则的共同可达范围。
                <Show when={currentRange()?.range && rangeHasWindow(currentRange()!.range)}>
                  <>
                    当前范围约{' '}
                    <strong>
                      {currentRange()!.range!.minimum.toFixed(4)}%～{currentRange()!.range!.maximum.toFixed(4)}%
                    </strong>
                    。
                  </>
                  <Show when={Number.isFinite(fittedTargetOf(draft()))}>
                    <> 拟合值 {fittedTargetOf(draft()).toFixed(3)}%。</>
                  </Show>
                  <Show when={!targetFits(fittedTargetOf(draft()), currentRange()?.range)}>
                    {' '}
                    请调整输入至可达范围。
                  </Show>
                </Show>
                <Show
                  when={
                    currentRange()?.range &&
                    (currentRange()!.range!.minimum >= 100 ||
                      currentRange()!.range!.minimum > currentRange()!.range!.maximum)
                  }
                >
                  {' '}
                  当前基础率下没有可用的综合目标，请调低基础率。
                </Show>
                <Show when={!currentRange()?.range && currentRange()}> 暂时无法读取范围，保存时由服务端校验。</Show>
              </p>
            </Show>
            <Show when={draft()!.mode === 3}>
              <p class="text-xs text-muted">
                默认配置用离线校准参数，目标为 2.40%。自定义主表时，反馈直接叠加在新表上，实际出率会变化。偏置 +100
                时每抽出金。
              </p>
            </Show>
            <div class="flex flex-wrap items-center gap-3">
              <Show when={applied() && JSON.stringify(draft()) !== JSON.stringify(applied())}>
                <Button size="sm" variant="ghost" disabled={busy()} onClick={() => setDraft(applied())}>
                  还原
                </Button>
              </Show>
              <Button
                type="submit"
                size="sm"
                disabled={busy() || JSON.stringify(draft()) === JSON.stringify(applied())}
              >
                {busy() ? '保存中' : '应用并保存'}
              </Button>
              <Show when={applied()}>
                <span class="text-xs text-muted">当前生效 {modelLabels[applied()!.mode]}</span>
              </Show>
            </div>
          </form>
        </Show>
      </Card>
    </Section>
  )
}
