import type { KnipConfig } from 'knip'

export default {
  entry: ['scripts/*.mjs'],
  project: ['src/**/*.{ts,tsx,css}', 'scripts/*.mjs', '*.config.ts'],
} satisfies KnipConfig
