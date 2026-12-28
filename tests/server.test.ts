import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

// The database is unreachable here on purpose: these requests must be refused before it matters.
Object.assign(process.env, { VITE_SUPABASE_URL: 'http://127.0.0.1:9', VITE_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', CRON_SECRET: 'right' })
let server: Server, base = ''
beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { default: handler } = await import('../server/app')
  server = createServer(handler)
  await new Promise<void>((r) => server.listen(0, r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => { server.close() })
const post = (path: string, body: unknown, headers = {}) => fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

test('account management requires a signed-in Admin', async () => {
  for (const p of ['accounts/create', 'accounts/reset-password', 'accounts/change-own-password', 'field/return-route']) {
    expect((await post(p, {})).status, p).toBe(401)
    expect((await post(p, {}, { authorization: 'Bearer forged' })).status, p).toBe(401)
  }
})
test('the retention job requires its secret', async () => {
  expect((await fetch(`${base}/api/cron/retention`)).status).toBe(401)
  expect((await fetch(`${base}/api/cron/retention`, { headers: { authorization: 'Bearer wrong' } })).status).toBe(401)
})
test('bad input is rejected and internal errors are not revealed', async () => {
  expect((await post('auth/login', { role: 'admin', username: '' })).status).toBe(400)
  expect((await post('auth/login', { username: 'a', password: 'b' })).status).toBe(400) // no account type
  expect((await post('nope', {})).status).toBe(404)
  expect((await fetch(`${base}/api/auth/login`, { method: 'POST', body: 'x' })).status).toBe(415)
  const r = await fetch(`${base}/api/index?path=health`) // the form Vercel's rewrite produces
  expect(r.status).toBe(500)
  expect(await r.json()).toEqual({ error: 'Something went wrong. Please try again.' })
})
