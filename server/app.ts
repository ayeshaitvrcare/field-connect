// The whole server API. Runs as one Vercel function, and inside Vite during development.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const env = (name: string) => {
  const v = process.env[name]
  if (!v) throw new Error(`Missing environment variable ${name}`)
  return v
}
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
let cached: SupabaseClient | undefined
const service = () => (cached ??= createClient(env('VITE_SUPABASE_URL'), env('SUPABASE_SECRET_KEY'), options))
const publicClient = (token?: string) => createClient(env('VITE_SUPABASE_URL'), env('VITE_SUPABASE_PUBLISHABLE_KEY'),
  token ? { ...options, global: { headers: { Authorization: `Bearer ${token}` } } } : options)

/** Calls a database function. Business-rule messages reach the user; anything else stays in the server log. */
async function rpc<T>(client: SupabaseClient, fn: string, args: object = {}): Promise<T> {
  const { data, error } = await client.rpc(fn, args)
  if (error) {
    if (error.code === 'P0001') throw new HttpError(400, error.message)
    throw new Error(`${fn}: ${error.code} ${error.message}`)
  }
  return data as T
}

const digest = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32)
function clientIp(req: IncomingMessage) {
  // Vercel sets x-real-ip itself; a visitor cannot forge it there.
  const real = req.headers['x-real-ip']
  return (Array.isArray(real) ? real[0] : real) || req.socket?.remoteAddress || 'unknown'
}
async function limit(key: string, max: number, seconds: number) {
  if (!(await rpc<boolean>(service(), 'srv_rate_limit', { p_key: key, p_max: max, p_window_s: seconds })))
    throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.')
}

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{3,60}$/,
  'Username must be 3 to 60 letters, numbers, dots, dashes, underscores or @')
const password = z.string().min(6, 'Password must have at least 6 characters').max(72, 'Password is too long')

const bearer = (req: IncomingMessage) => /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
async function requireRole(req: IncomingMessage, role: 'admin' | 'executive') {
  const token = bearer(req)
  if (!token) throw new HttpError(401, 'Please sign in')
  const { data } = await publicClient(token).rpc('me')
  if (!data) throw new HttpError(401, 'Please sign in again')
  if (data.role !== role) throw new HttpError(403, 'Not authorised')
  return data as { user_id: string; username: string }
}

async function signIn(name: string, pass: string) {
  const email = await rpc<string | null>(service(), 'srv_login_lookup', { p_username: name })
  // Unknown usernames still make an attempt, so timing does not reveal which exist.
  const { data } = await publicClient().auth.signInWithPassword({ email: email ?? `${randomUUID()}@accounts.fieldconnect.invalid`, password: pass })
  return email && data.session ? data.session : null
}

