import type { PaySwitchData } from '../../api/settings'
import { createSignal, onSettled, Show } from 'solid-js'
import { fetchPaySwitch, setPaySwitch } from '../../api/settings'
import { Switch } from '../../components/ui/Checkbox'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'

function isIosBrowser() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

export function PayControl() {
  const server = useServer()
  const [data, setData] = createSignal<PaySwitchData | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const eligible = () => server.resVersionInfo()?.current_version === '229'

  onSettled(() => {
    let active = true
    const load = () => {
      if (!eligible()) return
      fetchPaySwitch()
        .then(({ data }) => {
          if (active) setData(data)
        })
        .catch((cause: unknown) => {
          if (active) setError(errorMessage(cause))
        })
    }
    load()
    return () => {
      active = false
    }
  })

  const update = async (enabled: boolean) => {
    setBusy(true)
    setError('')
    try {
      setData((await setPaySwitch(enabled)).data)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Show when={eligible() && (isIosBrowser() || data()?.client_platform === 'ios')}>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-sm font-medium">开放游戏内直购</p>
          <p class="text-xs text-muted">iOS 229 · 即时生效</p>
        </div>
        <Switch
          label="开放游戏内直购"
          checked={!!data()?.ios_pay_enabled}
          disabled={busy() || !data()}
          onCheckedChange={enabled => void update(enabled)}
        />
        <Show when={error()}>
          <p class="basis-full text-xs text-danger" role="alert">
            {error()}
          </p>
        </Show>
      </div>
    </Show>
  )
}
