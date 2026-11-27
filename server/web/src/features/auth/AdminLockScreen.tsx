import { CircleAlert, Clock, Eye, EyeOff, Key, Lock, Moon, ShieldCheck, Sun } from '@lucide/solid'
import { createEffect, createSignal, onSettled, Show } from 'solid-js'
import { IconBadge } from '../../components/layout/IconBadge'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'
import { useTheme } from '../../state/theme'

export default function AdminLockScreen() {
  const { loginAdmin } = useServer()
  const { resolved, setMode } = useTheme()
  const [password, setPassword] = createSignal('')
  const [showPassword, setShowPassword] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  const [errorMsg, setErrorMsg] = createSignal('')
  const [cooldownSeconds, setCooldownSeconds] = createSignal(0)
  let inputRef: HTMLInputElement | undefined

  onSettled(() => inputRef?.focus())

  createEffect(
    () => cooldownSeconds() > 0,
    active => {
      if (!active) return
      const timer = window.setInterval(() => {
        setCooldownSeconds(previous => {
          if (previous <= 1) {
            setErrorMsg('')
            return 0
          }
          return previous - 1
        })
      }, 1000)
      return () => window.clearInterval(timer)
    },
  )

  const handleUnlock = (event?: Event) => {
    event?.preventDefault()
    if (!password() || loading() || cooldownSeconds() > 0) return

    setLoading(true)
    setErrorMsg('')
    void loginAdmin(password())
      .then(res => {
        if (res.ok) return
        if (res.retryAfter) {
          setCooldownSeconds(res.retryAfter)
          setErrorMsg(`验证失败过于频繁，已触发防暴力破解保护。请等待 ${res.retryAfter} 秒后再试。`)
        } else if (res.error === 'invalid_password') {
          setErrorMsg('管理员密码错误，请核对后重试。')
        } else if (res.error === 'origin_rejected' || res.error === 'admin_https_origin_required') {
          setErrorMsg('请求来源 (Origin/HTTPS) 与服务器配置不匹配，请通过合法的 HTTPS 域名访问。')
        } else if (res.error === 'auth_configuration_invalid') {
          setErrorMsg('服务端认证凭据配置异常或损坏，请联系运维人员检查。')
        } else {
          setErrorMsg(res.error || '登录验证失败，请稍后重试。')
        }
      })
      .catch((error: unknown) => setErrorMsg(errorMessage(error, '网络连接失败，请检查服务是否正常启动。')))
      .finally(() => setLoading(false))
  }

  return (
    <div class="relative flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 py-8 text-foreground select-none">
      <div class="absolute top-5 right-5">
        <IconButton
          label={resolved() === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
          size="sm"
          onClick={() => setMode(resolved() === 'dark' ? 'light' : 'dark')}
        >
          <Show when={resolved() === 'dark'} fallback={<Moon class="size-4" />}>
            <Sun class="size-4" />
          </Show>
        </IconButton>
      </div>

      <div class="relative w-full max-w-[420px]">
        <div class="absolute -top-px inset-x-8 h-1 rounded-t-full bg-accent opacity-80" />

        <Card class="rounded-3xl border border-separator/80 bg-surface/90 p-8 shadow-2xl backdrop-blur-xl">
          <div class="flex flex-col items-center space-y-3 text-center">
            <div class="relative">
              <IconBadge icon={ShieldCheck} tone="accent" size="md" class="size-14 rounded-2xl shadow-sm" />
              <div class="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full border border-separator bg-surface text-accent shadow-xs">
                <Lock class="size-3" strokeWidth={2.5} />
              </div>
            </div>

            <div class="space-y-1">
              <h1 class="text-xl font-semibold tracking-tight text-foreground">深空之眼 · GM 控制台</h1>
              <p class="text-xs text-muted">公网安全凭据验证 · WinUI 3 极简锁屏</p>
            </div>

            <Badge tone="accent" class="px-2 font-mono text-[11px]">
              SESSION SHIELD ACTIVE
            </Badge>
          </div>

          <form onSubmit={handleUnlock} class="mt-6 space-y-4">
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-foreground/80">控制台管理密码</span>
                <span class="text-[11px] text-muted">至少 12 位</span>
              </div>
              <div class="relative flex items-center">
                <Input
                  ref={inputRef}
                  type={showPassword() ? 'text' : 'password'}
                  value={password()}
                  onInput={event => setPassword(event.currentTarget.value)}
                  placeholder="请输入管理员密码..."
                  class="pr-10 font-mono text-sm"
                  autocomplete="current-password"
                  disabled={loading() || cooldownSeconds() > 0}
                />
                <IconButton
                  label={showPassword() ? '隐藏密码' : '显示密码'}
                  size="sm"
                  class="absolute right-1"
                  onClick={() => setShowPassword(!showPassword())}
                >
                  <Show when={showPassword()} fallback={<Eye class="size-3.5" />}>
                    <EyeOff class="size-3.5" />
                  </Show>
                </IconButton>
              </div>
            </div>

            <Show when={errorMsg()}>
              <div
                role="alert"
                class={cn(
                  'flex items-start gap-2.5 rounded-2xl p-3 text-xs leading-5',
                  cooldownSeconds() > 0
                    ? 'border border-warning/20 bg-warning-soft text-warning-soft-foreground'
                    : 'border border-danger/20 bg-danger-soft text-danger-soft-foreground',
                )}
              >
                <Show when={cooldownSeconds() > 0} fallback={<CircleAlert class="mt-0.5 size-4 shrink-0" />}>
                  <Clock class="mt-0.5 size-4 shrink-0" />
                </Show>
                <div class="flex-1 font-medium">{errorMsg()}</div>
              </div>
            </Show>

            <Button
              variant="primary"
              type="submit"
              class="h-10 w-full rounded-2xl font-medium tracking-wide shadow-sm"
              disabled={!password().trim() || loading() || cooldownSeconds() > 0}
            >
              <Show when={!loading()} fallback="正在验证安全凭据…">
                <Show when={cooldownSeconds() <= 0} fallback={`防爆破保护中 (${cooldownSeconds()}s)`}>
                  <span class="flex items-center justify-center gap-1.5">
                    <Key class="size-4" />
                    解锁控制台
                  </span>
                </Show>
              </Show>
            </Button>
          </form>

          <div class="mt-6 space-y-1 border-t border-separator pt-4 text-center">
            <p class="text-[11px] leading-relaxed text-muted">
              受 PBKDF2-SHA256 (600,000轮) 强安全摘要与会话 Cookie 保护
            </p>
            <p class="text-[10px] text-muted/70">防止公网扫描与 API Key 泄露 · 敏感资产隔离</p>
          </div>
        </Card>
      </div>
    </div>
  )
}
