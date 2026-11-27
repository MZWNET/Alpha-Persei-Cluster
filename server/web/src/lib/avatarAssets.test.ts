import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { PLAYER_AVATARS, avatarAssetPath } from './avatarAssets'

it('resolves every avatar resource and legacy portrait', () => {
  expect(PLAYER_AVATARS).toHaveLength(216)
  for (const item of PLAYER_AVATARS) {
    expect(typeof item.id).toBe('number')
    const actual = avatarAssetPath(item.id)
    expect(actual.endsWith(`/${item.resource}`)).toBe(true)
    expect(existsSync(resolve(import.meta.dirname, '../../public', actual.replace(/\.png$/, '.webp'))), actual).toBe(
      true,
    )
  }
  expect(avatarAssetPath(2110111)).toBe('extracted_assets/avatars/1011.png')
  expect(avatarAssetPath(2200116)).toBe('extracted_assets/avatars/2200008.png')
  expect(avatarAssetPath(1084)).toBe('extracted_assets/avatars/1084.png')
})
