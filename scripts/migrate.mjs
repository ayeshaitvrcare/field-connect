// Applies pending files from supabase/migrations, each in its own transaction.
import { readdirSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import pg from 'pg'
import { need } from './env.mjs'

const url = new URL(need('SUPABASE_DB_URL'))
const db = new pg.Client({ connectionString: url.href, ssl: url.hostname === 'localhost' ? false : { rejectUnauthorized: false } })
await db.connect()
try {
  const { rows: [{ tracked, foreign }] } = await db.query(`select to_regclass('app.schema_migrations') is not null as tracked,
    (select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') as foreign`)
  const done = tracked ? (await db.query('select name from app.schema_migrations')).rows.map((r) => r.name) : []
  if (!tracked && foreign > 0) throw new Error(`This database already has ${foreign} tables that this app did not create. Use an empty project.`)
  const dir = new URL('../supabase/migrations/', import.meta.url)
  const pending = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().filter((f) => !done.includes(f))
  if (!pending.length) console.log('Database is up to date.')
  else {
    console.log(`Target: ${url.username}@${url.hostname}\nPending:\n  ${pending.join('\n  ')}`)
    if (!process.argv.includes('--yes')) {
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      const ok = (await rl.question('Apply to this database? (yes/no) ')).trim().toLowerCase() === 'yes'
      rl.close()
      if (!ok) process.exit(0)
    }
    for (const f of pending) {
      await db.query('begin')
      await db.query(readFileSync(new URL(f, dir), 'utf8'))
      await db.query('create table if not exists app.schema_migrations (name text primary key, applied_at timestamptz not null default now())')
      await db.query('insert into app.schema_migrations (name) values ($1)', [f])
      await db.query('commit')
      console.log(`Applied ${f}`)
    }
  }
  await db.query(`notify pgrst, 'reload schema'`)
} catch (e) {
  await db.query('rollback').catch(() => {})
  console.error(`Stopped: ${e.message}`)
  process.exitCode = 1
} finally { await db.end() }
