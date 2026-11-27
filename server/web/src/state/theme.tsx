import type { JSX } from '@solidjs/web'
import { createContext, createEffect, createMemo, createSignal, onSettled, useContext } from 'solid-js'

export type ThemeMode = 'light' | 'dark' | 'system'

interface ThemeContextValue {
  mode: () => ThemeMode
  resolved: () => 'light' | 'dark'
  setMode: (mode: ThemeMode) => void
}

const ThemeContext = createContext<ThemeContextValue>()
const colorSchemeQuery = '(prefers-color-scheme: dark)'

function initialThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  const searchValue = new URLSearchParams(window.location.search).get('theme')
  const hashValue = window.location.hash.includes('theme=dark') ? 'dark' : null
  const value = searchValue || hashValue
  return value === 'dark' || value === 'light' || value === 'system' ? value : 'light'
}

export function ThemeProvider(props: { children: JSX.Element }) {
  const [mode, setMode] = createSignal<ThemeMode>(initialThemeMode())
  const [systemDark, setSystemDark] = createSignal(
    typeof window !== 'undefined' && window.matchMedia(colorSchemeQuery).matches,
  )
  const resolved = createMemo<'light' | 'dark'>(() => {
    const value = mode()
    return value === 'system' ? (systemDark() ? 'dark' : 'light') : value
  })

  onSettled(() => {
    const media = window.matchMedia(colorSchemeQuery)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  })

  createEffect(
    () => resolved(),
    value => {
      document.documentElement.dataset['theme'] = value
    },
  )

  return <ThemeContext value={{ mode, resolved, setMode }}>{props.children}</ThemeContext>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within ThemeProvider')
  return context
}
