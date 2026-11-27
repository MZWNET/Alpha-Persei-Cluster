import type { GachaModelRange, GachaModelSettings } from '../../api/gacha'

export function usesMainTable(draft: GachaModelSettings | null): boolean {
  return draft !== null && draft.mode >= 2
}

export function mainRangeValid(base: number | undefined): boolean {
  return base !== undefined && Number.isFinite(base) && base >= 0 && base <= 100
}

export function assertMainBase(base: number | undefined): number {
  if (!mainRangeValid(base)) throw new Error('main_base out of range')
  return base!
}

export function rangeKeyOf(base: number | undefined, anchorLegacy: boolean): string {
  return `${base}/${anchorLegacy}`
}

export function fittedTargetOf(draft: GachaModelSettings | null): number {
  return draft ? draft.main_target + draft.main_margin : Number.NaN
}

export function targetFits(fittedTarget: number, range: GachaModelRange | undefined): boolean {
  return (
    Boolean(range) &&
    Number.isFinite(fittedTarget) &&
    fittedTarget > 0 &&
    fittedTarget < 100 &&
    fittedTarget >= range!.minimum - 1e-10 &&
    fittedTarget <= range!.maximum + 1e-10
  )
}

export function rangeHasWindow(range: GachaModelRange | undefined): boolean {
  return Boolean(range && range.minimum < 100 && range.minimum <= range.maximum)
}

export interface NumberFieldSpec {
  field: 'legacy_base' | 'main_base' | 'main_target' | 'main_margin' | 'feedback_strength' | 'feedback_bias'
  label: string
  min: number
  max: number
  step: number
}

export const legacyBaseSpec: NumberFieldSpec = {
  field: 'legacy_base',
  label: '0／1 号基础出金率 (%)',
  min: 0,
  max: 100,
  step: 0.01,
}

export const mainBaseSpec: NumberFieldSpec = {
  field: 'main_base',
  label: '主表基础出金率 (%)',
  min: 0,
  max: 100,
  step: 0.01,
}

export const mainTargetSpec: NumberFieldSpec = {
  field: 'main_target',
  label: '主表综合目标 (%)',
  min: 0,
  max: 100,
  step: 0.001,
}

export const mainMarginSpec: NumberFieldSpec = {
  field: 'main_margin',
  label: '主表补正 (百分点)',
  min: 0,
  max: 100,
  step: 0.001,
}

export const feedbackStrengthSpec: NumberFieldSpec = {
  field: 'feedback_strength',
  label: '反馈强度',
  min: 0,
  max: 1,
  step: 0.01,
}

export const feedbackBiasSpec: NumberFieldSpec = {
  field: 'feedback_bias',
  label: '手动偏置 (百分点)',
  min: -100,
  max: 100,
  step: 0.01,
}

export function finiteField(value: number): string {
  return Number.isFinite(value) ? String(value) : ''
}
