import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { openDatabase, rpc } from '../dev/database'
import { pendingJoinSchema, roomSchema } from '../src/types/game'
import { backendConfig } from '../src/services/config'
let db: Awaited<ReturnType<typeof openDatabase>>
beforeAll(async () => {
  db = await openDatabase()
})
afterAll(async () => {
  await db?.close()
})

async function party() {
  const ids = Array.from({ length: 5 }, () => randomUUID())
  const host = roomSchema.parse(await rpc(db, ids[0]!, { action: 'create', name: 'Host' }))
  const play = (i: number, action: string, extra: Record<string, unknown> = {}) =>
    rpc(db, ids[i]!, { action, round: 0, code: host.code, ...extra })
  const joinAndApprove = async (i: number, name = 'Player' + i) => {
    const req = pendingJoinSchema.parse(await play(i, 'join', { name }))
    expect(req.status).toBe('pending')
    const lobby = roomSchema.parse(await play(0, 'sync'))
    const match = lobby.joinRequests.find((r) => r.name === name)
    expect(match).toBeTruthy()
    await play(0, 'approve', { target: match!.id })
    return roomSchema.parse(await play(i, 'join_status'))
  }
  const one = await joinAndApprove(1)
  const two = await joinAndApprove(2)
  return { host, ids, play, joinAndApprove, one: one!, two: two! }
}

function asPlayer(identity: string, query: string) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [identity])
    await tx.exec('set local role authenticated')
    return (await tx.query(query)).rows
  })
}

it('production cannot silently use the development server', () => {
  expect(backendConfig(false)).toBe('missing')
  expect(backendConfig(true)).toBe('local')
  expect(backendConfig(true, 'https://example.invalid')).toBe('missing')
  expect(backendConfig(false, 'http://example.invalid', 'not-a-key')).toBe('invalid')
})

it('applies RLS for two members and a nonmember, revokes kicked players, and requires host approval to rejoin', async () => {
  const { host, ids, play, one, two } = await party()
  const query = 'select * from public.imposter_events'
  for (const i of [0, 1, 2]) {
    expect(await asPlayer(ids[i]!, query)).toEqual([{ topic: host.topic, revision: 5 }])
    await expect(asPlayer(ids[i]!, 'select * from imposter.players')).rejects.toThrow(
      /permission denied/,
    )
    await expect(asPlayer(ids[i]!, 'select * from imposter.join_requests')).rejects.toThrow(
      /permission denied/,
    )
    await expect(asPlayer(ids[i]!, 'select * from imposter.word_pairs')).rejects.toThrow(
      /permission denied/,
    )
    await expect(asPlayer(ids[i]!, 'select * from imposter.room_pair_history')).rejects.toThrow(
      /permission denied/,
    )
    await expect(asPlayer(ids[i]!, 'select * from imposter.recent_words')).rejects.toThrow(
      /permission denied/,
    )
    await expect(asPlayer(ids[i]!, 'select * from imposter.word_history_owners')).rejects.toThrow(
      /permission denied/,
    )
    await expect(
      asPlayer(ids[i]!, "select imposter.pick_fresh_pair(auth.uid(),'Mixed','Easy')"),
    ).rejects.toThrow(/permission denied/)
    await expect(asPlayer(ids[i]!, 'select * from imposter.rooms')).rejects.toThrow(
      /permission denied/,
    )
    await expect(asPlayer(ids[i]!, 'update public.imposter_events set revision=5')).rejects.toThrow(
      /permission denied/,
    )
  }
  expect(await asPlayer(ids[3]!, query)).toEqual([])
  await expect(play(3, 'sync')).rejects.toThrow(/no longer/)
  await play(1, 'sync')
  expect(await asPlayer(ids[1]!, query)).toEqual([{ topic: host.topic, revision: 5 }])
  await play(0, 'kick', { target: two.me })
  expect(await asPlayer(ids[2]!, query)).toEqual([])

  // Kicked player must request permission again, and remains locked out until approved.
  expect(pendingJoinSchema.parse(await play(2, 'join', { name: 'Back' }))).toEqual({
    status: 'pending',
    code: host.code,
    name: 'Back',
  })
  expect(await asPlayer(ids[2]!, query)).toEqual([])
  await expect(play(2, 'sync')).rejects.toThrow(/no longer/)
  const guestView = roomSchema.parse(await play(1, 'sync'))
  expect(guestView.joinRequests).toEqual([])
  const hostView = roomSchema.parse(await play(0, 'sync'))
  expect(hostView.joinRequests).toHaveLength(1)
  expect(hostView.joinRequests[0]).toMatchObject({ name: 'Back', previouslyRemoved: true })
  const reqId = hostView.joinRequests[0]!.id
  await expect(play(1, 'approve', { target: reqId })).rejects.toThrow(/host/)
  await expect(play(1, 'deny', { target: reqId })).rejects.toThrow(/host/)

  // Deny, re-request, then approve.
  await play(0, 'deny', { target: reqId })
  expect(pendingJoinSchema.parse(await play(2, 'join_status'))).toEqual({
    status: 'denied',
    code: host.code,
    name: 'Back',
  })
  expect(await asPlayer(ids[2]!, query)).toEqual([])
  expect(pendingJoinSchema.parse(await play(2, 'join', { name: 'Back2' })).status).toBe('pending')
  const retryView = roomSchema.parse(await play(0, 'sync'))
  expect(retryView.joinRequests[0]).toMatchObject({ name: 'Back2', previouslyRemoved: true })
  await play(0, 'approve', { target: retryView.joinRequests[0]!.id })
  const rejoined = roomSchema.parse(await play(2, 'join_status'))
  expect(rejoined.players.map((p) => p.name)).toContain('Back2')
  expect(rejoined.me).not.toBe(one.me)
  expect(await asPlayer(ids[2]!, query)).toHaveLength(1)
})

