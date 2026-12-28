// Runs the real migrations on an in-process Postgres (PGlite), with the few
// Supabase objects they depend on. Used by automated tests only.
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

export async function createDb() {
  const db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`)
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const f of readdirSync(dir).sort()) {
    try { await db.exec(readFileSync(new URL(f, dir), 'utf8')) }
    catch (e: any) { throw new Error(`${f}: ${e.message} (at ${e.position ?? '?'}) ${e.where ?? ''}`) }
  }
  return db
}

export type Who = { sub: string; session_id: string } | 'anon' | 'service'

/** Runs one statement as a signed-in user, the public, or the server. */
export async function as(db: PGlite, who: Who, sql: string, params: unknown[] = []): Promise<any[]> {
  return db.transaction(async (tx) => {
    const role = who === 'anon' ? 'anon' : who === 'service' ? 'service_role' : 'authenticated'
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [typeof who === 'object' ? JSON.stringify(who) : ''])
    await tx.exec(`set local role ${role}`)
    return (await tx.query(sql, params)).rows as any[]
  })
}

/** Calls a function by name with positional arguments and returns its value. */
export async function call(db: PGlite, who: Who, fn: string, ...args: unknown[]): Promise<any> {
  const rows = await as(db, who, `select ${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as v`, args)
  return rows[0]?.v
}

export async function account(db: PGlite, role: string, username: string, link: string | null) {
  const sub = randomUUID(), session_id = randomUUID()
  await db.query('insert into auth.users (id, email) values ($1, $2)', [sub, `${sub}@accounts.test`])
  await call(db, 'service', 'srv_create_profile', sub, role, username, username, link, null)
  await call(db, 'service', 'srv_open_session', sub, session_id)
  return { sub, session_id }
}
