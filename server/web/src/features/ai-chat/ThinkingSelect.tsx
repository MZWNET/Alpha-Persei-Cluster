import { Select } from '../../components/ui/Field'

export function ThinkingSelect(props: {
  value: boolean | null
  onChange: (value: boolean | null) => void
  defaultLabel: string
  enabledLabel?: string
  disabledLabel?: string
  disabled?: boolean
  class?: string
}) {
  return (
    <Select
      class={props.class ?? ''}
      disabled={props.disabled ?? false}
      value={props.value === null ? 'default' : String(props.value)}
      options={[
        { value: 'default', label: props.defaultLabel },
        { value: 'true', label: props.enabledLabel ?? '开启' },
        { value: 'false', label: props.disabledLabel ?? '关闭' },
      ]}
      onValueChange={value => props.onChange(value === 'default' ? null : value === 'true')}
    />
  )
}
