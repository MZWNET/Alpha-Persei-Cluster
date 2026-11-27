import { getCsrfToken, resolveApiUrl, setCsrfToken } from './client'

// ===========================================================================
// 控制面板管理密码会话认证 (/api/gm/auth)
// ===========================================================================

export interface AuthSessionData {
  enabled: boolean
  authenticated: boolean
  csrf_token?: string
  expires_at?: number
  error?: string
}

export interface AuthLoginResult {
  ok: boolean
  csrf_token?: string
  expires_at?: number
  error?: string
  retryAfter?: number
}

export interface AuthChangePasswordResult {
  ok: boolean
  reauthenticate?: boolean
  error?: string
  retryAfter?: number
}

/** /api/gm/auth/session 响应线格式 */
interface AuthSessionWire {
  enabled?: unknown
  authenticated?: unknown
  csrf_token?: unknown
  expires_at?: unknown
  error?: string
}

/** /api/gm/auth/login 与 /api/gm/auth/password 响应线格式 */
interface AuthResultWire {
  csrf_token?: unknown
  expires_at?: unknown
  error?: string
  reauthenticate?: unknown
}

/**
 * 查询控制面板是否开启了管理单密码保护，以及当前会话是否已经登录
 */
export async function checkAuthSession(): Promise<AuthSessionData> {
  const url = resolveApiUrl('/api/gm/auth/session')
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
      },
    })
    if (!res.ok) {
      if (res.status === 404) {
        // 未启用密码会话（旧版本或未设置 AG_ADMIN_PASSWORD_FILE）
        return { enabled: false, authenticated: true }
      }
      throw new Error(`HTTP ${res.status}`)
    }
    const data = (await res.json()) as unknown as AuthSessionWire
    const csrf = typeof data.csrf_token === 'string' ? data.csrf_token : undefined
    if (csrf) {
      setCsrfToken(csrf)
    }
    return {
      enabled: Boolean(data.enabled),
      authenticated: Boolean(data.authenticated),
      ...(csrf !== undefined ? { csrf_token: csrf } : {}),
      ...(typeof data.expires_at === 'number' ? { expires_at: data.expires_at } : {}),
    }
  } catch (err) {
    console.warn('[GM Auth] 检查会话状态失败，降级为免认证模式:', err)
    return { enabled: false, authenticated: true }
  }
}

/**
 * 提交管理密码进行登录
 */
export async function loginAdmin(password: string): Promise<AuthLoginResult> {
  const url = resolveApiUrl('/api/gm/auth/login')
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ password }),
    })

    if (res.status === 429) {
      const retryAfter = Number.parseInt(res.headers.get('Retry-After') || '60', 10)
      return { ok: false, error: 'try_later', retryAfter }
    }

    const data = (await res.json().catch(() => ({}))) as unknown as AuthResultWire
    if (!res.ok) {
      return { ok: false, error: data.error || `HTTP_${res.status}` }
    }

    const csrf = typeof data.csrf_token === 'string' ? data.csrf_token : undefined
    if (csrf) {
      setCsrfToken(csrf)
    }

    return {
      ok: true,
      ...(csrf !== undefined ? { csrf_token: csrf } : {}),
      ...(typeof data.expires_at === 'number' ? { expires_at: data.expires_at } : {}),
    }
  } catch (err: unknown) {
    return { ok: false, error: (err instanceof Error && err.message) || '网络连接异常' }
  }
}

/**
 * 注销当前管理会话（登出）
 */
export async function logoutAdmin(): Promise<{ ok: boolean }> {
  const url = resolveApiUrl('/api/gm/auth/logout')
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    }
    const csrfToken = getCsrfToken()
    if (csrfToken) {
      headers['X-Admin-CSRF'] = csrfToken
    }
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers,
    })
    setCsrfToken(null)
    return { ok: res.ok }
  } catch {
    setCsrfToken(null)
    return { ok: true }
  }
}

/**
 * 修改控制台管理密码
 */
export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<AuthChangePasswordResult> {
  const url = resolveApiUrl('/api/gm/auth/password')
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    }
    const csrfToken = getCsrfToken()
    if (csrfToken) {
      headers['X-Admin-CSRF'] = csrfToken
    }
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    })

    if (res.status === 429) {
      const retryAfter = Number.parseInt(res.headers.get('Retry-After') || '60', 10)
      return { ok: false, error: 'try_later', retryAfter }
    }

    const data = (await res.json().catch(() => ({}))) as unknown as AuthResultWire
    if (!res.ok) {
      return { ok: false, error: data.error || `HTTP_${res.status}` }
    }

    setCsrfToken(null)
    return { ok: true, reauthenticate: Boolean(data.reauthenticate) }
  } catch (err: unknown) {
    return { ok: false, error: (err instanceof Error && err.message) || '网络连接异常' }
  }
}
