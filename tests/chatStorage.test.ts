import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { openDatabase, rpc } from '../dev/database'
import { pendingJoinSchema, roomSchema } from '../src/types/game'

// Exercise the hosted branch of the actual migration, including its policies,
// without needing Supabase credentials, a network connection or a real bucket.
it('restricts Storage access, verifies metadata and only collects abandoned uploads', async () => {
  const db = await openDatabase(async (db) => {
    await db.exec(`
     create role service_role;
     create schema storage;
     create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
     create table storage.objects(bucket_id text,name text primary key,owner_id text,metadata jsonb,created_at timestamptz default now());
     alter table storage.objects enable row level security;
     grant usage on schema storage to authenticated;
     grant select,insert on storage.objects to authenticated;
   `)
  })
  try {
    const host = randomUUID(),
      guest = randomUUID(),
      outsider = randomUUID()
    const { topic, code } = roomSchema.parse(
      await rpc(db, host, { action: 'create', name: 'Host' }),
    )
    const req = pendingJoinSchema.parse(await rpc(db, guest, { action: 'join', code, name: 'Jo' }))
    expect(req.status).toBe('pending')
    const lobby = roomSchema.parse(await rpc(db, host, { action: 'sync', code, round: 0 }))
    await rpc(db, host, {
      action: 'approve',
      code,
      round: 0,
      target: lobby.joinRequests[0]!.id,
    })
    const jo = roomSchema.parse(await rpc(db, guest, { action: 'join_status', code, round: 0 }))
    const id = randomUUID(),
      path = topic + '/' + id
    const post = (action: string) => rpc(db, host, { topic, id, duration: 1500, action }, true)
    const asUser = (who: string, sql: string, args: unknown[] = []) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [who])
        await tx.exec('set local role authenticated')
        return (await tx.query(sql, args)).rows
      })
    const insert = (who: string, name = path) =>
      asUser(
        who,
        "insert into storage.objects(bucket_id,name,owner_id) values('imposter-voice',$1,$2)",
        [name, who],
      )
    const read = (who: string) => asUser(who, 'select name from storage.objects')
    const orphans = () =>
      db.query('select * from public.imposter_orphan_audio()').then((r) => r.rows)
    await expect(asUser(host, 'select * from public.imposter_orphan_audio()')).rejects.toThrow(
      /permission/,
    )
    await expect(insert(host)).rejects.toThrow(/row-level security/)
    await post('prepare')
    for (const who of [outsider, guest])
      await expect(insert(who)).rejects.toThrow(/row-level security/)
    for (const name of [path + '/file', 'invalid', topic + '/' + randomUUID()])
      await expect(insert(host, name)).rejects.toThrow(/row-level security/)
    await insert(host)
    expect(await read(guest)).toEqual([])
    for (const [mimetype, size, owner] of [
      ['text/html', 50, host],
      ['audio/mp4', 2097153, host],
      ['audio/webm', 0, host],
      ['audio/webm', 12, guest],
    ]) {
      await db.query('update storage.objects set owner_id=$1, metadata=$2', [
        owner,
        JSON.stringify({ mimetype, size }),
      ])
      await expect(post('send')).rejects.toThrow(/valid audio/)
    }
    await db.query('update storage.objects set owner_id=$1,metadata=$2', [
      host,
      JSON.stringify({ mimetype: 'audio/mp4', size: 2097152 }),
    ])
    await post('send')
    expect(await read(guest)).toEqual([{ name: path }])
    expect(await read(outsider)).toEqual([])
    await rpc(db, host, { action: 'kick', code, round: 0, target: jo.me })
    expect(await read(guest)).toEqual([])
    await db.exec("update storage.objects set created_at=now()-interval '1 hour'")
    expect(await orphans()).toEqual([])
    await rpc(db, host, { action: 'leave', code, round: 0 })
    await db.exec(
      "insert into storage.objects(bucket_id,name) values('imposter-voice','recent'),('other','unrelated')",
    )
    expect(await orphans()).toEqual([{ path }])
  } finally {
    await db.close()
  }
}, 30000)
