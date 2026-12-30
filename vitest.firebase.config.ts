import { mergeConfig } from 'vitest/config'
import base from './vitest.config'

// Firebase の模擬サーバーを相手にするテスト（docs/firebase-sync.md）。サーバーが要るため、ふだんのテストには含めない
const config = mergeConfig(base, {})
config.test = {
  ...config.test,
  exclude: ['node_modules/**'],
  include: ['tests/firebase/**/*.test.ts'],
  testTimeout: 30_000,
}

export default config