it('elects exactly one replacement, recovers a returning player and keeps a private vote', async () => {
  const { host, play, one, two } = await party()
  await play(0, 'start')
  const round = { round: 1 }
  await play(0, 'advance', round)
  await play(0, 'end', round)
  await play(0, 'vote', { ...round, target: two.me })
  await db.query("update imposter.players set last_seen=now()-interval '46 seconds' where id=$1", [
    host.me,
  ])
  const guests = await Promise.all([play(1, 'sync'), play(2, 'sync')])
  for (const state of guests) {
    const room = roomSchema.parse(state)
    expect(room.hostId).toBe(one.me)
    expect(room.players[0]?.online).toBe(false)
    expect(room.vote).toBeNull()
  }
  expect(await play(0, 'sync')).toMatchObject({ me: host.me, hostId: one.me, vote: two.me })
  await expect(play(0, 'close', round)).rejects.toThrow(/host/)
  expect(await play(1, 'close', round)).toMatchObject({ phase: 'results' })
})

it('keeps secrets out of raw responses and serializes conflicting decisions', async () => {
  const { play, host, one, two } = await party()
  const starts = await Promise.allSettled([play(0, 'start'), play(0, 'start')])
  expect(starts.filter((s) => s.status === 'fulfilled')).toHaveLength(1)
  const me = await play(1, 'sync', { me: host.me, account: host.me })
  expect(me).toStrictEqual(roomSchema.parse(me))
  expect(me).toMatchObject({ me: one.me, result: null })
  const round = { round: 1 }
  await play(0, 'advance', round)
  await play(0, 'end', round)
  const votes = await Promise.allSettled(
    [host.me, two.me].map((target) => play(1, 'vote', { ...round, target })),
  )
  expect(votes.filter((s) => s.status === 'fulfilled')).toHaveLength(1)
  const other = await play(2, 'sync')
  expect(other).toStrictEqual(roomSchema.parse(other))
  expect(other).toMatchObject({ voteCount: 1, vote: null, result: null })
  await expect(play(1, 'close', round)).rejects.toThrow(/host/)
})

it('counts failed joins against the quota and resets after a minute', async () => {
  const { ids, play } = await party()
  for (let i = 0; i < 20; i++)
    await expect(play(3, 'join', { code: 'AAAAAA', name: '' })).rejects.toThrow(/not found|name/)
  await expect(play(3, 'join', { name: 'New' })).rejects.toThrow(/Too many/)
  await db.query("update imposter.limits set opened=now()-interval '61 seconds' where account=$1", [
    ids[3],
  ])
  expect(pendingJoinSchema.parse(await play(3, 'join', { name: 'New' }))).toMatchObject({
    status: 'pending',
    name: 'New',
  })
  // Polling join_status does not trip join/actions quotas.
  for (let i = 0; i < 5; i++) {
    expect(pendingJoinSchema.parse(await play(3, 'join_status')).status).toBe('pending')
  }
  expect(await play(3, 'cancel_join')).toBeNull()
  expect(roomSchema.parse(await play(0, 'sync')).joinRequests).toEqual([])
})

it('clears stale and pre-game pending requests and transfers approval to the new host', async () => {
  const { host, play, one } = await party()
  expect(pendingJoinSchema.parse(await play(3, 'join', { name: 'Stale' })).status).toBe('pending')
  expect(pendingJoinSchema.parse(await play(4, 'join', { name: 'Waiter' })).status).toBe('pending')
  const reqs = roomSchema.parse(await play(0, 'sync')).joinRequests
  const staleId = reqs.find((r) => r.name === 'Stale')!.id
  await db.query(
    "update imposter.join_requests set last_seen=now()-interval '3 minutes' where id=$1",
    [staleId],
  )
  // Host drops offline; new host sees only the active request and can approve/cancel on start.
  await db.query("update imposter.players set last_seen=now()-interval '46 seconds' where id=$1", [
    host.me,
  ])
  const transferred = roomSchema.parse(await play(1, 'sync'))
  expect(transferred.hostId).toBe(one.me)
  expect(transferred.joinRequests.map((r) => r.name)).toEqual(['Waiter'])
  await play(0, 'sync')
  await play(1, 'start')
  await expect(play(4, 'join_status')).rejects.toThrow(/progress/)
})

it('expires abandoned and over-age rooms, removes dependent records and retains active rooms', async () => {
  const stale = await party(),
    old = await party(),
    active = await party()
  await db.query("update imposter.rooms set updated_at=now()-interval '31 minutes' where code=$1", [
    stale.host.code,
  ])
  await db.query("update imposter.rooms set created_at=now()-interval '13 hours' where code=$1", [
    old.host.code,
  ])
  await expect(stale.play(0, 'sync')).rejects.toThrow(/expired/)
  await db.exec('select imposter.cleanup()')
  for (const p of [stale, old]) {
    await expect(p.play(1, 'sync')).rejects.toThrow(/not found/)
    expect(
      (await db.query('select * from imposter.players where room=$1', [p.host.code])).rows,
    ).toHaveLength(0)
    expect(
      (await db.query('select * from public.imposter_events where topic=$1', [p.host.topic])).rows,
    ).toHaveLength(0)
  }
  expect(await active.play(1, 'sync')).toMatchObject({ phase: 'lobby' })
})
