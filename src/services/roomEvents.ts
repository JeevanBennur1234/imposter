import type { SupabaseClient } from '@supabase/supabase-js'

// Joining a websocket channel can finish before Postgres starts delivering changes.
export function subscribeRoom(
  client: SupabaseClient,
  topic: string,
  update: (event: unknown) => void,
  status: (ready: boolean) => void,
  chat = false,
) {
  let closed = false
  const channel = client
    .channel((chat ? 'imposter-chat:' : 'imposter:') + topic)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: chat ? 'imposter_chat_events' : 'imposter_events',
        filter: 'topic=eq.' + topic,
      },
      (payload) => {
        if (!closed) update(payload.new)
      },
    )
    .on('system', {}, ({ extension, status: state }) => {
      if (!closed && extension === 'postgres_changes') status(state === 'ok')
    })
    .subscribe((state) => {
      if (!closed && state !== 'SUBSCRIBED') status(false)
    })
  return () => {
    closed = true
    void client.removeChannel(channel)
  }
}
