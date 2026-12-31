import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { openDatabase, rpc } from '../dev/database'
import { pendingJoinSchema, roomSchema, categories } from '../src/types/game'
import { outcome, timeLeft } from '../src/game/rules'

let db: Awaited<ReturnType<typeof openDatabase>>
beforeAll(async () => {
  db = await openDatabase()
})
afterAll(async () => {
  await db?.close()
})

async function setup(count = 3) {
  const ids = Array.from({ length: 13 }, () => randomUUID())
  const room = roomSchema.parse(await rpc(db, ids[0]!, { action: 'create', name: 'Player' }))
  const call = async (i: number, action: string, props: Record<string, unknown> = {}) =>
    roomSchema.parse(await rpc(db, ids[i]!, { code: room.code, round: 1, action, ...props }))
  const join = async (i: number) => {
    const req = pendingJoinSchema.parse(
      await rpc(db, ids[i]!, { code: room.code, round: 0, action: 'join', name: 'Player' }),
    )
    expect(req.status).toBe('pending')
    const lobby = await call(0, 'sync', { round: 0 })
    const match = lobby.joinRequests.at(-1)!
    await call(0, 'approve', { round: 0, target: match.id })
    return call(i, 'join_status', { round: 0 })
  }
  for (let i = 1; i < count; i++) await join(i)
  return { ids, room, call, join }
}

