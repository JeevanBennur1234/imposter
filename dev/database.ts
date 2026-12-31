import { PGlite } from '@electric-sql/pglite'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Only the Supabase authentication context is emulated. Run the actual migrations.
export async function openDatabase(setup?: (db: PGlite) => Promise<void>) {
  const database = new PGlite()
  await database.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
 `)
  await setup?.(database)
  const dir = join(process.cwd(), 'supabase', 'migrations')
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    await database.exec(await readFile(join(dir, file), 'utf8'))
  }
  return database
}

export async function rpc(database: PGlite, identity: string, command: unknown, chat = false) {
  const result = await database.transaction(async (transaction) => {
    await transaction.query("select set_config('request.jwt.claim.sub',$1,true)", [identity])
    await transaction.exec('set local role authenticated')
    const { rows } = await transaction.query<{ room: unknown }>(
      chat
        ? 'select public.imposter_chat($1::jsonb) as room'
        : 'select public.imposter_game($1::jsonb) as room',
      [JSON.stringify(command)],
    )
    return rows[0]?.room
  })
  if (result && typeof result === 'object' && 'error' in result) {
    throw Object.assign(new Error(String(result.error)), { code: 'P0001' })
  }
  return result
}
