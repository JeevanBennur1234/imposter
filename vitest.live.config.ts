import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: { include: ['tests/*.live.ts'], testTimeout: 150000, hookTimeout: 30000 },
})
