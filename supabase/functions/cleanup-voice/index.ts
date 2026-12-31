// Only Cron's dedicated token authorizes this endpoint. Never accept paths,
// database credentials or a destination URL from the request.
import { timingSafeEqual } from 'node:crypto'

Deno.serve(async (req) => {
  const secret = Deno.env.get('CLEANUP_TOKEN')
  const provided = req.headers.get('x-cleanup-token') ?? ''
  const encode = new TextEncoder()
  const actual = encode.encode(provided)
  const expected = encode.encode(secret)
  if (
    req.method !== 'POST' ||
    !secret ||
    secret.length < 32 ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  ) {
    return new Response('Forbidden', { status: 403 })
  }

  const url = Deno.env.get('SUPABASE_URL')
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? legacy
  if (!url || !key) return new Response('Missing server configuration', { status: 500 })
  const headers = {
    apikey: key,
    ...(key === legacy ? { Authorization: 'Bearer ' + key } : {}),
    'Content-Type': 'application/json',
  }
  try {
    const list = await fetch(url + '/rest/v1/rpc/imposter_orphan_audio', {
      headers,
      method: 'POST',
      body: '{}',
      signal: AbortSignal.timeout(10000),
    })
    if (!list.ok) throw new Error('List failed')
    const rows: { path: string }[] = await list.json()
    if (rows.length) {
      const result = await fetch(url + '/storage/v1/object/imposter-voice', {
        headers,
        method: 'DELETE',
        body: JSON.stringify({ prefixes: rows.map((row) => row.path) }),
        signal: AbortSignal.timeout(15000),
      })
      if (!result.ok) throw new Error('Removal failed')
      await result.body?.cancel()
    }
    return Response.json({ requested: rows.length })
  } catch {
    return new Response('Voice cleanup failed', { status: 502 })
  }
})
