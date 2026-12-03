import type { JSX } from '@solidjs/web'
import { createContext, createSignal, useContext } from 'solid-js'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'

interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
}
const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>()
export function ConfirmProvider(props: { children: JSX.Element }) {
  const [pending, setPending] = createSignal<{ options: ConfirmOptions; resolve: (value: boolean) => void } | null>(
    null,
  )
  const confirm = async (value: ConfirmOptions) =>
    new Promise<boolean>(done => {
      setPending({ options: value, resolve: done })
    })
  const settle = (value: boolean) => {
    const request = pending()
    setPending(null)
    request?.resolve(value)
  }
  return (
    <ConfirmContext value={confirm}>
      {props.children}
      <Dialog
        open={pending() !== null}
        onClose={() => settle(false)}
        title={pending()?.options.title ?? ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => settle(false)}>
              取消
            </Button>
            <Button variant="danger" onClick={() => settle(true)}>
              {pending()?.options.confirmLabel || '确认'}
            </Button>
          </>
        }
      >
        <p class="whitespace-pre-line text-sm text-muted">{pending()?.options.message}</p>
      </Dialog>
    </ConfirmContext>
  )
}
export function useConfirm() {
  const context = useContext(ConfirmContext)
  if (!context) throw new Error('useConfirm must be used within ConfirmProvider')
  return context
}
