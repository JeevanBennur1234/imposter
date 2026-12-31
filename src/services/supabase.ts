import { subscribeRoom } from './roomEvents'
import { createClient } from '@supabase/supabase-js'
import { identity } from '../utils/session'
import type { Command } from '../types/game'

function connect() {
  const url = import.meta.env.VITE_SUPABASE_URL
  return createClient(url, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storage: sessionStorage,
      storageKey: 'imposter.auth.' + new URL(url).host + '.' + identity(),
      detectSessionInUrl: false,
    },
  })
}
let client: ReturnType<typeof connect> | undefined
export async function callSupabase(command: Command) {
  client ??= connect()
  const { data, error } = await client.auth.getSession()
  if (error) throw new Error('Could not restore your sign-in. Retry when connected.')
  if (!data.session) {
    if (command.action !== 'create' && command.action !== 'join')
      throw new Error('Session expired. Return to the lobby to join again.')
    const login = await client.auth.signInAnonymously()
    if (login.error)
      throw new Error(
        'Guest sign-in failed. Check your connection, sign-in limits and Supabase anonymous sign-ins.',
      )
  }
  const response = await client
    .rpc('imposter_game', { command })
    .abortSignal(AbortSignal.timeout(12000))
  if (response.error) {
    throw new Error('Cannot reach the game. Check your connection and Supabase configuration.')
  }
  return response.data as unknown
}

export function roomClient() {
  if (!client) throw new Error('Missing session.')
  return client
}

// Never accept game data from a notification. Fetch a fresh, caller-scoped snapshot.
export function watchRoom(
  topic: string,
  refresh: () => void,
  status: (ready: boolean) => void,
  chat = false,
) {
  return subscribeRoom(
    roomClient(),
    topic,
    refresh,
    (ready) => {
      status(ready)
      if (ready) refresh()
    },
    chat,
  )
}
