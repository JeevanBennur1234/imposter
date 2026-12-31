import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { openDatabase, rpc } from '../dev/database'
import { roomSchema } from '../src/types/game'
import { getWordMeaning } from '../src/game/meaning'

let db: Awaited<ReturnType<typeof openDatabase>>
beforeAll(async () => {
  db = await openDatabase()
})
afterAll(async () => {
  await db?.close()
})

async function party(host = randomUUID()) {
  const ids = [host, randomUUID(), randomUUID()]
  const room = roomSchema.parse(await rpc(db, ids[0]!, { action: 'create', name: 'Host' }))
  const play = (player: number, action: string, props: Record<string, unknown> = {}) =>
    rpc(db, ids[player]!, {
      action,
      code: room.code,
      round: 0,
      ...props,
    })
  for (const player of [1, 2]) {
    await play(player, 'join', { name: 'Player' + player })
    const lobby = roomSchema.parse(await play(0, 'sync'))
    await play(0, 'approve', { target: lobby.joinRequests[0]!.id })
    roomSchema.parse(await play(player, 'join_status'))
  }
  return { room, play, ids }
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

it('provides offline meanings for every word in the database', async () => {
  const { rows } = await db.query<{ word: string; category: string }>(
    'select word_a word, category from imposter.word_pairs union select word_b word, category from imposter.word_pairs',
  )
  expect(rows.length).toBeGreaterThanOrEqual(2083)
  const missing = rows.filter(({ word, category }) => {
    const explanation = getWordMeaning(word, category)
    return !explanation || explanation.length !== 2 || explanation.some((line) => !line.trim())
  })
  expect(missing).toEqual([])
})

it('normalizes words, handles missing ones, and distinguishes ambiguous terms', () => {
  expect(getWordMeaning('  KALAMKARI  ', 'Indian Culture & Festivals')?.[0]).toMatch(/textile/i)
  expect(getWordMeaning('mouse', 'Animals')?.[0]).toMatch(/rodent/i)
  expect(getWordMeaning('mouse', 'Technology')?.[0]).toMatch(/pointing device/i)
  expect(getWordMeaning('BGP', 'Technology')?.[0]).toMatch(/routing protocol/i)
  expect(getWordMeaning(null)).toBeUndefined()
  expect(getWordMeaning('not-in-the-word-bank')).toBeUndefined()
  expect(getWordMeaning('__proto__')).toBeUndefined()
})

it('seeds at least 3,000 unique pairs across meaningful categories and all difficulties', async () => {
  const { rows } = await db.query<{ total: number; categories: number }>(
    `select count(*) total,count(distinct category) filter (where category <> 'Mixed') categories
     from imposter.word_pairs`,
  )
  expect(rows[0]!.total).toBeGreaterThanOrEqual(3000)
  expect(rows[0]!.categories).toBeGreaterThanOrEqual(12)
  const { rows: distribution } = await db.query<{ difficulty: string; total: number }>(
    'select difficulty,count(*) total from imposter.word_pairs group by difficulty',
  )
  expect(Object.fromEntries(distribution.map((row) => [row.difficulty, row.total]))).toEqual(
    expect.objectContaining({
      Easy: expect.any(Number),
      Medium: expect.any(Number),
      Hard: expect.any(Number),
    }),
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

it('blocks both individual words across consecutive rooms owned by the same account', async () => {
  const host = randomUUID()
  const [a, b] = await Promise.all([party(host), party(host)])
  const [x, y] = await Promise.all([a.play(0, 'start'), b.play(0, 'start')])
  const first = roomSchema.parse(x)
  const second = roomSchema.parse(y)
  expect(first.phase).toBe('secret')
  expect(second.phase).toBe('secret')
  const pairs = await Promise.all([dealtPair(a.room.code), dealtPair(b.room.code)])
  const words = pairs.flatMap((pair) => pair.pair.map((word) => word.trim().toLowerCase()))
  expect(new Set(words).size).toBe(4)
  const { rows } = await db.query('select word_key from imposter.recent_words where account=$1', [
    host,
  ])
  expect(rows).toHaveLength(4)
})

it('excludes the last 500 words and unlocks a pair only after 250 intervening deals at every difficulty', async () => {
  // A singleton category lets us verify the exact cooldown boundary, rather than
  // relying on a random repeat. Mixed still exercises the real expanded bank.
  await db.exec(`
    insert into imposter.categories(name,pairs) values ('__history_test','[]'::jsonb);
    insert into imposter.word_pairs(category,difficulty,word_a,word_b) values
      ('__history_test','Easy','history easy one','history easy two'),
      ('__history_test','Medium','history medium one','history medium two'),
      ('__history_test','Hard','history hard one','history hard two');
    do $$
    declare
      owner_id uuid;
      level text;
      chosen imposter.word_pairs;
      original imposter.word_pairs;
      recent text[];
      a text;
      b text;
      i integer;
      history_count integer;
    begin
      foreach level in array array['Easy','Medium','Hard'] loop
        owner_id := gen_random_uuid();
        original := imposter.pick_fresh_pair(owner_id,'__history_test',level);
        recent := array[lower(original.word_a),lower(original.word_b)];
        for i in 1..250 loop
          chosen := imposter.pick_fresh_pair(owner_id,'Mixed',level);
          a := lower(btrim(chosen.word_a));
          b := lower(btrim(chosen.word_b));
          if a=any(recent) or b=any(recent) then
            raise exception 'Repeated word at round %, difficulty %',i,level;
          end if;
          recent := array_append(array_append(recent,a),b);
          if cardinality(recent)>500 then recent := recent[3:502]; end if;
          if i=249 then
            begin
              perform imposter.pick_fresh_pair(owner_id,'__history_test',level);
              raise exception 'Pair became available too early';
            exception when raise_exception then
              if sqlerrm not like 'No fresh word pairs remain%' then raise; end if;
            end;
          end if;
        end loop;
        chosen := imposter.pick_fresh_pair(owner_id,'__history_test',level);
        if chosen.id<>original.id then raise exception 'Wrong cooldown boundary'; end if;
        select count(*) into history_count from imposter.recent_words where account=owner_id;
        if history_count<>500 then raise exception 'Unexpected retained history size'; end if;
      end loop;
    end $$;
    delete from imposter.word_pairs where category='__history_test';
    delete from imposter.categories where name='__history_test';
  `)
}, 300000)

it('never silently repeats words when a narrow category is exhausted', async () => {
  const { room, play, ids } = await party()
  const host = ids[0]!
  const { rows } = await db.query<{ a: string; b: string }>(`
    select lower(btrim(word_a)) a,lower(btrim(word_b)) b from imposter.word_pairs
    where category='Money & Business' and difficulty='Hard' limit 1`)
  const { a, b } = rows[0]!
  // Simulate having recently dealt every other eligible word, leaving one pair.
  await db.query('insert into imposter.word_history_owners(account,deal_no) values($1,1)', [host])
  await db.query(
    `
    insert into imposter.recent_words(account,word_key,deal_no)
    select $1,w,1 from (
      select lower(btrim(word_a)) w from imposter.word_pairs where category='Money & Business' and difficulty='Hard'
      union
      select lower(btrim(word_b)) w from imposter.word_pairs where category='Money & Business' and difficulty='Hard'
    ) words where w not in ($2,$3)`,
    [host, a, b],
  )
  await play(0, 'settings', { category: 'Money & Business', difficulty: 'Hard' })
  const state = roomSchema.parse(await play(0, 'start'))
  await db.query("update imposter.rooms set phase='results' where code=$1", [room.code])
  await expect(play(0, 'again', { round: state.round })).rejects.toThrow(
    /No fresh word pairs remain/,
  )
  const stored = await db.query<{ phase: string; round_no: number }>(
    'select phase,round_no from imposter.rooms where code=$1',
    [room.code],
  )
  expect(stored.rows[0]).toMatchObject({ phase: 'results', round_no: state.round })
  // An exhausted category must not prevent choosing a different category.
  await play(0, 'lobby', { round: state.round })
  await play(0, 'settings', { round: state.round, category: 'Mixed' })
  expect(await play(0, 'start', { round: state.round })).toMatchObject({ phase: 'secret' })
})

it('randomizes majority-word order and rejects reversed duplicate pairs', async () => {
  const { rows: seed } = await db.query<{ word_a: string; word_b: string }>(
    "select word_a,word_b from imposter.word_pairs where category='Money & Business' and difficulty='Hard' limit 1",
  )
  const original = seed[0]!
  await expect(
    db.query(
      'insert into imposter.word_pairs(category,difficulty,word_a,word_b) values($1,$2,$3,$4)',
      ['Money & Business', 'Hard', original.word_b, original.word_a],
    ),
  ).rejects.toThrow(/duplicate key/i)

  const { room, play, ids } = await party()
  const orientations = new Set<boolean>()
  let state = roomSchema.parse(await play(0, 'start'))
  for (let round = 1; round <= 30; round++) {
    const deal = await db.query<{ pair: [string, string]; word_a: string }>(
      `
      select r.pair,p.word_a from imposter.rooms r join imposter.word_pairs p on
       ((r.pair->>0=p.word_a and r.pair->>1=p.word_b) or (r.pair->>0=p.word_b and r.pair->>1=p.word_a))
      where r.code=$1`,
      [room.code],
    )
    const pair = deal.rows[0]!
    orientations.add(pair.pair[0] === pair.word_a)
    if (round < 30) {
      await db.query("update imposter.rooms set phase='results' where code=$1", [room.code])
      state = roomSchema.parse(await play(0, 'again', { round: state.round }))
    }
  }
  expect(orientations).toEqual(new Set([true, false]))
  const history = await db.query('select word_key from imposter.recent_words where account=$1', [
    ids[0],
  ])
  expect(history.rows).toHaveLength(60)
})
