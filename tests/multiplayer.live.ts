import { subscribeRoom } from '../src/services/roomEvents'
import { createClient } from '@supabase/supabase-js'
import { expect, it } from 'vitest'
import { pendingJoinSchema, roomSchema, type Room } from '../src/types/game'
import { outcome } from '../src/game/rules'
import { liveConfig } from './liveConfig'

it('verifies hosted Auth, Realtime, RLS, concurrency, private ballots and consecutive rounds', async () => {
  const { url, key } = liveConfig()
  const connect = () =>
    createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    })
  const members = [connect(), connect(), connect(), connect()] as const
  const [host, one, two, outsider] = members
  type Client = typeof host
  let code = ''
  let round = 0
  async function raw(client: Client, action: string, params: Record<string, unknown> = {}) {
    const { error, data } = await client
      .rpc('imposter_game', { command: { code, round, action, ...params } })
      .abortSignal(AbortSignal.timeout(12000))
    if (error)
      throw new Error('Hosted RPC failed (' + error.code + '). Check grants and migrations.')
    return data
  }
  async function play(
    client: Client,
    action: string,
    params: Record<string, unknown> = {},
  ): Promise<Room> {
    const data = await raw(client, action, params)
    if (data?.error) throw new Error(data.error)
    const room = roomSchema.parse(data)
    // Extra JSON fields, even ones the UI would discard, are a regression.
    expect(Object.keys(room).sort()).toEqual(Object.keys(data).sort())
    for (const p of data.players) expect(Object.keys(p).sort()).toEqual(['id', 'name', 'online'])
    return room
  }
  const events: unknown[] = []
  try {
    const sessions = await Promise.all(
      members.map(async (c) => {
        const { data, error } = await c.auth.signInAnonymously()
        if (error || !data.session)
          throw new Error('Guest sign-in failed. Check anonymous sign-ins and rate limits.')
        return data.session
      }),
    )
    expect(new Set(sessions.map((s) => s.user.id)).size).toBe(4)
    const initial = await play(host, 'create', { name: 'A' })
    code = initial.code
    const topic = initial.topic
    const outsiderEvents: unknown[] = []
    const listen = (client: Client, received: unknown[]) =>
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Postgres change subscription timed out')),
          20000,
        )
        subscribeRoom(
          client,
          topic,
          (event) => received.push(event),
          (ready) => {
            if (ready) {
              clearTimeout(timer)
              resolve()
            }
          },
        )
      })
    await Promise.all([listen(host, events), listen(outsider, outsiderEvents)])
    const joinAndApprove = async (client: Client, name: string) => {
      const req = pendingJoinSchema.parse(await raw(client, 'join', { name }))
      expect(req.status).toBe('pending')
      const lobbyState = await play(host, 'sync')
      const match = lobbyState.joinRequests.find((r) => r.name === name)
      expect(match).toBeTruthy()
      await play(host, 'approve', { target: match!.id })
      return play(client, 'join_status')
    }
    const b = await joinAndApprove(one, 'B')
    const c = await joinAndApprove(two, 'C')
    await expect.poll(() => events.length, { timeout: 15000 }).toBeGreaterThanOrEqual(2)
    for (const event of events) expect(event).toStrictEqual({ topic, revision: expect.any(Number) })
    const lobby = await play(host, 'sync')
    expect(lobby.players).toHaveLength(3)
    expect(new Set([initial.me, b.me, c.me]).size).toBe(3)
    for (const client of members) {
      const read = await client.from('imposter_events').select('*').eq('topic', topic)
      expect(read.error).toBeNull()
      expect(read.data).toHaveLength(client === outsider ? 0 : 1)
      const hidden = await client.schema('imposter').from('players').select('id').limit(1)
      expect(['42501', 'PGRST106']).toContain(hidden.error?.code)
    }
    expect((await raw(outsider, 'sync')).error).toMatch(/no longer/)
    expect((await raw(one, 'start')).error).toMatch(/host/)
    const start = await play(host, 'start')
    round = start.round
    const others = await Promise.all([play(one, 'sync', { me: initial.me }), play(two, 'sync')])
    const views = [start, ...others]
    expect(views[1]?.me).toBe(b.me)
    expect(new Set(views.map((v) => v.word)).size).toBe(2)
    for (const view of views) expect(view.result).toBeNull()
    await Promise.all([host, one, two].map((p) => play(p, 'ready')))
    const clocks = await Promise.all(
      [host, one, two].map(async (p) => {
        const t = Date.now()
        const v = await play(p, 'sync')
        expect(v.phase).toBe('discussion')
        return v.milliseconds + (t + Date.now()) / 2
      }),
    )
    expect(Math.max(...clocks) - Math.min(...clocks)).toBeLessThan(2500)
    const paused = await play(host, 'pause')
    expect((await play(one, 'sync')).milliseconds).toBe(paused.milliseconds)
    await play(host, 'resume')
    await play(host, 'end')
    const ballots = await Promise.all([b.me, c.me].map((target) => raw(host, 'vote', { target })))
    expect(ballots.filter((x) => x.error)).toHaveLength(1)
    expect(await play(one, 'sync')).toMatchObject({
      vote: null,
      voteCount: 1,
      result: null,
      word: null,
    })
    expect((await raw(two, 'close')).error).toMatch(/host/)
    await Promise.all([one, two].map((p) => play(p, 'vote', { target: initial.me })))
    const end = await play(host, 'sync')
    expect(end.result?.ballots).toHaveLength(3)
    expect(outcome(end.result!).top).toBe(initial.me)
    for (const view of views)
      expect(view.word === end.result!.pair[Number(end.result!.spies.includes(view.me))]).toBe(true)
    expect(outsiderEvents).toHaveLength(0)
    const again = await play(host, 'again')
    expect(again).toMatchObject({
      round: round + 1,
      phase: 'secret',
      result: null,
      vote: null,
      ready: false,
    })
    round = again.round
    await play(host, 'advance')
    await play(host, 'end')
    await play(host, 'close')
    await play(host, 'lobby')
    await host.removeAllChannels()
    // Keep B active across the disconnect threshold. No database clock manipulation.
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10000))
      await play(one, 'sync')
    }
    const transferred = await play(one, 'sync')
    expect(transferred.hostId).toBe(b.me)
    expect(transferred.players.find((p) => p.id === initial.me)?.online).toBe(false)
    const restored = connect()
    const session = sessions[0]!
    const resume = await restored.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    })
    expect(resume.error === null).toBe(true)
    expect(await play(restored, 'sync')).toMatchObject({ me: initial.me, hostId: b.me })
    expect((await raw(restored, 'settings', { minutes: 2 })).error).toMatch(/host/)
    await raw(restored, 'leave')
    expect((await host.from('imposter_events').select('topic').eq('topic', topic)).data).toEqual([])
    await play(two, 'sync')
    await raw(one, 'leave')
    expect((await play(two, 'sync')).hostId).toBe(c.me)
    await raw(two, 'leave')
    code = ''
  } finally {
    // Best effort for failed checks. Unfinished rounds also expire server-side.
    if (code) for (const player of members.slice(0, 3)) await raw(player, 'leave').catch(() => {})
    await Promise.all(
      members.map(async (c) => {
        await c.removeAllChannels()
        await c.auth.signOut({ scope: 'local' })
      }),
    )
  }
})
