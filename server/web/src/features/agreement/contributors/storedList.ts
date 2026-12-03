import { createSignal } from 'solid-js'

// 只有用户编辑后才写入，未编辑时始终跟随代码内置的默认名录
export function createStoredList<T>(key: string, defaults: T[], isEntry: (value: unknown) => value is T) {
  const read = (): T[] => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) || 'null')
      const entries = Array.isArray(parsed) ? parsed.filter(isEntry) : []
      return entries.length ? entries : defaults
    } catch {
      return defaults
    }
  }
  const [list, setList] = createSignal(read())
  const save = (next: T[]) => {
    setList(next)
    localStorage.setItem(key, JSON.stringify(next))
  }
  const reset = () => {
    localStorage.removeItem(key)
    setList(defaults)
  }
  return [list, save, reset] as const
}
