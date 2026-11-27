import type { AuthLoginResult, AuthSessionData } from '../api/auth'
import type { OverviewStatusData } from '../api/overview'
import type { ResVersionData } from '../api/resources'
import type { SaveCatalog, SaveEntry } from '../api/saves'
import type { JSX } from '@solidjs/web'
import type { Accessor } from 'solid-js'
import { createContext, createEffect, createMemo, createSignal, onSettled, useContext } from 'solid-js'
import { checkAuthSession, loginAdmin as apiLoginAdmin, logoutAdmin as apiLogoutAdmin } from '../api/auth'
import {
  getActiveUid,
  getSelectedSave,
  getStoredApiBase,
  setActiveUid as saveActiveUid,
  setSelectedSave,
} from '../api/client'
import { fetchOverviewStatus } from '../api/overview'
import { fetchResVersion, switchResVersion } from '../api/resources'
import { fetchSaveCatalog } from '../api/saves'
import { resolveMountedUid } from '../lib/mountedSave'

interface ServerContextValue {
  saves: Accessor<SaveEntry[]>
  selectedSave: Accessor<string>
  selectSave: (filename: string) => void
  refreshSaves: () => Promise<void>
  saveCatalogLoading: Accessor<boolean>
  saveCatalogError: Accessor<string>
  saveCatalogLoaded: Accessor<boolean>
  savePresets: Accessor<SaveCatalog['presets']>
  managedSave: Accessor<SaveEntry | null>
  status: Accessor<OverviewStatusData | null>
  loading: Accessor<boolean>
  isOnline: Accessor<boolean>
  lastChecked: Accessor<Date | null>
  activeUid: Accessor<number>
  setActiveUid: (uid: number) => void
  refreshStatus: () => Promise<void>
  resVersionInfo: Accessor<ResVersionData | null>
  resVersionLoading: Accessor<boolean>
  switchVersion: (version: string) => Promise<boolean>
  consoleName: Accessor<string>
  setConsoleName: (name: string) => void
  operatorName: Accessor<string>
  setOperatorName: (name: string) => void
  authEnabled: Accessor<boolean>
  isAuthenticated: Accessor<boolean>
  authLoading: Accessor<boolean>
  authExpiresAt: Accessor<number | null>
  loginAdmin: (password: string) => Promise<AuthLoginResult>
  logoutAdmin: () => Promise<void>
  checkAuth: () => Promise<AuthSessionData>
}

const ServerContext = createContext<ServerContextValue>()

