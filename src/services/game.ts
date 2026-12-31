import { pendingJoinSchema, roomSchema, type Command } from '../types/game'
import { identity } from '../utils/session'
import { backendConfig } from './config'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const backend = backendConfig(import.meta.env.LOCAL_GAME_ENABLED, url, key)
export const local = backend === 'local'

export async function callLocal(command: unknown, endpoint = '/__game'): Promise<unknown> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: identity(), command }),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Configure Supabase before deploying, or start the local Vite server.')
  const data = await response.json()
  if (!response.ok) throw new Error(data.message ?? 'Local game unavailable.')
  return data
}
export async function request(command: Command) {
  if (backend === 'missing' || backend === 'invalid')
    throw new Error('Set both Supabase variables in .env.local and restart Vite.')
  const response = local
    ? await callLocal(command)
    : await (await import('./supabase')).callSupabase(command)
  if (
    response &&
    typeof response === 'object' &&
    'error' in response &&
    typeof response.error === 'string'
  )
    throw new Error(response.error)
  if ((command.action === 'leave' || command.action === 'cancel_join') && response === null)
    return null
  if (command.action === 'join' || command.action === 'join_status') {
    const pending = pendingJoinSchema.safeParse(response)
    if (pending.success) return pending.data
  }
  const parsed = roomSchema.safeParse(response)
  if (!parsed.success) throw new Error('Unexpected game response. Check the database migrations.')
  return parsed.data
}
