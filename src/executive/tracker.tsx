import { useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRpc } from '../lib/data'
import { rpc } from '../lib/supabase'

export type Fix = { lat: number; lng: number; accuracy: number; at: string }
export type GpsState = 'off' | 'searching' | 'on' | 'weak' | 'denied' | 'unavailable'
type Field = { home: UseQueryResult<any>; fix: Fix | null; gps: GpsState; sentAt: string | null; locate: () => Promise<Fix | null> }
const Ctx = createContext<Field>(null!)
export const useField = () => useContext(Ctx)

const toFix = (p: GeolocationPosition): Fix => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: new Date(p.timestamp).toISOString() })
export const locateOnce = () => new Promise<Fix | null>((done) => {
  if (!navigator.geolocation) return done(null)
  navigator.geolocation.getCurrentPosition((p) => done(toFix(p)), () => done(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 })
})

// Unsent points survive a reload or a lost connection. Only this executive's own
// positions during a work session are kept, and they are removed once sent.
const KEY = 'fc-gps-queue'
const load = (session: string): Fix[] => { try { const q = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return q?.session === session ? q.points : [] } catch { return [] } }

export function FieldProvider({ children }: { children: ReactNode }) {
  const home = useRpc('executive_home', {}, { every: 60_000 }), qc = useQueryClient()
  const [fix, setFix] = useState<Fix | null>(null), [gps, setGps] = useState<GpsState>('off'), [sentAt, setSentAt] = useState<string | null>(null)
  const session = home.data?.session && !home.data.session.ended_at ? (home.data.session.session_id as string) : null
  const interval = (home.data?.gps.interval_s ?? 30) * 1000, maxAccuracy = home.data?.gps.max_accuracy_m ?? 75
  const sending = useRef(false)

  // The watch exists only while a work session is open.
  useEffect(() => {
    if (!session) { setGps('off'); setFix(null); setSentAt(null); if (home.data) localStorage.removeItem(KEY); return }
    if (!navigator.geolocation) return setGps('unavailable')
    setGps('searching')
    let queue = load(session), lastQueued = 0, latest: Fix | null = null, stopped = false, wake: any = null
    const store = () => { try { localStorage.setItem(KEY, JSON.stringify({ session, points: queue })) } catch { /* storage full */ } }

    const receive = (p: GeolocationPosition) => {
      if (stopped) return
      const f = toFix(p); latest = f; setFix(f); setGps(f.accuracy > maxAccuracy ? 'weak' : 'on')
      if (f.accuracy <= maxAccuracy && Date.now() - lastQueued > interval * 0.8) { queue.push(f); queue = queue.slice(-2000); lastQueued = Date.now(); store() }
    }
    const fail = (e: GeolocationPositionError) => { if (!stopped) setGps(e.code === 1 ? 'denied' : 'unavailable') }
    const flush = async () => {
      // Standing still can stop browser updates, so ask again when none has come.
      if (!latest || Date.now() - +new Date(latest.at) > interval) navigator.geolocation.getCurrentPosition(receive, () => {}, { enableHighAccuracy: true, timeout: 15000 })
      if (sending.current || !queue.length) return
      sending.current = true
      const batch = queue.slice(0, 300)
      try {
        await rpc('record_locations', { p_points: batch })
        queue = queue.slice(batch.length); if (!stopped) { store(); setSentAt(new Date().toISOString()); void qc.invalidateQueries({ queryKey: ['executive_home'] }) }
      } catch (e) { if (/Start your day/.test((e as Error).message)) { queue = []; store(); void qc.invalidateQueries() } } finally { sending.current = false }
    }
    const watch = navigator.geolocation.watchPosition(receive, fail, { enableHighAccuracy: true, maximumAge: 10000, timeout: 60000 })
    const first = setTimeout(flush, 4000), timer = setInterval(flush, interval)
    // Keeping the screen on is the only way a browser can keep tracking.
    const lock = async () => { try { if (document.visibilityState === 'visible') { wake = await (navigator as any).wakeLock?.request('screen'); void flush() } } catch { /* not allowed */ } }
    void lock(); document.addEventListener('visibilitychange', lock)
    return () => { stopped = true; navigator.geolocation.clearWatch(watch); clearTimeout(first); clearInterval(timer); document.removeEventListener('visibilitychange', lock); void wake?.release?.() }
  }, [session, interval, maxAccuracy, qc]) // eslint-disable-line

  const locate = async () => (fix && Date.now() - +new Date(fix.at) < 20000 ? fix : ((await locateOnce()) ?? null))
  return <Ctx.Provider value={{ home, fix, gps, sentAt, locate }}>{children}</Ctx.Provider>
}
