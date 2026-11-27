import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setSelectedSave } from './client'
import { fetchOverviewStatus } from './overview'
import { fetchSaveCatalog } from './saves'

const good = { code: 0, data: { saves: [], presets: [] } }

beforeEach(() => {
  vi.useFakeTimers()
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) || null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  vi.stubGlobal('window', { location: { protocol: 'http:' }, setTimeout, clearTimeout, dispatchEvent: vi.fn() })
})

afterEach(() => {
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('loads a valid catalog and clears its timer', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(good))),
  )
  expect((await fetchSaveCatalog()).data?.saves).toHaveLength(0)
  expect((await fetchSaveCatalog()).code).toBe(0)
})

it('reports a missing interface without retrying', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404, statusText: 'Not Found' }))
  vi.stubGlobal('fetch', fetch)
  await expect(fetchSaveCatalog()).rejects.toThrow(/尚未加载存档管理接口/)
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('rejects invalid catalog responses', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ errorCode: '0', data: {} }))))
  await expect(fetchSaveCatalog()).rejects.toThrow(/有效的存档列表/)
})

it('propagates network errors', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  await expect(fetchSaveCatalog()).rejects.toThrow(/offline/)
})

it('times out after 10000 ms without retrying', async () => {
  const fetch = vi.fn(
    async (_url: string, options: RequestInit) =>
      new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      }),
  )
  vi.stubGlobal('fetch', fetch)
  const timer = vi.spyOn(window, 'setTimeout')
  const pending = fetchSaveCatalog()
  const rejected = expect(pending).rejects.toThrow(/超时/)
  expect(timer).toHaveBeenCalledWith(expect.any(Function), 10000)
  expect(vi.getTimerCount()).toBe(1)
  await vi.advanceTimersByTimeAsync(10000)
  await rejected
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('encodes the selected save in the overview header', async () => {
  setSelectedSave('很长的中文存档名称_70级.db')
  const fetch = vi.fn(
    async (_url: string, _options: RequestInit) => new Response(JSON.stringify({ code: 0, data: {} })),
  )
  vi.stubGlobal('fetch', fetch)
  await fetchOverviewStatus()
  expect(fetch.mock.calls[0]?.[1].headers).toHaveProperty(
    'X-Save-Name',
    encodeURIComponent('很长的中文存档名称_70级.db'),
  )
})
