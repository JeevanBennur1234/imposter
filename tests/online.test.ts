import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { openDatabase, rpc } from '../dev/database'
import { roomSchema } from '../src/types/game'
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
  const [one, two] = await Promise.all(
    [1, 2].map((i) => play(i, 'join', { name: 'Player' + i }).then((x) => roomSchema.parse(x))),
  )
  return { host, ids, play, one: one!, two: two! }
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

it('applies RLS for two members and a nonmember, and revokes kicked players immediately', async () => {
  const { host, ids, play, two } = await party()
  const query = 'select * from public.imposter_events'
  for (const i of [0, 1, 2]) {
    expect(await asPlayer(ids[i]!, query)).toEqual([{ topic: host.topic, revision: 3 }])
    await expect(asPlayer(ids[i]!, 'select * from imposter.players')).rejects.toThrow(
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
  expect(await asPlayer(ids[1]!, query)).toEqual([{ topic: host.topic, revision: 3 }])
  await play(0, 'kick', { target: two.me })
  expect(await asPlayer(ids[2]!, query)).toEqual([])
  await expect(play(2, 'join', { name: 'Back' })).rejects.toThrow(/removed/)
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
  expect(await play(3, 'join', { name: 'New' })).toMatchObject({ phase: 'lobby' })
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
