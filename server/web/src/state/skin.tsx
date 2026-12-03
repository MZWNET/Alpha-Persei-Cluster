import type { JSX } from '@solidjs/web'
import { createContext, createEffect, createSignal, onSettled, useContext } from 'solid-js'
import { contrastText } from '../lib/color'

export const backdropOptions = [
  { value: 'none', label: '纯净纯底' },
  { value: 'aurora', label: '极光流影' },
  { value: 'sunset', label: '暮色樱霞' },
  { value: 'mesh_indigo', label: '深空靛金' },
  { value: 'grid', label: '精密点阵' },
  { value: 'wallpaper', label: '我的壁纸' },
] as const
export const borderStyleOptions = [
  { value: 'subtle', label: '柔和隐边' },
  { value: 'crisp', label: '精雕细边' },
  { value: 'glow', label: '主题微光' },
] as const
export const skinRanges = {
  radiusPx: { min: 2, max: 16 },
  surfaceOpacity: { min: 55, max: 100 },
  cardBlurPx: { min: 0, max: 28 },
  wallpaperBlurPx: { min: 0, max: 32 },
  wallpaperDim: { min: 0, max: 80 },
} as const

type Backdrop = (typeof backdropOptions)[number]['value']
type BorderStyle = (typeof borderStyleOptions)[number]['value']
export interface SkinConfig {
  presetId: string
  accentHex: string
  radiusPx: number
  borderStyle: BorderStyle
  surfaceOpacity: number
  cardBlurPx: number
  backdropType: Backdrop
  wallpaperBlurPx: number
  wallpaperDim: number
}

const defaultSkin: SkinConfig = {
  presetId: 'default',
  accentHex: '#2563eb',
  radiusPx: 8,
  borderStyle: 'subtle',
  surfaceOpacity: 100,
  cardBlurPx: 0,
  backdropType: 'none',
  wallpaperBlurPx: 10,
  wallpaperDim: 22,
}
export const skinPresets: { name: string; config: SkinConfig }[] = [
  { name: '经典纯净', config: defaultSkin },
  {
    name: '深空以太',
    config: {
      ...defaultSkin,
      presetId: 'aether',
      accentHex: '#06b6d4',
      radiusPx: 11,
      borderStyle: 'glow',
      surfaceOpacity: 84,
      cardBlurPx: 18,
      backdropType: 'aurora',
      wallpaperBlurPx: 12,
      wallpaperDim: 24,
    },
  },
  {
    name: '绯樱漫雪',
    config: {
      ...defaultSkin,
      presetId: 'sakura',
      accentHex: '#e11d48',
      radiusPx: 14,
      surfaceOpacity: 86,
      cardBlurPx: 16,
      backdropType: 'sunset',
      wallpaperDim: 20,
    },
  },
  {
    name: '天垣鎏金',
    config: {
      ...defaultSkin,
      presetId: 'amber',
      accentHex: '#d97706',
      radiusPx: 10,
      borderStyle: 'crisp',
      surfaceOpacity: 92,
      cardBlurPx: 12,
      backdropType: 'mesh_indigo',
      wallpaperBlurPx: 14,
      wallpaperDim: 28,
    },
  },
  {
    name: '苍翠森屿',
    config: {
      ...defaultSkin,
      presetId: 'emerald',
      accentHex: '#059669',
      radiusPx: 12,
      surfaceOpacity: 88,
      cardBlurPx: 16,
      backdropType: 'aurora',
      wallpaperBlurPx: 12,
    },
  },
  {
    name: '极简工坊',
    config: {
      ...defaultSkin,
      presetId: 'obsidian',
      accentHex: '#4f46e5',
      radiusPx: 5,
      borderStyle: 'crisp',
      surfaceOpacity: 94,
      cardBlurPx: 10,
      backdropType: 'grid',
      wallpaperBlurPx: 6,
      wallpaperDim: 18,
    },
  },
]

