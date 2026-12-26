import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 120000,
  expect: { timeout: 15000 },
  use: { baseURL: 'http://127.0.0.1:5186', channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  globalSetup: './tests/server.ts',
})
