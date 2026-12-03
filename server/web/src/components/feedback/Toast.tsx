import type { JSX } from '@solidjs/web'
import { createContext, createSignal, For, onSettled, useContext } from 'solid-js'
import { Alert } from '../ui/Alert'

type ToastTone = 'success' | 'warning' | 'danger' | 'info'
interface Toast {
  id: number
  tone: ToastTone
  text: string
}
const ToastContext = createContext<(tone: ToastTone, text: string) => void>()
export function ToastProvider(props: { children: JSX.Element }) {
  const [messages, setMessages] = createSignal<Toast[]>([])
  const timers = new Set<number>()
  let nextId = 0
  const show = (tone: ToastTone, text: string) => {
    const id = ++nextId
    setMessages(current => [...current, { id, tone, text }])
    const timer = window.setTimeout(() => {
      timers.delete(timer)
      setMessages(current => current.filter(message => message.id !== id))
    }, 3500)
    timers.add(timer)
  }
  onSettled(() => () => {
    for (const timer of timers) window.clearTimeout(timer)
  })
  return (
    <ToastContext value={show}>
      {props.children}
      <div
        role="region"
        aria-label="通知"
        aria-live="polite"
        class="pointer-events-none fixed inset-x-4 top-4 z-50 space-y-2 sm:inset-x-auto sm:right-6 sm:w-96"
      >
        <For each={messages()}>
          {message => (
            <Alert
              tone={message.tone === 'info' ? 'accent' : message.tone}
              class="border border-separator bg-surface shadow-xl"
            >
              {message.text}
            </Alert>
          )}
        </For>
      </div>
    </ToastContext>
  )
}
export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used within ToastProvider')
  return context
}