function readSkin(): SkinConfig {
  try {
    const value = JSON.parse(localStorage.getItem('gm_skin_config') || '{}') as Partial<SkinConfig>
    const number = (key: keyof typeof skinRanges) => {
      const v = value[key]
      const { min, max } = skinRanges[key]
      return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : defaultSkin[key]
    }
    return {
      presetId: typeof value.presetId === 'string' ? value.presetId : defaultSkin.presetId,
      accentHex:
        typeof value.accentHex === 'string' && /^#[\da-f]{6}$/i.test(value.accentHex)
          ? value.accentHex
          : defaultSkin.accentHex,
      radiusPx: number('radiusPx'),
      borderStyle:
        borderStyleOptions.find(option => option.value === value.borderStyle)?.value ?? defaultSkin.borderStyle,
      surfaceOpacity: number('surfaceOpacity'),
      cardBlurPx: number('cardBlurPx'),
      backdropType:
        backdropOptions.find(option => option.value === value.backdropType)?.value ?? defaultSkin.backdropType,
      wallpaperBlurPx: number('wallpaperBlurPx'),
      wallpaperDim: number('wallpaperDim'),
    }
  } catch {
    return defaultSkin
  }
}

async function wallpaperStore(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gm_skin_assets', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('wallpapers')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('wallpapers', mode)
      const operation = action(transaction.objectStore('wallpapers'))
      transaction.oncomplete = () => {
        db.close()
        resolve(operation.result)
      }
      transaction.onerror = () => {
        db.close()
        reject(transaction.error)
      }
      transaction.onabort = () => {
        db.close()
        reject(transaction.error)
      }
    }
  })
}

interface SkinContextValue {
  skin: () => SkinConfig
  wallpaperUrl: () => string | null
  update: (patch: Partial<SkinConfig>) => void
  applyPreset: (config: SkinConfig) => void
  setWallpaper: (file: File) => Promise<void>
  clearWallpaper: () => Promise<void>
}
const SkinContext = createContext<SkinContextValue>()

export function SkinProvider(props: { children: JSX.Element }) {
  const [skin, setSkin] = createSignal(readSkin())
  const [wallpaperUrl, setWallpaperUrl] = createSignal<string | null>(null)
  let wallpaperRevision = 0
  const replaceWallpaper = (blob: Blob | null) => {
    const previous = wallpaperUrl()
    setWallpaperUrl(blob ? URL.createObjectURL(blob) : null)
    if (previous) URL.revokeObjectURL(previous)
  }
  onSettled(() => {
    let active = true
    const revision = wallpaperRevision
    void wallpaperStore('readonly', store => store.get('active_wallpaper'))
      .then(value => {
        if (active && revision === wallpaperRevision && value instanceof Blob) replaceWallpaper(value)
      })
      .catch(() => {})
    return () => {
      active = false
      const url = wallpaperUrl()
      if (url) URL.revokeObjectURL(url)
    }
  })
  createEffect(
    () => skin(),
    value => {
      const root = document.documentElement
      root.style.setProperty('--color-accent', value.accentHex)
      root.style.setProperty('--color-accent-foreground', contrastText(value.accentHex))
      root.style.setProperty('--color-accent-soft', `color-mix(in srgb, ${value.accentHex} 16%, var(--color-surface))`)
      root.style.setProperty(
        '--color-accent-soft-foreground',
        `color-mix(in srgb, ${value.accentHex} 75%, var(--color-foreground))`,
      )
      root.style.setProperty('--radius', `${value.radiusPx}px`)
      root.style.setProperty('--skin-surface-alpha', `${value.surfaceOpacity}%`)
      root.style.setProperty('--skin-card-blur', `${value.cardBlurPx}px`)
      root.dataset['skinBorder'] = value.borderStyle
      try {
        localStorage.setItem('gm_skin_config', JSON.stringify(value))
      } catch {}
    },
  )
  const update = (patch: Partial<SkinConfig>) => setSkin(current => ({ ...current, ...patch, presetId: 'custom' }))
  return (
    <SkinContext
      value={{
        skin,
        wallpaperUrl,
        update,
        applyPreset: setSkin,
        setWallpaper: async file => {
          wallpaperRevision++
          await wallpaperStore('readwrite', store => store.put(file, 'active_wallpaper'))
          replaceWallpaper(file)
          update({
            backdropType: 'wallpaper',
            surfaceOpacity: skin().surfaceOpacity >= 98 ? 84 : skin().surfaceOpacity,
          })
        },
        clearWallpaper: async () => {
          wallpaperRevision++
          await wallpaperStore('readwrite', store => store.delete('active_wallpaper'))
          replaceWallpaper(null)
          if (skin().backdropType === 'wallpaper') update({ backdropType: 'none' })
        },
      }}
    >
      {props.children}
    </SkinContext>
  )
}

export function useSkin() {
  const context = useContext(SkinContext)
  if (!context) throw new Error('useSkin must be used within SkinProvider')
  return context
}
