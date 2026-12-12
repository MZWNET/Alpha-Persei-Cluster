import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { updateRechargePoints } from './account'
import { setSelectedSave } from './client'

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) || null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  vi.stubGlobal('window', { location: { protocol: 'http:' }, dispatchEvent: vi.fn() })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('posts recharge points updates with the selected save header', async () => {
  setSelectedSave('测试存档.db')
  const fetch = vi.fn(
    async (_url: string, _options: RequestInit) =>
      new Response(
        JSON.stringify({
          code: 0,
          msg: '累充积分已保存',
          data: {
            uid: 42,
            total_recharge_num: 30000,
            total_recharge_yuan: 30000,
            total_recharge_cents: 3000000,
            claimed_total_bonus: [],
            time_limit_recharge_num: 1000,
            time_limit_recharge_yuan: 1000,
            claimed_limit_bonus: [],
          },
        }),
      ),
  )
  vi.stubGlobal('fetch', fetch)

  const response = await updateRechargePoints({ total_recharge_num: 30000, time_limit_recharge_num: 1000 }, 42)
  expect(response.data.total_recharge_num).toBe(30000)
  expect(fetch).toHaveBeenCalledTimes(1)

  const [url, init] = fetch.mock.calls[0]!
  expect(url).toBe('/api/gm/recharge/points')
  expect(init.method).toBe('POST')
  expect(init.body).toBe(JSON.stringify({ uid: 42, total_recharge_num: 30000, time_limit_recharge_num: 1000 }))
  expect(init.headers).toHaveProperty('X-Save-Name', encodeURIComponent('测试存档.db'))
})
