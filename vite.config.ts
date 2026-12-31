import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { localGame } from './dev/localGame.ts'

export default defineConfig(({ mode, command, isPreview }) => {
  const env = mode === 'e2e' && command === 'serve' ? {} : loadEnv(mode, process.cwd())
  if (
    env.VITE_SUPABASE_PUBLISHABLE_KEY &&
    !env.VITE_SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')
  ) {
    throw new Error('Only a Supabase publishable key is allowed in the browser configuration.')
  }
  const local =
    command === 'serve' &&
    mode !== 'production' &&
    !isPreview &&
    !env.VITE_SUPABASE_URL &&
    !env.VITE_SUPABASE_PUBLISHABLE_KEY
  return {
    // Vite would otherwise still inject .env.local into the browser in e2e mode.
    envDir: mode === 'e2e' ? false : undefined,
    define: { 'import.meta.env.LOCAL_GAME_ENABLED': JSON.stringify(local) },
    plugins: [react(), tailwindcss(), local && localGame()],
  }
})
