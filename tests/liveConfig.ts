import { loadEnv } from 'vite'
import { backendConfig } from '../src/services/config'

export function liveConfig() {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = loadEnv(
    'production',
    process.cwd(),
  )
  if (!url || !key || backendConfig(false, url, key) !== 'supabase') {
    throw new Error(
      'Live verification blocked. Configure the Supabase HTTPS URL and publishable key in .env.local.',
    )
  }
  return { url, key }
}
