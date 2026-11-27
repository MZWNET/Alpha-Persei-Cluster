import { Section } from '../../components/layout/Section'
import { Card } from '../../components/ui/Card'
import { Field, Input, TextArea } from '../../components/ui/Field'
import { AttachmentPicker } from './AttachmentPicker'

export function Composer(props: {
  sender: string
  title: string
  body: string
  senderError: string
  titleError: string
  bodyError: string
  onSenderInput: (value: string) => void
  onTitleInput: (value: string) => void
  onBodyInput: (value: string) => void
  onAddAttachment: (item: {
    id: number
    name: string
    rare: number
    icon_file: string
    quality_frame: string
    count: number
  }) => void
  onForbidden: (message: string) => void
}) {
  return (
    <Section
      title="邮件公文编辑"
      description="发件人、标题与正文严格限制输入中英文、数字及日常标点"
      class="flex flex-col"
    >
      <Card class="flex flex-col p-5">
        <div class="flex flex-col gap-4">
          <Field
            label="发件人（Sender）"
            description="客户端公文抬头显示，支持自定义机构或部门"
            error={props.senderError}
          >
            <Input
              value={props.sender}
              placeholder="请输入发件人（例如：隐科组总务部）"
              onInput={e => props.onSenderInput(e.currentTarget.value)}
            />
          </Field>

          <Field label="邮件标题" description="建议不超过 30 个汉字，过长可能在客户端折行" error={props.titleError}>
            <Input
              value={props.title}
              placeholder="请输入邮件标题"
              onInput={e => props.onTitleInput(e.currentTarget.value)}
            />
          </Field>

          <Field
            label="正文内容"
            description="仅限中英文、数字、常用标点与换行，严禁脚本与特殊字符"
            error={props.bodyError}
          >
            <TextArea
              value={props.body}
              rows={3}
              placeholder="请输入正文内容"
              onInput={e => props.onBodyInput(e.currentTarget.value)}
            />
          </Field>

          <div class="my-0.5 h-px w-full bg-separator/60" />

          <AttachmentPicker onAdd={props.onAddAttachment} onForbidden={props.onForbidden} />
        </div>
      </Card>
    </Section>
  )
}