type Handler = (body: unknown, req: IncomingMessage) => Promise<unknown>
const routes: Record<string, Handler> = {
  'GET health': async () => {
    await rpc(service(), 'srv_admin_exists')
    return { status: 'ok' }
  },

  'POST auth/login': async (body, req) => {
    const b = z.object({ role: z.enum(['admin', 'executive', 'doctor']), username: z.string().trim().min(1).max(60), password: z.string().min(1).max(200) }).parse(body)
    const userKey = `login:user:${digest(b.username.toLowerCase())}`
    await limit(`login:ip:${digest(clientIp(req))}`, 40, 900)
    await limit(userKey, 8, 900)
    const session = await signIn(b.username, b.password)
    if (!session) throw new HttpError(401, 'Incorrect username or password')
    // Said only after a correct password, so it reveals nothing to someone guessing.
    // The session is never registered, so the token issued above has no access.
    const role = await rpc<string>(service(), 'srv_account_role', { p_user: session.user.id })
    if (role !== b.role) throw new HttpError(403, `This is not ${b.role === 'doctor' ? 'a Doctor' : b.role === 'admin' ? 'an Admin' : 'an Executive'} account. Choose the correct option above.`)
    const claims = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url').toString())
    await rpc(service(), 'srv_open_session', { p_user: session.user.id, p_session: claims.session_id })
    await rpc(service(), 'srv_clear_rate_limit', { p_key: userKey })
    return { access_token: session.access_token, refresh_token: session.refresh_token }
  },

  'POST accounts/create': async (body, req) => {
    const admin = await requireRole(req, 'admin')
    const b = z.object({
      role: z.enum(['admin', 'executive', 'doctor']), username, password,
      full_name: z.string().trim().min(1).max(120), link_id: z.uuid().nullish(),
    }).refine((x) => x.role === 'admin' || x.link_id, 'Missing profile').parse(body)
    if (await rpc<boolean>(service(), 'srv_username_taken', { p_username: b.username })) throw new HttpError(400, 'That username is already taken')
    const { data, error } = await service().auth.admin.createUser({
      email: `${randomUUID()}@accounts.fieldconnect.invalid`, password: b.password, email_confirm: true,
    })
    if (error) throw new HttpError(400, error.code === 'weak_password' ? 'Choose a stronger password' : 'The account could not be created')
    try {
      await rpc(service(), 'srv_create_profile', {
        p_user: data.user.id, p_role: b.role, p_username: b.username, p_full_name: b.full_name,
        p_link: b.link_id ?? null, p_actor: admin.user_id,
      })
    } catch (e) {
      await service().auth.admin.deleteUser(data.user.id) // leave no orphan behind
      throw e
    }
    return { user_id: data.user.id }
  },

  'POST accounts/reset-password': async (body, req) => {
    const admin = await requireRole(req, 'admin')
    const b = z.object({ user_id: z.uuid(), password }).parse(body)
    const { error } = await service().auth.admin.updateUserById(b.user_id, { password: b.password })
    if (error) throw new HttpError(400, error.code === 'weak_password' ? 'Choose a stronger password' : 'The password could not be changed')
    await rpc(service(), 'srv_revoke_sessions', { p_user: b.user_id, p_actor: admin.user_id, p_reason: 'password_reset' })
    return { ok: true }
  },

  'POST accounts/change-own-password': async (body, req) => {
    const admin = await requireRole(req, 'admin')
    const b = z.object({ current: z.string().min(1).max(200), password }).parse(body)
    await limit(`own:${admin.user_id}`, 8, 900)
    if (!(await signIn(admin.username, b.current))) throw new HttpError(400, 'Your current password is incorrect')
    const { error } = await service().auth.admin.updateUserById(admin.user_id, { password: b.password })
    if (error) throw new HttpError(400, 'Choose a different, stronger password')
    await rpc(service(), 'srv_revoke_sessions', { p_user: admin.user_id, p_actor: admin.user_id, p_reason: 'password_changed' })
    return { ok: true }
  },

  'POST portal/context': async (body, req) => {
    const b = z.object({ token: z.string().max(100) }).parse(body)
    await limit(`portal:view:${digest(clientIp(req))}`, 120, 600)
    const context = await rpc<object | null>(service(), 'srv_portal_context', { p_token: b.token })
    if (!context) throw new HttpError(404, 'This referral link is not valid. Please ask for a new one.')
    return context
  },

  'POST portal/submit': async (body, req) => {
    const b = z.object({ token: z.string().max(100), referral: z.record(z.string(), z.unknown()) }).parse(body)
    // Clinics share one connection, so the per-link limit is the tighter one.
    await limit(`portal:ip:${digest(clientIp(req))}`, 40, 3600)
    await limit(`portal:link:${digest(b.token)}`, 30, 3600)
    return rpc(service(), 'srv_portal_submit', { p_token: b.token, p: b.referral })
  },

  // Improves the return estimate with a road route when a routing service is configured.
  'POST field/return-route': async (body, req) => {
    const user = await requireRole(req, 'executive')
    const base = process.env.ROUTING_BASE_URL
    if (!base) return { updated: false }
    const b = z.object({ session_id: z.uuid() }).parse(body)
    const leg = await rpc<{ from: number[]; to: number[]; user_id: string } | null>(service(), 'srv_return_leg', { p_session: b.session_id })
    if (!leg || leg.user_id !== user.user_id) return { updated: false }
    const res = await fetch(`${base.replace(/\/$/, '')}/route/v1/driving/${leg.from.join(',')};${leg.to.join(',')}?overview=false`,
      { signal: AbortSignal.timeout(6000) }).catch(() => null)
    const metres = res?.ok ? (await res.json())?.routes?.[0]?.distance : null
    if (typeof metres !== 'number') return { updated: false }
    await rpc(service(), 'srv_set_return', { p_session: b.session_id, p_metres: metres })
    return { updated: true, return_distance_m: metres }
  },

  // Daily job: applies location and patient data retention.
  'GET cron/retention': async (_body, req) => {
    const given = Buffer.from(req.headers.authorization ?? ''), want = Buffer.from(`Bearer ${env('CRON_SECRET')}`)
    if (given.length !== want.length || !timingSafeEqual(given, want)) throw new HttpError(401, 'Not authorised')
    return rpc(service(), 'srv_apply_retention')
  },
}

async function readBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.method === 'GET') return undefined
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'Expected JSON')
  if (req.body !== undefined) return req.body // already parsed by Vercel
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > 100_000) throw new HttpError(413, 'Request is too large')
  }
  try { return JSON.parse(text) } catch { throw new HttpError(400, 'Invalid request') }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, data: unknown) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(data))
  }
  try {
    const url = new URL(req.url ?? '/', 'http://local')
    const path = url.searchParams.get('path') ?? url.pathname.replace(/^\/api\//, '')
    const route = routes[`${req.method} ${path}`]
    if (!route) throw new HttpError(404, 'Not found')
    send(200, await route(await readBody(req), req))
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message })
    if (e instanceof z.ZodError) return send(400, { error: e.issues[0]?.message ?? 'Invalid request' })
    console.error('API error:', e instanceof Error ? e.message : e) // never logs request bodies
    send(500, { error: 'Something went wrong. Please try again.' })
  }
}
