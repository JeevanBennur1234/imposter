import { createServer } from 'vite'
import type { FullConfig } from '@playwright/test'
import { liveConfig } from './liveConfig'

// Own the test server's lifecycle directly, including teardown on Windows.
export default async function setup(config: FullConfig) {
  const hosted = config.metadata.live === true ? liveConfig() : null
  process.env.VITE_SUPABASE_URL = hosted?.url ?? ''
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = hosted?.key ?? ''
  const server = await createServer({
    mode: hosted ? 'production' : 'e2e',
    envDir: false,
    cacheDir: 'node_modules/.e2e-vite',
    server: { host: '127.0.0.1', port: 5186, strictPort: true },
  })
  await server.listen()
  return async () => {
    await server.close()
  }
}
