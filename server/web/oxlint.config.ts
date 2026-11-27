import oxlint from '@mzwing/oxc-config'

export default oxlint({
  type: 'app',
  solid: true,
  typescript: true,
  rules: {
    // UI 空态统一使用真值判断，类型边界由 strict TS 校验
    'typescript/strict-boolean-expressions': 'off',
  },
})
