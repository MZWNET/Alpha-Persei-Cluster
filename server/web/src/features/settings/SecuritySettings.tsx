import type { ShowSettingsToast } from './SettingsPanel'
import { KeyRound, Lock } from '@lucide/solid'
import { createSignal, onSettled } from 'solid-js'
import { changeAdminPassword } from '../../api/auth'
import { Button } from '../../components/ui/Button'
import { Field, Input } from '../../components/ui/Field'
import { errorMessage } from '../../lib/errors'

const reloadDelayMs = 1200

export function SecuritySettings(props: { showToast: ShowSettingsToast }) {
  const [currentPassword, setCurrentPassword] = createSignal('')
  const [newPassword, setNewPassword] = createSignal('')
  const [confirmPassword, setConfirmPassword] = createSignal('')
  const [passwordBusy, setPasswordBusy] = createSignal(false)
  let reloadTimer: number | undefined

  onSettled(() => () => window.clearTimeout(reloadTimer))

  const updatePassword = async () => {
    const current = currentPassword()
    const next = newPassword()
    if (!current || !next || !confirmPassword()) {
      props.showToast('warning', '请填写完整密码信息')
      return
    }
    if (next.length < 12) {
      props.showToast('warning', '新密码长度至少需要 12 位（防爆破安全铁律）')
      return
    }
    if (next !== confirmPassword()) {
      props.showToast('warning', '两次输入的新密码不一致')
      return
    }

    setPasswordBusy(true)
    try {
      const result = await changeAdminPassword(current, next)
      if (result.ok) {
        props.showToast('success', '密码修改成功！所有现有会话已注销，请使用新密码重新登录。')
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        reloadTimer = window.setTimeout(() => window.location.reload(), reloadDelayMs)
      } else if (result.error === 'invalid_password') {
        props.showToast('danger', '当前管理密码不正确')
      } else if (result.retryAfter) {
        props.showToast('warning', `操作过于频繁，请等待 ${result.retryAfter} 秒后再试`)
      } else {
        props.showToast('danger', result.error || '密码修改失败')
      }
    } catch (cause) {
      props.showToast('danger', errorMessage(cause, '网络请求异常'))
    } finally {
      setPasswordBusy(false)
    }
  }

  return (
    <div class="space-y-3 rounded-xl border border-separator/80 bg-surface-secondary/25 p-3.5">
      <div class="flex items-center gap-1.5 text-xs font-semibold">
        <Lock class="size-3.5 text-accent" />
        <span>公网安全与管理口令 (PBKDF2-SHA256)</span>
      </div>
      <div class="text-[11px] leading-relaxed text-muted">
        修改控制台管理密码将原子替换服务器凭据并立即注销全部已有会话。新密码至少 12 个字符。
      </div>

      <div class="space-y-2">
        <Field label="当前密码">
          <Input
            type="password"
            value={currentPassword()}
            disabled={passwordBusy()}
            onInput={event => setCurrentPassword(event.currentTarget.value)}
            placeholder="请输入当前管理密码"
          />
        </Field>

        <div class="grid gap-2 sm:grid-cols-2">
          <Field label="新密码 (≥12位)">
            <Input
              type="password"
              value={newPassword()}
              disabled={passwordBusy()}
              onInput={event => setNewPassword(event.currentTarget.value)}
              placeholder="新密码"
            />
          </Field>
          <Field label="确认新密码">
            <Input
              type="password"
              value={confirmPassword()}
              disabled={passwordBusy()}
              onInput={event => setConfirmPassword(event.currentTarget.value)}
              placeholder="确认新密码"
            />
          </Field>
        </div>

        <Button
          size="sm"
          variant="secondary"
          class="mt-1 w-full gap-1.5"
          disabled={passwordBusy() || !currentPassword() || !newPassword() || !confirmPassword()}
          onClick={() => void updatePassword()}
        >
          <KeyRound class="size-3.5" />
          {passwordBusy() ? '正在更新密码…' : '更新管理密码'}
        </Button>
      </div>
    </div>
  )
}
