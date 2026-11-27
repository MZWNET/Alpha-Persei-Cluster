import { oxfmt } from '@mzwing/oxc-config'

export default oxfmt({
  ignores: ['src/data/*.json', 'src/data/*fallback.ts', 'templates/agreement.html'],
})
