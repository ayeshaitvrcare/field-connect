import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, rpc, supabase } from './supabase'

export type Role = 'admin' | 'executive' | 'doctor'
export type User = { user_id: string; role: Role; username: string; full_name: string; organisation: string }
type Auth = { user: User | null; loading: boolean; offline: boolean; signIn: (role: Role, u: string, p: string) => Promise<void>; signOut: () => Promise<void> }
const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null), [loading, setLoading] = useState(true), [offline, setOffline] = useState(false)
  const cache = useQueryClient()

  const clear = useCallback(async () => {
    setUser(null); setOffline(false); cache.clear()
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  }, [cache])

  // The server decides whether a session is still valid. A network failure is
  // not a sign-out; an empty answer is.
  const check = useCallback(async () => {
    // With no connection an expired token cannot be renewed yet, but it is kept.
    const { data, error } = await supabase.auth.getSession()
    if (error?.name === 'AuthRetryableFetchError') return setOffline(true)
    if (!data.session) { setOffline(false); return setUser(null) }
    try {
      const me = await rpc<User | null>('me')
      setOffline(false)
      if (me) setUser((u) => (JSON.stringify(u) === JSON.stringify(me) ? u : me)); else await clear()
    } catch { setOffline(true) }
  }, [clear])

  useEffect(() => {
    // Renewing a session without a connection can take half a minute to fail.
    const slow = setTimeout(() => { setOffline(true); setLoading(false) }, 8000)
    check().finally(() => { clearTimeout(slow); setLoading(false) })
    const t = setInterval(check, 60_000)
    const wake = () => { if (document.visibilityState === 'visible') void check() }
    document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake)
    return () => { clearTimeout(slow); clearInterval(t); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake) }
  }, [check])

  const value = useMemo<Auth>(() => ({
    user, loading, offline,
    signIn: async (role, username, password) => {
      const tokens = await api('auth/login', { role, username, password })
      const { error } = await supabase.auth.setSession(tokens)
      if (error) throw new Error('Sign in failed. Please try again.')
      cache.clear(); await check()
    },
    signOut: async () => { await rpc('sign_out').catch(() => {}); await clear() },
  }), [user, loading, offline, check, clear, cache])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
