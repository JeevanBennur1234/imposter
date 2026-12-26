export function backendConfig(dev: boolean, url?: string, key?: string) {
  if (!url && !key && dev) return 'local'
  if (!url || !key) return 'missing'
  if (
    !URL.canParse(url) ||
    new URL(url).protocol !== 'https:' ||
    new URL(url).origin !== url.replace(/\/$/, '') ||
    !key.startsWith('sb_publishable_')
  )
    return 'invalid'
  return 'supabase'
}
