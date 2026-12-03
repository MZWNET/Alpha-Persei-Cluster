import type { ApiResponse } from './client'
import { apiRequest, ApiRequestError } from './client'

export interface SaveEntry {
  filename: string
  name: string
  uid: number
  nick: string
  level: number
  slot_id: number | null
  port: number | null
  mounted: boolean
}
export interface SaveOptions {
  uid?: string | null
  nick?: string | null
  level: number
  skip_intro: boolean
  skip_feature_guides: boolean
  clear_through: number | null
  noob_tasks_ready: boolean
  support_mail: boolean
}
export interface SaveCatalog {
  saves: SaveEntry[]
  presets: { key: string; title: string; options: SaveOptions }[]
}

export interface SaveCreateResult {
  filename?: string
  uid?: number
  [key: string]: unknown
}

// ===========================================================================
// 存档管理 (/api/gm/saves)
// ===========================================================================

export async function fetchSaveCatalog(): Promise<ApiResponse<SaveCatalog>> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 10000)
  try {
    const res = await apiRequest<SaveCatalog>('/api/gm/saves', { signal: controller.signal })
    if (!res.data || !Array.isArray(res.data.saves) || !Array.isArray(res.data.presets)) {
      throw new Error('服务端未返回有效的存档列表，请重启服务端加载更新后重试')
    }
    return res
  } catch (e: unknown) {
    if (controller.signal.aborted) throw new Error('读取存档列表超时，请检查服务地址后重试')
    if (e instanceof ApiRequestError && e.status === 404)
      throw new Error('当前服务端尚未加载存档管理接口，请重启服务端后重试')
    throw e
  } finally {
    window.clearTimeout(timer)
  }
}

export async function createSave(payload: { name: string; options: SaveOptions; preview?: boolean }) {
  return apiRequest<SaveCreateResult>('/api/gm/saves/create', { method: 'POST', body: JSON.stringify(payload) })
}

export async function deleteSave({ filename, uid }: Pick<SaveEntry, 'filename' | 'uid'>) {
  return apiRequest<{ filename: string; destination: string }>('/api/gm/saves/delete', {
    method: 'POST',
    body: JSON.stringify({ filename, uid }),
  })
}

export async function renameSave({ filename, uid }: Pick<SaveEntry, 'filename' | 'uid'>, newName: string) {
  return apiRequest<{ old_filename: string; filename: string; name: string; uid: number }>('/api/gm/saves/rename', {
    method: 'POST',
    body: JSON.stringify({ filename, uid, new_name: newName }),
  })
}