export function ServerProvider(props: { children: JSX.Element }) {
  const [saves, setSaves] = createSignal<SaveEntry[]>([])
  const [savePresets, setSavePresets] = createSignal<SaveCatalog['presets']>([])
  const [saveCatalogLoading, setSaveCatalogLoading] = createSignal(true)
  const [saveCatalogError, setSaveCatalogError] = createSignal('')
  const [saveCatalogLoaded, setSaveCatalogLoaded] = createSignal(false)
  const [selectedSave, setSelectedSaveState] = createSignal(getSelectedSave())
  const [status, setStatus] = createSignal<OverviewStatusData | null>(null)
  const [resVersionInfo, setResVersionInfo] = createSignal<ResVersionData | null>(null)
  const [resVersionLoading, setResVersionLoading] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  const [isOnline, setIsOnline] = createSignal(
    typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'),
  )
  const [lastChecked, setLastChecked] = createSignal<Date | null>(null)
  const [activeUid, setActiveUidState] = createSignal(getActiveUid())
  const [authEnabled, setAuthEnabled] = createSignal(false)
  const [isAuthenticated, setIsAuthenticated] = createSignal(true)
  const [authLoading, setAuthLoading] = createSignal(true)
  const [authExpiresAt, setAuthExpiresAt] = createSignal<number | null>(null)
  const [consoleName, setConsoleNameState] = createSignal(localStorage.getItem('cp_console_name') || 'V5 控制面板')
  const [operatorName, setOperatorNameState] = createSignal(localStorage.getItem('cp_operator') || 'admin')
  let catalogRequest = 0
  let statusRequest = 0
  let authRequest = 0
  let resVersionRequest = 0
  let versionSwitchRequest = 0

  const checkAuth = async (): Promise<AuthSessionData> => {
    const request = ++authRequest
    setAuthLoading(true)
    try {
      const session = await checkAuthSession()
      if (request === authRequest) {
        setAuthEnabled(session.enabled)
        setIsAuthenticated(session.enabled ? session.authenticated : true)
        setAuthExpiresAt(session.expires_at || null)
      }
      return session
    } catch {
      if (request === authRequest) {
        setAuthEnabled(false)
        setIsAuthenticated(true)
      }
      return { enabled: false, authenticated: true }
    } finally {
      if (request === authRequest) setAuthLoading(false)
    }
  }

  const setActiveUid = (uid: number) => {
    saveActiveUid(uid)
    setActiveUidState(uid)
  }

  const refreshResVersion = async () => {
    const request = ++resVersionRequest
    try {
      const res = await fetchResVersion()
      if (request === resVersionRequest && res.code === 0 && res.data) {
        setResVersionInfo(res.data)
      }
    } catch {
      // 离线时不打断主流程
    }
  }

  const refreshStatus = async () => {
    const request = ++statusRequest
    const requestedSave = getSelectedSave()
    setLoading(true)
    try {
      const res = await fetchOverviewStatus()
      if (request !== statusRequest || requestedSave !== getSelectedSave()) return
      if (res.code === 0) {
        setStatus(res.data)
        setIsOnline(true)
        const mountedUid = resolveMountedUid(res.data, localStorage.getItem('gm_active_uid'))
        if (mountedUid !== null) setActiveUid(mountedUid)
      } else {
        setIsOnline(false)
      }
      await refreshResVersion()
    } catch {
      if (request === statusRequest && requestedSave === getSelectedSave()) setIsOnline(false)
    } finally {
      if (request === statusRequest && requestedSave === getSelectedSave()) {
        setLoading(false)
        setLastChecked(new Date())
      }
    }
  }

  const refreshSaves = async () => {
    const request = ++catalogRequest
    const base = getStoredApiBase()
    setSaveCatalogLoading(true)
    setSaveCatalogError('')
    try {
      const res = await fetchSaveCatalog()
      if (request !== catalogRequest || base !== getStoredApiBase()) return
      setSaves(res.data.saves)
      setSavePresets(res.data.presets)
      setSaveCatalogLoaded(true)
      const selected = getSelectedSave()
      const current = res.data.saves.find(row => row.filename === selected)
      const fallback = current || res.data.saves.find(row => row.mounted) || res.data.saves[0]
      setSelectedSave(fallback?.filename || '')
      setSelectedSaveState(fallback?.filename || '')
      if (fallback) setActiveUid(fallback.uid)
    } catch (error) {
      if (request === catalogRequest && base === getStoredApiBase()) {
        const message = error instanceof Error ? error.message : ''
        setSaveCatalogError(message || '读取存档列表失败，请重试')
      }
      throw error
    } finally {
      if (request === catalogRequest && base === getStoredApiBase()) {
        setSaveCatalogLoading(false)
      }
    }
  }

  const loginAdmin = async (password: string): Promise<AuthLoginResult> => {
    const request = ++authRequest
    try {
      const res = await apiLoginAdmin(password)
      if (request === authRequest && res.ok) {
        setIsAuthenticated(true)
        setAuthExpiresAt(res.expires_at || null)
        void refreshSaves().catch(() => undefined)
        void refreshStatus().catch(() => undefined)
      }
      return res
    } finally {
      if (request === authRequest) setAuthLoading(false)
    }
  }

  const logoutAdmin = async () => {
    const request = ++authRequest
    try {
      await apiLogoutAdmin()
      if (request === authRequest) {
        setIsAuthenticated(false)
        setAuthExpiresAt(null)
      }
    } finally {
      if (request === authRequest) setAuthLoading(false)
    }
  }

  const setConsoleName = (name: string) => {
    localStorage.setItem('cp_console_name', name)
    setConsoleNameState(name)
  }

  const setOperatorName = (name: string) => {
    localStorage.setItem('cp_operator', name)
    setOperatorNameState(name)
  }

  const managedSave = createMemo(() => {
    const selected = selectedSave()
    return saves().find(save => save.filename === selected) || null
  })

  const selectSave = (filename: string) => {
    const save = saves().find(row => row.filename === filename)
    if (!save) return
    setSelectedSave(filename)
    setSelectedSaveState(filename)
    setActiveUid(save.uid)
    setStatus(null)
  }

  const switchVersion = async (targetVersion: string): Promise<boolean> => {
    const switchId = ++versionSwitchRequest
    const dataRequest = ++resVersionRequest
    setResVersionLoading(true)
    try {
      const res = await switchResVersion(targetVersion)
      const switched = res.code === 0 && Boolean(res.data)
      if (switched && dataRequest === resVersionRequest) setResVersionInfo(res.data)
      return switched
    } catch {
      return false
    } finally {
      if (switchId === versionSwitchRequest) setResVersionLoading(false)
    }
  }

  createEffect(
    () => selectedSave(),
    filename => {
      if (filename) void refreshStatus()
    },
  )

  onSettled(() => {
    const onUnauthorized = () => {
      if (authEnabled()) {
        ++authRequest
        setIsAuthenticated(false)
        setAuthLoading(false)
      }
    }
    const reconnect = () => {
      setSaves([])
      setSavePresets([])
      setSaveCatalogLoaded(false)
      setStatus(null)
      void refreshSaves().catch(() => undefined)
      void refreshStatus()
    }
    window.addEventListener('admin-auth-unauthorized', onUnauthorized)
    window.addEventListener('gm-api-base-changed', reconnect)
    void checkAuth().then(session => {
      if (!session.enabled || session.authenticated) {
        void refreshSaves().catch(() => undefined)
        void refreshStatus()
      }
    })
    const timer = window.setInterval(() => {
      if (!authEnabled() || isAuthenticated()) void refreshStatus()
    }, 15000)
    return () => {
      window.removeEventListener('admin-auth-unauthorized', onUnauthorized)
      window.removeEventListener('gm-api-base-changed', reconnect)
      window.clearInterval(timer)
    }
  })

  return (
    <ServerContext
      value={{
        saves,
        selectedSave,
        selectSave,
        refreshSaves,
        saveCatalogLoading,
        saveCatalogError,
        saveCatalogLoaded,
        savePresets,
        managedSave,
        status,
        loading,
        isOnline,
        lastChecked,
        activeUid,
        setActiveUid,
        refreshStatus,
        resVersionInfo,
        resVersionLoading,
        switchVersion,
        consoleName,
        setConsoleName,
        operatorName,
        setOperatorName,
        authEnabled,
        isAuthenticated,
        authLoading,
        authExpiresAt,
        loginAdmin,
        logoutAdmin,
        checkAuth,
      }}
    >
      {props.children}
    </ServerContext>
  )
}

export function useServer() {
  const context = useContext(ServerContext)
  if (!context) throw new Error('useServer must be used within ServerProvider')
  return context
}
