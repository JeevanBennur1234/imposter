import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, it, expect } from 'vitest'
import { installLocalAudio, localAudio } from '../dev/audio'
import { openDatabase, rpc } from '../dev/database'
import { pendingJoinSchema, roomSchema } from '../src/types/game'

let db: Awaited<ReturnType<typeof openDatabase>>
beforeAll(async () => {
  db = await openDatabase()
  await installLocalAudio(db)
})
afterAll(async () => {
  await db?.close()
})

async function party() {
  const host = randomUUID(),
    guest = randomUUID(),
    outsider = randomUUID()
  const { topic, code } = roomSchema.parse(await rpc(db, host, { action: 'create', name: 'Kim' }))
  const play = (who: string, action: string, extra = {}) =>
    rpc(db, who, { code, round: 0, action, ...extra })
  const join = async (who: string) => {
    const req = pendingJoinSchema.parse(await play(who, 'join', { name: 'Jo' }))
    expect(req.status).toBe('pending')
    const lobby = roomSchema.parse(await play(host, 'sync'))
    await play(host, 'approve', { target: lobby.joinRequests.at(-1)!.id })
    return roomSchema.parse(await play(who, 'join_status'))
  }
  const chat = (who: string, extra = {}) => rpc(db, who, { topic, action: 'list', ...extra }, true)
  const send = (who: string, text: string, id: string = randomUUID()) =>
    chat(who, { action: 'send', text, id, name: 'Forged' })
  return { host, guest, outsider, topic, play, join, chat, send }
}

async function queryAs(who: string, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [who])
    await tx.exec('set local role authenticated')
    return (await tx.query(sql, params)).rows
  })
}

it('blocks outsiders and kicks, preserves names and history, and cascades on final departure', async () => {
  const { host, guest, outsider, topic, play, join, chat, send } = await party()
  const events = 'select * from public.imposter_chat_events'
  await expect(chat(outsider)).rejects.toThrow(/membership/)
  await expect(send(outsider, 'hi')).rejects.toThrow(/membership/)
  expect(await queryAs(outsider, events)).toEqual([])
  await expect(queryAs(host, 'select * from imposter.chat_messages')).rejects.toThrow(/permission/)
  await expect(
    queryAs(host, 'update public.imposter_chat_events set revision=100'),
  ).rejects.toThrow(/permission/)
  const jo = await join(guest)
  const id = randomUUID()
  const msg = await send(guest, '<b>Hi</b>', id)
  expect(msg).toMatchObject({ sender: jo.me, name: 'Jo', text: '<b>Hi</b>', revision: 1 })
  expect(await send(guest, '<b>Hi</b>', id)).toEqual(msg)
  await expect(send(host, 'stolen', id)).rejects.toThrow(/already used/)
  expect(await queryAs(guest, events)).toEqual([{ topic, revision: 1 }])
  await play(host, 'kick', { target: jo.me })
  await expect(chat(guest)).rejects.toThrow(/membership/)
  await expect(send(guest, 'Hi')).rejects.toThrow(/membership/)
  expect(await queryAs(guest, events)).toEqual([])
  await join(outsider)
  expect(await chat(outsider)).toEqual([msg])
  await play(outsider, 'leave')
  await play(host, 'leave')
  for (const table of ['imposter.chat_messages', 'public.imposter_chat_events']) {
    expect((await db.query('select * from ' + table + ' where topic=$1', [topic])).rows).toEqual([])
  }
})

it('validates Unicode length, rejects blanks, charges failed sends separately from game commands', async () => {
  const { host, send, play, chat } = await party()
  for (const invalid of ['', '  \t', 'a'.repeat(501)])
    await expect(send(host, invalid)).rejects.toThrow(/500/)
  await send(host, '😀'.repeat(500))
  for (let i = 0; i < 26; i++) await send(host, 'a')
  await expect(send(host, 'b')).rejects.toThrow(/limit/)
  expect(await chat(host, { after: 25 })).toHaveLength(2)
  expect(await chat(host, { before: 2 })).toHaveLength(1)
  expect(await play(host, 'sync')).toMatchObject({ phase: 'lobby' })
})

it('blocks each player’s own word during secret and discussion', async () => {
  const { host, guest, outsider, play, join, send } = await party()
  await join(guest)
  await join(outsider)
  await play(host, 'start')
  for (const action of ['advance', 'end']) {
    for (const who of [host, guest, outsider]) {
      const room = roomSchema.parse(await play(who, 'sync'))
      await expect(send(who, 'My clue is ' + room.word!.toUpperCase() + '!')).rejects.toThrow(
        /secret word/,
      )
    }
    await play(host, action, { round: 1 })
  }
  await send(host, 'Ready')
})

it('binds voice uploads to the reserving member, releases only posted audio and enforces limits', async () => {
  const { host, guest, outsider, join, chat, topic, play } = await party()
  const jo = await join(guest)
  const id = randomUUID()
  const prepare = { action: 'prepare', id, duration: 60000 }
  const post = { ...prepare, action: 'send' }
  const audio = { mime: 'audio/webm', bytes: new Uint8Array([1, 2, 3]) }
  await expect(chat(outsider, prepare)).rejects.toThrow(/membership/)
  await expect(chat(host, { ...prepare, duration: 60001 })).rejects.toThrow(/60 seconds/)
  await expect(chat(host, { ...prepare, duration: 0 })).rejects.toThrow(/60 seconds/)
  expect(await chat(host, prepare)).toEqual({ uploaded: false })
  expect(await chat(guest)).toEqual([])
  await expect(chat(host, post)).rejects.toThrow(/valid audio/)
  expect(await localAudio(db, guest, topic, id, audio)).toBeNull()
  await expect(localAudio(db, host, topic, id, { ...audio, mime: 'text/html' })).rejects.toThrow(
    /constraint/,
  )
  await expect(
    localAudio(db, host, topic, id, { ...audio, bytes: new Uint8Array(2097153) }),
  ).rejects.toThrow(/constraint/)
  expect(await localAudio(db, host, topic, id, audio)).toBe(true)
  expect(await localAudio(db, guest, topic, id)).toBeNull()
  expect(await chat(host, prepare)).toEqual({ uploaded: true })
  const sent = await chat(host, post)
  expect(sent).toMatchObject({ duration: 60000, revision: 1, text: null })
  expect(await chat(host, post)).toEqual(sent)
  expect(await localAudio(db, host, topic, id, audio)).toBeNull()
  expect(await localAudio(db, guest, topic, id)).toEqual(audio)
  expect(await localAudio(db, outsider, topic, id)).toBeNull()
  await play(host, 'kick', { target: jo.me })
  expect(await localAudio(db, guest, topic, id)).toBeNull()
  await play(host, 'leave')
  expect(
    (await db.query('select * from imposter.local_audio where topic=$1', [topic])).rows,
  ).toHaveLength(0)
})
