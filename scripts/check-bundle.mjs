// Fails the build if anything privileged reached the browser bundle.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const text = readdirSync('dist/assets').filter((f) => f.endsWith('.js')).map((f) => readFileSync(`dist/assets/${f}`, 'utf8')).join('\n')
const secrets = ['SUPABASE_SECRET_KEY', 'SUPABASE_DB_URL', 'CRON_SECRET'].flatMap((n) => [n, process.env[n]]).filter(Boolean)
if (secrets.some((s) => text.includes(s)) || /sb_secret_[A-Za-z0-9]/.test(text)) {
  console.error('A server secret is present in the browser bundle.'); process.exit(1)
}
console.log('Bundle check passed: no server secrets.')
