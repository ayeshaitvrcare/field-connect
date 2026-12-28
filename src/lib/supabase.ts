import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const configured = Boolean(url && key)
export const supabase = createClient(url || 'http://localhost', key || 'missing', { auth: { detectSessionInUrl: false } })

const friendly = (e: { message: string; code?: string }) => {
  if (e.code === '23505') return 'That name or code is already in use'
  if (e.code === '23503') return 'This is in use elsewhere, so it cannot be removed'
  if (e.code === '23514' || e.code === '22P02') return 'One of the values is not valid'
  if (e.code === '42501') return 'Your session has ended or you do not have access'
  if (/fetch/i.test(e.message)) return 'No connection. Check your internet and try again.'
  return e.message
}

/** Awaits a Supabase query and returns its rows, or throws a readable error. */
export async function run<T = any>(q: PromiseLike<{ data: unknown; error: any }>): Promise<T> {
  const { data, error } = await q
  if (error) throw new Error(friendly(error))
  return data as T
}
export const rpc = <T = any>(fn: string, args?: object) => run<T>(supabase.rpc(fn, args))
export const from = (table: string) => supabase.from(table)

/** Calls our own server. */
export async function api<T = any>(path: string, body: object): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const res = await fetch(`/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(data.session && { Authorization: `Bearer ${data.session.access_token}` }) },
    body: JSON.stringify(body),
  }).catch(() => { throw new Error('No connection. Check your internet and try again.') })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error ?? 'Something went wrong. Please try again.')
  return out
}
