import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { openDatabase, rpc } from '../dev/database'
import { roomSchema } from '../src/types/game'

let db: Awaited<ReturnType<typeof openDatabase>>
beforeAll(async () => {
  db = await openDatabase()
})
afterAll(async () => {
  await db?.close()
})

async function party() {
  const ids = Array.from({ length: 3 }, () => randomUUID())
  const room = roomSchema.parse(await rpc(db, ids[0]!, { action: 'create', name: 'Host' }))
  const play = (player: number, action: string, props: Record<string, unknown> = {}) =>
    rpc(db, ids[player]!, {
      action,
      code: room.code,
      round: 0,
      ...props,
    })
  await Promise.all([1, 2].map((player) => play(player, 'join', { name: 'Player' + player })))
  return { room, play }
}

async function dealtPair(code: string) {
  const { rows } = await db.query<{
    id: number
    category: string
    difficulty: string
    pair: [string, string]
  }>(
    `select p.id,p.category,p.difficulty,r.pair
     from imposter.room_pair_history h
     join imposter.word_pairs p on p.id=h.pair_id
     join imposter.rooms r on r.code=h.room
     where h.room=$1
       and ((r.pair->>0=p.word_a and r.pair->>1=p.word_b)
         or (r.pair->>0=p.word_b and r.pair->>1=p.word_a))`,
    [code],
  )
  return rows.at(-1)!
}

it('seeds at least 500 unique pairs across meaningful categories and all difficulties', async () => {
  const { rows } = await db.query<{ total: number; categories: number }>(
    `select count(*) total,count(distinct category) filter (where category <> 'Mixed') categories
     from imposter.word_pairs`,
  )
  expect(rows[0]!.total).toBeGreaterThanOrEqual(500)
  expect(rows[0]!.categories).toBeGreaterThanOrEqual(12)
  const { rows: distribution } = await db.query<{ difficulty: string; total: number }>(
    'select difficulty,count(*) total from imposter.word_pairs group by difficulty',
  )
  expect(Object.fromEntries(distribution.map((row) => [row.difficulty, row.total]))).toEqual(
    expect.objectContaining({ Easy: expect.any(Number), Medium: expect.any(Number), Hard: expect.any(Number) }),
  )
  expect(distribution.every((row) => row.total > 0)).toBe(true)
  const { rows: missingLevels } = await db.query(
    `select c.name,difficulty
     from imposter.categories c
     cross join (values('Easy'),('Medium'),('Hard')) levels(difficulty)
     where c.name <> 'Mixed' and not exists (
       select from imposter.word_pairs p
       where p.category=c.name and p.difficulty=levels.difficulty
     )`,
  )
  expect(missingLevels).toHaveLength(0)
  const { rows: duplicatePairs } = await db.query(
    `select 1 from imposter.word_pairs
     group by least(lower(btrim(word_a)),lower(btrim(word_b))),
       greatest(lower(btrim(word_a)),lower(btrim(word_b)))
     having count(*) > 1`,
  )
  expect(duplicatePairs).toHaveLength(0)
})

it('filters by category and difficulty, while Mixed draws across eligible categories', async () => {
  const { room, play } = await party()
  await play(0, 'settings', { category: 'Technology', difficulty: 'Hard' })
  const focused = roomSchema.parse(await play(0, 'start'))
  expect(focused).toMatchObject({ category: 'Technology', difficulty: 'Hard' })
  expect(await dealtPair(room.code)).toMatchObject({ category: 'Technology', difficulty: 'Hard' })

  const mixed = await party()
  await mixed.play(0, 'settings', { category: 'Mixed', difficulty: 'Easy' })
  const state = roomSchema.parse(await mixed.play(0, 'start'))
  const selected = await dealtPair(mixed.room.code)
  expect(state).toMatchObject({ category: 'Mixed', difficulty: 'Easy' })
  expect(selected).toMatchObject({ difficulty: 'Easy' })
  expect(selected.category).not.toBe('Mixed')
})

it('does not repeat eligible pairs until the room exhausts its selected bank', async () => {
  const { room, play } = await party()
  await play(0, 'settings', { category: 'Money & Business', difficulty: 'Easy' })
  const { rows } = await db.query<{ total: number }>(
    `select count(*) total from imposter.word_pairs
     where category='Money & Business' and difficulty='Easy'`,
  )
  const bankSize = rows[0]!.total
  let state = roomSchema.parse(await play(0, 'start'))
  const dealt = [await dealtPair(room.code)]
  for (let round = 1; round < bankSize; round++) {
    await db.query("update imposter.rooms set phase='results' where code=$1", [room.code])
    state = roomSchema.parse(await play(0, 'again', { round: state.round }))
    dealt.push(await dealtPair(room.code))
  }
  expect(new Set(dealt.map((pair) => pair.id)).size).toBe(bankSize)

  await db.query("update imposter.rooms set phase='results' where code=$1", [room.code])
  await play(0, 'again', { round: state.round })
  const afterExhaustion = await dealtPair(room.code)
  expect(dealt.some((pair) => pair.id === afterExhaustion.id)).toBe(true)
  const { rows: history } = await db.query(
    'select pair_id from imposter.room_pair_history where room=$1',
    [room.code],
  )
  expect(history).toHaveLength(1)
})

it('randomizes majority-word order and rejects reversed duplicate pairs', async () => {
  const { room, play } = await party()
  const { rows: seed } = await db.query<{ id: number; word_a: string; word_b: string }>(
    `select id,word_a,word_b from imposter.word_pairs
     where category='Money & Business' and difficulty='Hard' limit 1`,
  )
  const original = seed[0]!
  await db.query(
    `delete from imposter.word_pairs
     where category='Money & Business' and difficulty='Hard' and id<>$1`,
    [original.id],
  )
  await play(0, 'settings', { category: 'Money & Business', difficulty: 'Hard' })
  const orientations = new Set<string>()
  let state = roomSchema.parse(await play(0, 'start'))
  for (let round = 1; round < 40; round++) {
    const pair = await dealtPair(room.code)
    orientations.add(pair.pair.join('|'))
    await db.query("update imposter.rooms set phase='results' where code=$1", [room.code])
    state = roomSchema.parse(await play(0, 'again', { round: state.round }))
  }
  const last = await dealtPair(room.code)
  orientations.add(last.pair.join('|'))
  expect(orientations).toEqual(
    new Set([original.word_a + '|' + original.word_b, original.word_b + '|' + original.word_a]),
  )
  await expect(
    db.query(
      `insert into imposter.word_pairs(category,difficulty,word_a,word_b)
       values('Money & Business','Hard',$1,$2)`,
      [original.word_b, original.word_a],
    ),
  ).rejects.toThrow(/duplicate key/i)
})
