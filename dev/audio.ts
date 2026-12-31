import type { PGlite } from '@electric-sql/pglite'
import type { Connect } from 'vite'
import { z } from 'zod'

// Vite only. Keep bytes in PGlite so room cascades also reclaim audio locally.
export async function installLocalAudio(db: PGlite) {
  await db.exec(`
    create table imposter.local_audio(
      topic uuid, id uuid, owner uuid not null,
      mime text not null check(mime in ('audio/webm','audio/mp4','audio/ogg')),
      bytes bytea not null check(octet_length(bytes) between 1 and 2097152),
      primary key(topic,id),
      foreign key(topic,id) references imposter.chat_messages on delete cascade
    );
    alter table imposter.local_audio enable row level security;
    create or replace function imposter.audio_uploaded(path text, caller uuid) returns boolean
    language sql stable set search_path='' as $$
      select exists(select from imposter.local_audio a where a.owner=caller
        and a.topic=split_part(path,'/',1)::uuid and a.id=split_part(path,'/',2)::uuid);
    $$;
  `)
}

export async function localAudio(
  db: PGlite,
  who: string,
  topic: string,
  id: string,
  upload?: { mime: string; bytes: Uint8Array },
) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [who])
    const access = await tx.query<{ ok: boolean }>('select imposter.audio_access($1,$2) ok', [
      topic + '/' + id,
      !!upload,
    ])
    if (!access.rows[0]?.ok) return null
    if (upload) {
      await tx.query(
        'insert into imposter.local_audio values($1,$2,$3,$4,$5) on conflict do nothing',
        [topic, id, who, upload.mime, upload.bytes],
      )
      return true
    }
    const result = await tx.query<{ mime: string; bytes: Uint8Array }>(
      'select mime,bytes from imposter.local_audio where topic=$1 and id=$2',
      [topic, id],
    )
    return result.rows[0]
  })
}

export function audioHandler(database: () => Promise<PGlite>): Connect.NextHandleFunction {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const { origin, host } = req.headers
      if (
        (origin && origin !== 'http://' + host && origin !== 'https://' + host) ||
        (req.method !== 'PUT' && req.method !== 'GET')
      ) {
        res.writeHead(403).end()
        return
      }
      const parts = (req.url ?? '').slice(1).split('/')
      const [who, topic, id] = z
        .tuple([z.uuid(), z.uuid(), z.uuid()])
        .parse([req.headers['x-identity'], ...parts])
      let upload
      if (req.method === 'PUT') {
        const mime = z
          .enum(['audio/webm', 'audio/mp4', 'audio/ogg'])
          .parse(req.headers['content-type'])
        const chunks: Buffer[] = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > 2097152) {
            res.writeHead(413).end()
            return
          }
          chunks.push(chunk)
        }
        const bytes = Buffer.concat(chunks)
        const signature =
          mime === 'audio/mp4'
            ? bytes.toString('ascii', 4, 8) === 'ftyp'
            : mime === 'audio/ogg'
              ? bytes.toString('ascii', 0, 4) === 'OggS'
              : bytes.toString('hex', 0, 4) === '1a45dfa3'
        if (!signature) {
          res.writeHead(415).end()
          return
        }
        upload = { mime, bytes }
      }
      const result = await localAudio(await database(), who, topic, id, upload)
      if (!result) res.writeHead(403).end()
      else if (result === true) res.writeHead(204).end()
      else res.writeHead(200, { 'Content-Type': result.mime }).end(result.bytes)
    } catch {
      res.writeHead(400).end()
    }
  }
}
