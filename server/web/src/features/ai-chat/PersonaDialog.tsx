import type { CharacterItem } from '../../api/aiChat'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Field, Input, TextArea } from '../../components/ui/Field'

export function PersonaDialog(props: {
  open: boolean
  char: CharacterItem | null
  editName: string
  editSign: string
  editLocation: string
  editGreetingMsg: string
  editSystemPrompt: string
  onNameInput: (value: string) => void
  onSignInput: (value: string) => void
  onLocationInput: (value: string) => void
  onGreetingInput: (value: string) => void
  onSystemPromptInput: (value: string) => void
  onClose: () => void
  onSave: () => void
}) {
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      size="md"
      title={`修正者「${props.editName}」人设与 Prompt 调优`}
      footer={
        <>
          <Button size="sm" variant="ghost" class="rounded-xl text-xs" onClick={props.onClose}>
            取消
          </Button>
          <Button size="sm" class="rounded-xl text-xs" onClick={props.onSave}>
            保存人设
          </Button>
        </>
      }
    >
      <div class="space-y-4">
        <Field label="修正者称号与姓名">
          <Input
            value={props.editName}
            placeholder="如：早樱·大国主"
            class="rounded-xl text-xs"
            onInput={e => props.onNameInput(e.currentTarget.value)}
          />
        </Field>

        <div class="grid grid-cols-2 gap-3">
          <Field label="IP 属地 / 所属原质区">
            <Input
              value={props.editLocation}
              placeholder="如：笹波 / 欧林匹斯"
              class="rounded-xl text-xs"
              onInput={e => props.onLocationInput(e.currentTarget.value)}
            />
          </Field>
          <Field label="个性签名">
            <Input
              value={props.editSign}
              placeholder="个性签名..."
              class="rounded-xl text-xs"
              onInput={e => props.onSignInput(e.currentTarget.value)}
            />
          </Field>
        </div>

        <Field label="首次见面默认问候语">
          <Input
            value={props.editGreetingMsg}
            placeholder="首次聊天或清空会话后的默认第一句问候..."
            class="rounded-xl text-xs"
            onInput={e => props.onGreetingInput(e.currentTarget.value)}
          />
        </Field>

        <div class="space-y-1">
          <span class="text-xs font-medium text-foreground">核心人设 System Prompt</span>
          <TextArea
            rows={5}
            value={props.editSystemPrompt}
            placeholder="详细描述修正者的外貌、性格特征、说话口吻、对待管理员的态度..."
            class="rounded-2xl leading-relaxed"
            onInput={e => props.onSystemPromptInput(e.currentTarget.value)}
          />
          <p class="text-[10px] text-muted">
            定义该修正者的专属 Prompt，将与全局 System Prefix 组合后注入大模型生成上下文。
          </p>
        </div>
      </div>
    </Dialog>
  )
}
