export function formatCode(code: string) {
  return code.slice(0, 3) + '-' + code.slice(3)
}
export function cleanCode(value: string) {
  return value.toUpperCase().replace(/[-\s]/g, '')
}
export function invite(code: string) {
  return location.origin + location.pathname + '?room=' + code
}
export function invitedCode() {
  const value = cleanCode(new URLSearchParams(location.search).get('room') ?? '')
  return /^[A-Z0-9]{6}$/.test(value) ? value : ''
}

export function clearInvite() {
  const url = new URL(location.href)
  url.searchParams.delete('room')
  history.replaceState(null, '', url)
}
const key = 'imposter.room.v1.' + (import.meta.env.VITE_SUPABASE_URL || 'local')
export function savedCode() {
  try {
    return sessionStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
export function saveCode(code: string) {
  if (code) sessionStorage.setItem(key, code)
  else sessionStorage.removeItem(key)
}
export function identity() {
  const id = sessionStorage.getItem('imposter.identity') ?? crypto.randomUUID()
  sessionStorage.setItem('imposter.identity', id)
  return id
}
