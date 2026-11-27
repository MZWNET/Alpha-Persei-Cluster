import type { SaveCatalog, SaveOptions } from '../api/saves'
import { expect, it } from 'vitest'
import {
  acceptUidInput,
  applySavePreset,
  changeSaveOptions,
  matchSavePreset,
  saveFormError,
  saveFormPayload,
  saveNameLength,
  SAVE_NAME_MAX_CHARS,
  UID_MAX_DIGITS,
} from './saveForm'

const initial: SaveOptions = {
  level: 1,
  skip_intro: false,
  skip_feature_guides: false,
  clear_through: null,
  noob_tasks_ready: false,
  support_mail: true,
}
const presets: SaveCatalog['presets'] = [
  { key: 'fresh', title: '', options: initial },
  { key: 'skip_prologue', title: '', options: { ...initial, skip_intro: true, clear_through: 0 } },
  {
    key: 'quick_start',
    title: '',
    options: {
      ...initial,
      level: 70,
      skip_intro: true,
      skip_feature_guides: true,
      clear_through: 5,
      noob_tasks_ready: true,
    },
  },
]

it('matches presets and maintains dependent fields and identity', () => {
  expect(matchSavePreset(initial, presets)).toBe('fresh')
  let controls = applySavePreset({ ...initial, uid: '261026123456', nick: '保留名字' }, presets[2]!.options)
  expect(matchSavePreset(controls, presets)).toBe('quick_start')
  expect(controls.uid).toBe('261026123456')
  expect(controls.nick).toBe('保留名字')
  controls = changeSaveOptions(controls, { level: 69 })
  expect(matchSavePreset(controls, presets)).toBe('custom')
  controls = changeSaveOptions(controls, { level: 70 })
  expect(matchSavePreset(controls, presets)).toBe('quick_start')
  controls = applySavePreset(controls, presets[0]!.options)
  expect(controls.clear_through).toBeNull()
  expect(controls.skip_intro).toBe(false)
  expect(controls.nick).toBe('保留名字')
  controls = changeSaveOptions(controls, { clear_through: 5 })
  expect(controls.clear_through).toBeNull()
  expect(controls.skip_intro).toBe(false)
  controls = changeSaveOptions(controls, { skip_intro: true })
  controls = changeSaveOptions(controls, { clear_through: 0 })
  expect(matchSavePreset(controls, presets)).toBe('skip_prologue')
  controls = changeSaveOptions(controls, { support_mail: false })
  expect(matchSavePreset(controls, presets)).toBe('custom')
  controls = changeSaveOptions(controls, { support_mail: true })
  expect(matchSavePreset(controls, presets)).toBe('skip_prologue')
  controls = changeSaveOptions(controls, { skip_intro: false })
  expect(controls.clear_through).toBeNull()
  expect(matchSavePreset(controls, presets)).toBe('fresh')
  const payload = saveFormPayload('中文新档', controls, true)
  expect(payload.options.nick).toBeNull()
  expect(payload.options.uid).toBe('261026123456')
  expect(payload.options.clear_through).toBeNull()
  expect(payload).not.toHaveProperty('preset')
  expect(payload.preview).toBe(true)
  expect(Object.keys(payload.options)).toHaveLength(8)
  expect(saveFormError(controls)).toBe('')
  for (const level of [Number.NaN, 0, 101, 1.5]) expect(saveFormError({ ...controls, level })).toBeTruthy()
  expect(saveFormError({ ...controls, uid: '0123' })).toBeTruthy()
  expect(saveFormError({ ...controls, uid: '中文' })).toBeTruthy()
})

it('preserves explicit custom edits until a preset is applied', () => {
  let controls: SaveOptions = { ...initial, uid: '261026123456', nick: '保留名字' }
  const beforeCustom = JSON.stringify(controls)
  expect(matchSavePreset(controls, presets, true)).toBe('custom')
  expect(JSON.stringify(controls)).toBe(beforeCustom)
  controls = changeSaveOptions(controls, { nick: '自定义名字' }, true)
  expect(matchSavePreset(controls, presets, true)).toBe('custom')
  expect(saveFormPayload('中文新档', controls, false, true).options.nick).toBe('自定义名字')
  controls = changeSaveOptions(controls, { clear_through: 5 }, true)
  expect(controls.clear_through).toBe(5)
  expect(controls.skip_intro).toBe(false)
  expect(saveFormError(controls)).toMatch(/跳过501/)
  expect(saveFormPayload('中文新档', controls, false, true).options.clear_through).toBe(5)
  controls = changeSaveOptions(controls, { skip_intro: true }, true)
  expect(saveFormError(controls)).toBe('')
  expect(controls.clear_through).toBe(5)
  controls = applySavePreset(controls, presets[0]!.options)
  expect(matchSavePreset(controls, presets)).toBe('fresh')
  expect(controls.nick).toBe('自定义名字')
  expect(controls.clear_through).toBeNull()
  controls = applySavePreset(controls, presets[2]!.options)
  expect(matchSavePreset(controls, presets, true)).toBe('custom')
  expect(matchSavePreset(controls, presets)).toBe('quick_start')
})

it('validates UID and save name limits', () => {
  expect(UID_MAX_DIGITS).toBe(12)
  expect(SAVE_NAME_MAX_CHARS).toBe(32)
  expect(saveFormError({ ...initial, uid: '999999999999' })).toBe('')
  expect(saveFormError({ ...initial, uid: '1000000000000' })).toMatch(/12位/)
  for (const name of ['中'.repeat(32), 'x'.repeat(32), '🐉'.repeat(32)]) {
    expect(saveNameLength(`${name}.DB`)).toBe(32)
    expect(saveFormError(initial, name)).toBe('')
    expect(saveFormError(initial, `${name}.db`)).toBe('')
    expect(saveFormError(initial, `${name}x`)).toMatch(/32个字符/)
  }
  for (const value of ['', '1', '1200', '261026123456', '999999999999']) expect(acceptUidInput(value), value).toBe(true)
  for (const value of [
    '0',
    '0123',
    'a',
    '12a3',
    '中文',
    '１２３',
    '-123',
    '+123',
    '1.2',
    '1e3',
    '12 3',
    ' 123',
    '123 ',
    '123\n',
    '1\t2',
    '1,234',
    '🐉',
    '1234567890123',
  ]) {
    expect(acceptUidInput(value), JSON.stringify(value)).toBe(false)
  }
})
