/**
 * GM 控制台 API 统一通信客户端
 * 遵循 CQRS 读写分离架构：
 * - 读请求 (GET) 直连 GMReader 无锁只读通道
 * - 写请求 (POST) 经由领域 Service 事务安全落库与 TCP 原子帧广播
 */

export interface ApiResponse<T = unknown> {
  code: number
  msg: string
  data: T
}

/** 服务端响应的原始线格式：code 可能为字符串，字段全部可选 */
interface ResponseWire<T> {
  code?: number | string
  msg?: string
  data?: T
  errorCode?: string
  errorMsg?: string
}

export class ApiRequestError extends Error {
  status?: number
  code?: number | string
  data?: unknown
  retryAfter?: number

  constructor(
    message: string,
    init: { status?: number; code?: number | string; data?: unknown; retryAfter?: number } = {},
  ) {
    super(message)
    this.name = 'ApiRequestError'
    if (init.status !== undefined) this.status = init.status
    if (init.code !== undefined) this.code = init.code
    if (init.data !== undefined) this.data = init.data
    if (init.retryAfter !== undefined) this.retryAfter = init.retryAfter
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

// 本地存储 key
const STORAGE_KEY_API_BASE = 'gm_api_base'
const STORAGE_KEY_ACTIVE_UID = 'gm_active_uid'

export function getStoredApiBase(): string {
  if (typeof window === 'undefined') return ''
  return localStorage.getItem(STORAGE_KEY_API_BASE) || ''
}

export function setStoredApiBase(url: string): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(STORAGE_KEY_API_BASE, url.trim().replace(/\/+$/, ''))
  window.dispatchEvent(new Event('gm-api-base-changed'))
}

export const DEFAULT_ACCOUNT_UID = 2174928301

export function getActiveUid(): number {
  if (typeof window === 'undefined') return DEFAULT_ACCOUNT_UID
  const stored = localStorage.getItem(STORAGE_KEY_ACTIVE_UID)
  if (!stored || stored === '10001') {
    localStorage.setItem(STORAGE_KEY_ACTIVE_UID, String(DEFAULT_ACCOUNT_UID))
    return DEFAULT_ACCOUNT_UID
  }
  return Number.parseInt(stored, 10) || DEFAULT_ACCOUNT_UID
}

export function setActiveUid(uid: number): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(STORAGE_KEY_ACTIVE_UID, String(uid))
}

export function getSelectedSave(): string {
  return localStorage.getItem(`gm_save:${getStoredApiBase()}`) || ''
}

export function setSelectedSave(filename: string): void {
  localStorage.setItem(`gm_save:${getStoredApiBase()}`, filename)
}

/**
 * 转换前端静态提取资源（头像、物品等）路径：
 * 保证在 file:/// 协议和普通 http 协议下均能正确以相对路径访问。
 */
export function resolveAssetUrl(assetPath: string): string {
  let clean = assetPath.replace(/^\/+/, '')
  if (clean.startsWith('extracted_assets/')) {
    clean = clean.replace(/\.(png|jpg|jpeg)$/i, '.webp')
  }
  return `./${clean}`
}

/**
 * 计算实际请求的基础 URL 前缀
 */
export function resolveApiUrl(path: string): string {
  const customBase = getStoredApiBase()
  const cleanPath = path.startsWith('/') ? path : `/${path}`

  if (customBase) {
    return `${customBase}${cleanPath}`
  }

  // 若通过 file:/// 协议离线打开单文件控制台，默认回退到标准 80 端口直传服务
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    return `http://127.0.0.1:80${cleanPath}`
  }

  // 网页或开发服务器同源相对路径（由 Vite proxy 转发或 Flask 静态托管）
  return cleanPath
}

let _csrfToken: string | null = null

export function getCsrfToken(): string | null {
  return _csrfToken
}

export function setCsrfToken(token: string | null): void {
  _csrfToken = token
}

/**
 * 统一网络请求包装器
 */
export async function apiRequest<T = unknown>(path: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
  const url = resolveApiUrl(path)
  const defaultHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (_csrfToken) {
    defaultHeaders['X-Admin-CSRF'] = _csrfToken
  }
  const save = getSelectedSave()
  if (save && !path.startsWith('/api/gm/saves')) defaultHeaders['X-Save-Name'] = encodeURIComponent(save)

  try {
    const res = await fetch(url, {
      credentials: 'include',
      ...options,
      headers: {
        ...defaultHeaders,
        ...(options.headers as Record<string, string>),
      },
    })

    if (!res.ok) {
      if (res.status === 401 && !path.startsWith('/api/gm/auth/')) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('admin-auth-unauthorized'))
        }
      }
      const error = new ApiRequestError(`HTTP Error ${res.status}: ${res.statusText}`, { status: res.status })
      if (res.status === 429) {
        error.retryAfter = Number.parseInt(res.headers.get('Retry-After') || '60', 10)
      }
      throw error
    }

    const data = (await res.json()) as unknown as ResponseWire<T> | null
    if (data) {
      if (typeof data.code === 'number' && data.code !== 0) {
        throw new ApiRequestError(data.msg || `GM 操作失败 (错误码: ${data.code})`, {
          code: data.code,
          data: data.data,
        })
      }
      if (data.errorCode && data.errorCode !== '0') {
        throw new ApiRequestError(data.errorMsg || `请求失败 (${data.errorCode})`, {
          code: data.errorCode,
          data: data.data,
        })
      }
      if (data.errorMsg && data.code === undefined) {
        throw new ApiRequestError(data.errorMsg || '服务异常')
      }
    }
    return data as unknown as ApiResponse<T>
  } catch (err: unknown) {
    console.warn(`[GM API] 请求失败 ${url}:`, errorMessage(err))
    throw err
  }
}
