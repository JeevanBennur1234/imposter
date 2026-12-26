import type { Connect, Plugin } from 'vite'
import { z } from 'zod'
import { openDatabase, rpc } from './database.ts'

export function localGame(): Plugin {
  let database: ReturnType<typeof openDatabase> | undefined
  const handle: Connect.NextHandleFunction = async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json' ||
      (req.headers.origin &&
        !['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin))
    ) {
      res.statusCode = 403
      res.end('{}')
      return
    }
    try {
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 4096) throw new Error('Request too large')
      }
      const { identity, command } = z
        .object({ identity: z.uuid(), command: z.object({ action: z.string() }).passthrough() })
        .parse(JSON.parse(raw))
      database ??= openDatabase()
      res.end(JSON.stringify(await rpc(await database, identity, command)))
    } catch (error) {
      const expected = error instanceof Error && 'code' in error && error.code === 'P0001'
      if (!expected) console.error(error)
      res.statusCode = expected ? 400 : 500
      res.end(
        JSON.stringify({
          message: expected
            ? error.message
            : 'Local game server unavailable. Check the Vite terminal.',
        }),
      )
    }
  }
  return {
    name: 'local-game',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__game', handle)
    },
  }
}
