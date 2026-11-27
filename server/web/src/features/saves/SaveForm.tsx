import type { SaveCatalog, SaveOptions } from '../../api/saves'
import { For, Show } from 'solid-js'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { Field, Input, Select } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { SAVE_NAME_MAX_CHARS, UID_MAX_DIGITS, acceptUidInput, saveNameLength } from '../../lib/saveForm'

const checkboxKeys = [
  'skip_intro',
  'skip_feature_guides',
  'noob_tasks_ready',
  'support_mail',
] as const satisfies readonly ('skip_intro' | 'skip_feature_guides' | 'noob_tasks_ready' | 'support_mail')[]

const checkboxLabels: Record<(typeof checkboxKeys)[number], string> = {
  skip_intro: '跳过501首次剧情',
  skip_feature_guides: '跳过功能引导',
  noob_tasks_ready: '新手任务待领奖',
  support_mail: '发放助力邮件',
}

export function SaveForm(props: {
  presets: SaveCatalog['presets']
  preset: string
  options: SaveOptions
  name: string
  customEditing: boolean
  formError: string
  busy: boolean
  onPresetChange: (key: string) => void
  onNameChange: (value: string) => void
  onOptionsChange: (patch: Partial<SaveOptions>) => void
  onSubmitPreview: () => void
  onSubmitCreate: () => void
  class?: string
}) {
  const onUidInput = (value: string) => {
    if (acceptUidInput(value)) props.onOptionsChange({ uid: value || null })
  }

  return (
    <div class={cn('space-y-4', props.class)}>
      <div class="grid gap-4 md:grid-cols-2">
        <Field
          label="预设方案"
          description={
            props.customEditing
              ? '自定义编辑中，保留当前配置；选择其他方案可恢复预设。'
              : '选择方案会更新下方控件；也可选择自定义，保留当前搭配自由编辑。'
          }
        >
          <Select
            options={[
              ...props.presets.map(preset => ({ value: preset.key, label: preset.title })),
              { value: 'custom', label: '自定义' },
            ]}
            value={props.preset}
            disabled={props.busy}
            onValueChange={props.onPresetChange}
          />
        </Field>
        <Field
          label="存档名称"
          description={`${saveNameLength(props.name)}/${SAVE_NAME_MAX_CHARS}字符，不含自动添加的.db后缀`}
        >
          <Input
            value={props.name}
            maxlength={(SAVE_NAME_MAX_CHARS + 3) * 2}
            placeholder="留空自动命名：新存档_01"
            disabled={props.busy}
            onInput={event => props.onNameChange(event.currentTarget.value)}
          />
        </Field>
        <Field label="UID" description={`最多${UID_MAX_DIGITS}位正整数，不能以0开头`}>
          <Input
            value={props.options.uid || ''}
            inputmode="numeric"
            maxlength={UID_MAX_DIGITS}
            autocomplete="off"
            spellcheck={false}
            placeholder="留空自动生成；创建后固定"
            disabled={props.busy}
            onInput={event => onUidInput(event.currentTarget.value)}
            onPaste={event => {
              const input = event.currentTarget
              const text = event.clipboardData?.getData('text') ?? ''
              const candidate =
                input.value.slice(0, input.selectionStart ?? 0) +
                text +
                input.value.slice(input.selectionEnd ?? input.value.length)
              if (!acceptUidInput(candidate)) event.preventDefault()
            }}
          />
        </Field>
        <Field label="初始等级">
          <Input
            type="number"
            min={1}
            max={100}
            step={1}
            value={props.options.level}
            disabled={props.busy}
            onInput={event => {
              const next = Number(event.currentTarget.value)
              if (Number.isInteger(next)) props.onOptionsChange({ level: next })
            }}
          />
        </Field>
        <Field label="初始昵称" description={props.customEditing ? '可先填写，跳过501时使用' : '保留501：在剧情中取名'}>
          <Input
            value={props.options.nick || ''}
            maxlength={16}
            placeholder={
              props.options.skip_intro
                ? '留空为管理员'
                : props.customEditing
                  ? '可先填写，跳过501时使用'
                  : '保留501：在剧情中取名'
            }
            disabled={props.busy || (!props.customEditing && !props.options.skip_intro)}
            onInput={event => props.onOptionsChange({ nick: event.currentTarget.value || null })}
          />
        </Field>
        <Field
          label="主线预通关"
          description={
            props.options.skip_intro
              ? ''
              : props.customEditing
                ? '预通关包含序章，生成前须同时勾选跳过501。'
                : '开启“跳过501首次剧情”后可设置预通关。'
          }
        >
          <Select
            options={[
              { value: 'none', label: '不预通关' },
              ...[0, 1, 2, 3, 4, 5].map(n => ({ value: String(n), label: n ? `至第${n}章` : '序章' })),
            ]}
            value={props.options.clear_through === null ? 'none' : String(props.options.clear_through)}
            disabled={props.busy || (!props.customEditing && !props.options.skip_intro)}
            onValueChange={key => props.onOptionsChange({ clear_through: key === 'none' ? null : Number(key) })}
          />
        </Field>
      </div>
      <div class="flex flex-wrap gap-5 text-sm">
        <For each={checkboxKeys}>
          {key => (
            <label class="flex items-center gap-2">
              <Checkbox
                checked={props.options[key]}
                disabled={props.busy}
                label={checkboxLabels[key]}
                onCheckedChange={checked => props.onOptionsChange({ [key]: checked })}
              />
              <span>{checkboxLabels[key]}</span>
            </label>
          )}
        </For>
      </div>
      <p class="text-xs text-muted">
        等级自动匹配经验；主线预通关补首通奖励，直接入存档。API 密钥和聊天记录不复制到新档。
      </p>
      <Show when={props.formError}>
        <p role="alert" class="text-sm text-danger">
          {props.formError}
        </p>
      </Show>
      <div class="flex gap-3">
        <Button disabled={props.busy || !!props.formError} onClick={() => props.onSubmitPreview()}>
          预览配置
        </Button>
        <Button disabled={props.busy || !!props.formError} onClick={() => props.onSubmitCreate()}>
          {props.busy ? '处理中…' : '创建存档'}
        </Button>
      </div>
    </div>
  )
}