it('retains the original pairs and exposes the expanded category list', async () => {
  const { rows } = await db.query<{ name: string }>('select name from imposter.categories')
  expect(rows.map((x) => x.name).sort()).toEqual([...categories].sort())
  const legacyPairs = [
    ['Coffee', 'Tea'], ['Beach', 'Swimming Pool'], ['Dog', 'Cat'], ['Pizza', 'Burger'],
    ['Guitar', 'Piano'], ['Winter', 'Summer'], ['Phone', 'Laptop'], ['School', 'College'],
    ['Rain', 'Snow'], ['Book', 'Movie'], ['Mango', 'Banana'], ['Idli', 'Dosa'],
    ['Coke', 'Pepsi'], ['Cake', 'Brownie'], ['Milk', 'Juice'], ['Chips', 'Popcorn'],
    ['Ice Cream', 'Milkshake'], ['Biryani', 'Fried Rice'], ['Lion', 'Tiger'],
    ['Elephant', 'Horse'], ['Monkey', 'Gorilla'], ['Snake', 'Lizard'], ['Eagle', 'Owl'],
    ['Shark', 'Dolphin'], ['Cow', 'Goat'], ['Rabbit', 'Squirrel'], ['Parrot', 'Pigeon'],
    ['Beach', 'Lake'], ['Hospital', 'Clinic'], ['Park', 'Garden'], ['Cinema', 'Theatre'],
    ['Temple', 'Church'], ['Market', 'Mall'], ['Village', 'City'], ['Library', 'Bookshop'],
    ['Hotel', 'Hostel'], ['Phone', 'Tablet'], ['Chair', 'Sofa'], ['Pen', 'Pencil'],
    ['Watch', 'Clock'], ['Bag', 'Wallet'], ['Umbrella', 'Raincoat'], ['Key', 'Lock'],
    ['Mirror', 'Camera'], ['Bottle', 'Glass'], ['Fan', 'AC'], ['Cricket', 'Football'],
    ['Dance', 'Singing'], ['PUBG', 'Free Fire'], ['Netflix', 'YouTube'], ['Chess', 'Ludo'],
    ['Magic', 'Circus'], ['Birthday', 'Wedding'], ['Picnic', 'Camping'],
    ['Gaming', 'Reading'], ['Comedy', 'Horror'],
  ]
  const { rows: saved } = await db.query<{ a: string; b: string }>(
    'select word_a a,word_b b from imposter.word_pairs',
  )
  const canonical = (a: string, b: string) => [a.toLowerCase(), b.toLowerCase()].sort().join('|')
  const savedPairs = new Set(saved.map(({ a, b }) => canonical(a, b)))
  expect(legacyPairs.every(([a, b]) => savedPairs.has(canonical(a!, b!)))).toBe(true)
})
it('protects the private schema and rejects unauthenticated calls', async () => {
  await expect(
    db.transaction(async (tx) => {
      await tx.exec('set local role authenticated')
      await tx.query('select * from imposter.players')
    }),
  ).rejects.toThrow(/permission denied/)
  await expect(
    db.transaction(async (tx) => {
      await tx.exec('set local role anon')
      await tx.query("select public.imposter_game('{}')")
    }),
  ).rejects.toThrow(/permission denied/)
})
it('enforces lobby settings, room capacity, kicks and host transfer', async () => {
  const { ids, call, join, room } = await setup(2)
  const initial = { round: 0 }
  await expect(call(0, 'start', initial)).rejects.toThrow(/More players/)
  await expect(call(0, 'settings', { ...initial, imposters: 2 })).rejects.toThrow(/six players/)
  await expect(call(1, 'settings', { ...initial, minutes: 5 })).rejects.toThrow(/host/)
  await expect(call(0, 'settings', { ...initial, category: 'Bad' })).rejects.toThrow(/Invalid/)
  for (let i = 2; i < 12; i++) await join(i)
  await expect(join(12)).rejects.toThrow(/full/)
  const lobby = await call(0, 'settings', {
    ...initial,
    imposters: 2,
    category: 'Animals',
    minutes: 5,
  })
  expect(lobby.players[11]?.name).toBe('Player 12')
  await call(0, 'kick', { ...initial, target: lobby.players[11]?.id })
  await expect(call(11, 'sync')).rejects.toThrow(/no longer/)
  expect(await rpc(db, ids[0]!, { action: 'leave', code: room.code, round: 0 })).toBeNull()
  expect((await call(1, 'start', initial)).phase).toBe('secret')
  const result = await call(1, 'advance')
  expect(result.milliseconds).toBeGreaterThan(299000)
  await call(1, 'end')
  expect((await call(1, 'close')).result?.spies).toHaveLength(2)
})
it('reveals only personal words and ballots before results, then resets the round', async () => {
  const { call, join } = await setup()
  const secret = await call(0, 'start', { round: 0 })
  const [host, second, third] = secret.players.map((p) => p.id)
  await expect(join(3)).rejects.toThrow(/progress/)
  await expect(call(1, 'advance')).rejects.toThrow(/host/)
  const words = [secret.word, (await call(1, 'sync')).word, (await call(2, 'sync')).word]
  expect(new Set(words).size).toBe(2)
  expect(secret.result).toBeNull()
  await call(0, 'ready')
  await call(1, 'ready')
  expect((await call(2, 'ready')).phase).toBe('discussion')
  await expect(call(1, 'pause')).rejects.toThrow(/host/)
  const paused = await call(0, 'pause')
  expect((await call(0, 'extend')).milliseconds).toBe(paused.milliseconds + 60000)
  expect((await call(0, 'resume')).paused).toBe(false)
  await call(0, 'end')
  await expect(call(0, 'vote', { target: host })).rejects.toThrow(/another/)
  await call(0, 'vote', { target: second })
  await expect(call(0, 'vote', { target: third })).rejects.toThrow(/already/)
  expect(await call(1, 'sync')).toMatchObject({
    voteCount: 1,
    vote: null,
    result: null,
    word: null,
  })
  await Promise.all([call(1, 'vote', { target: host }), call(2, 'vote', { target: second })])
  const end = await call(0, 'sync')
  expect(end.phase).toBe('results')
  expect(outcome(end.result!)).toMatchObject({ top: second, votes: 2 })
  end.players.forEach((p, i) =>
    expect(words[i]).toBe(end.result!.pair[Number(end.result!.spies.includes(p.id))]),
  )
  expect(await call(0, 'again')).toMatchObject({
    round: 2,
    ready: false,
    vote: null,
    phase: 'secret',
    result: null,
  })
  await expect(call(0, 'advance')).rejects.toThrow(/Round changed/)
})
it('expires a deadline without the host, closes early, and returns to lobby', async () => {
  const { room, call } = await setup()
  await call(0, 'start', { round: 0 })
  await call(0, 'advance')
  await db.query("update imposter.rooms set deadline=now()-interval '2 seconds' where code=$1", [
    room.code,
  ])
  expect((await call(2, 'sync')).phase).toBe('voting')
  const result = await call(0, 'close')
  expect(outcome(result.result!)).toEqual({ caught: false, votes: 0, top: null })
  expect(await call(0, 'lobby')).toMatchObject({ phase: 'lobby', word: null, result: null })
})
it('keeps first recipient on a tie and formats the clock', () => {
  expect(
    outcome({
      pair: ['a', 'b'],
      spies: [5],
      ballots: [
        { from: 2, to: 5 },
        { from: 5, to: 2 },
      ],
    }).caught,
  ).toBe(true)
  expect(timeLeft(60001)).toBe('01:01')
  expect(timeLeft(-1)).toBe('00:00')
})
