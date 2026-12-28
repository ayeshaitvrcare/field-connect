import { existsSync } from 'node:fs'
if (existsSync('.env.local')) process.loadEnvFile('.env.local')
export function need(name) {
  const v = process.env[name]
  if (!v || /YOUR-PROJECT|_xxx$/.test(v)) { console.error(`Set ${name} in .env.local first. See SETUP.md.`); process.exit(1) }
  return v
}
