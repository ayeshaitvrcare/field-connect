import { addDays, date, distance, today } from '../lib/format'

export type Visit = {
  id: string; category: string; doctor_id: string | null; name: string; speciality: string | null; phone: string | null; clinic: string | null; address: string | null
  area: string | null; region: string | null; latitude: number | null; longitude: number | null; date: string; time: string | null; duration: number; purpose: string | null; priority: number
  remarks: string | null; moved_from: string | null; by_admin: boolean; state: string; outcome: string | null; last_visit: string | null; pending: string | null
}
export type Doctor = {
  id: string; name: string; speciality: string | null; phone: string | null; clinic: string | null; address: string | null; area: string | null; latitude: number | null; longitude: number | null
  priority: number; group: string | null; visits_per_month: number | null; assigned_on: string; last_visit: string | null; follow_up_due: string | null; declining: boolean
}
export type Booked = { id: string; doctor_id: string | null; date: string; time: string | null; duration: number; latitude: number | null; longitude: number | null; area: string | null }
export type Options = { areas: string[]; places: { category: string; name: string; area: string | null }[]; booked: Booked[]; doctors: Doctor[] }
export type Move = { id: string; date: string; time: string | null }
type Timed = { time: string | null; duration: number }

export const CATEGORY: Record<string, string> = { doctor: 'Doctor', hospital: 'Hospital', society: 'Housing Society', corporate: 'Corporate', camp: 'Camp', other: 'Other' }
export const PURPOSES = ['Routine follow-up', 'Introduce services', 'Share tariff', 'Follow-up on commitment', 'Discuss referrals', 'Collect feedback', 'Resolve a concern', 'Plan a camp', 'Other']
export const DURATIONS = [15, 20, 30, 45, 60, 90, 120]

export const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const clock = (t: string | null) => { if (!t) return 'Any time'; const h = Number(t.slice(0, 2)); return `${String(h % 12 || 12).padStart(2, '0')}:${t.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}` }
export const nowMins = () => mins(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }))
export const isPending = (v: Visit) => ['scheduled', 'rescheduled', 'en_route'].includes(v.state)
export const canMove = (v: Visit) => isPending(v) || v.state === 'missed'
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
export const since = (d: string | null) => { if (!d) return 'Not visited yet'; const n = daysBetween(d, today()); return n === 0 ? 'today' : n === 1 ? 'yesterday' : n < 60 ? `${n} days ago` : date(d) }
export const dayList = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i))
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'))
export const longDay = (d: string) => `${fmt(d, { weekday: 'long' })}, ${fmt(d, { day: 'numeric', month: 'long' })}`
export const shortDay = (d: string) => `${fmt(d, { weekday: 'short' })}, ${fmt(d, { day: 'numeric', month: 'short' })}`
export const weekday = (d: string) => fmt(d, { weekday: 'short' })

export const overlaps = (from: number, length: number, others: Timed[]) => others.some((o) => o.time && mins(o.time) < from + length && from < mins(o.time) + o.duration)
/** The first free time from the one wanted, otherwise the nearest earlier one. */
export function freeSlot(others: Timed[], want: number, length: number, start: number, end: number) {
  const tries = [want, start, ...others.filter((o) => o.time).map((o) => mins(o.time!) + o.duration)].filter((t) => t >= start && t + length <= end && !overlaps(t, length, others))
  return tries.sort((a, b) => Number(a < want) - Number(b < want) || Math.abs(a - want) - Math.abs(b - want))[0]
}

/** Puts one visit before another (or last) on its day. The day keeps its start times; visits that would overlap start later. */
export function reorder(day: Visit[], id: string, before: string | null, start: number): Move[] | null {
  const open = day.filter(isPending), fixed = day.filter((v) => !isPending(v)), one = open.find((v) => v.id === id); if (!one) return []
  const rest = open.filter((v) => v.id !== id), at = before ? rest.findIndex((v) => v.id === before) : rest.length, order = [...rest]
  order.splice(at < 0 ? rest.length : at, 0, one)
  if (order.every((v, i) => v === open[i])) return []
  const slots = open.flatMap((v) => (v.time ? [mins(v.time)] : [])).sort((a, b) => a - b), out: Move[] = []; let free = 0
  for (const [i, v] of order.entries()) {
    let t = Math.max(slots[i] ?? (free || start), free)
    for (let hit; (hit = fixed.find((x) => overlaps(t, v.duration, [x])));) t = mins(hit.time!) + hit.duration
    if (t + v.duration > 1440) return null
    free = t + v.duration
    if (v.time !== hhmm(t)) out.push({ id: v.id, date: v.date, time: hhmm(t) })
  }
  return out
}

// ---------------------------------------------------------------- suggestions
export type Config = { from: string; days: number; start: string; end: string; lunch: string; lunchMin: number; max: number; minutes: number; buffer: number; area: string; noSunday: boolean; skip: string[] }
export type Suggestion = { key: string; doctor: Doctor; date: string; time: string; duration: number; purpose: string; reasons: string[] }
/** Holidays with the same date every year. The system has no holiday list, so others are chosen by hand. */
export const NATIONAL_HOLIDAYS: Record<string, string> = { '01-26': 'Republic Day', '08-15': 'Independence Day', '10-02': 'Gandhi Jayanti' }
export const interval = (d: Doctor) => 30.4 / (Number(d.visits_per_month) || 1)

type Spot = { latitude: number | null; longitude: number | null; area: string | null }
const away = (a: Spot, b: Spot) => (a.latitude != null && b.latitude != null ? distance(a.latitude, a.longitude!, b.latitude, b.longitude!) / 1000 : a.area && a.area === b.area ? 1 : 6)
const NEAR_KM = 8

/** Plans due doctors day by day, keeping each day within one part of the city. Existing visits are never moved. `variant` gives a different plan. */
export function suggest(c: Config, o: Options, workingDays: number[], variant = 0, now = { day: today(), mins: nowMins() }): Suggestion[] {
  const days = dayList(c.from, c.days).filter((d) => {
    const dow = new Date(d + 'T00:00:00Z').getUTCDay() || 7
    return d >= now.day && !c.skip.includes(d) && (dow === 7 ? !c.noSunday : workingDays.includes(dow))
  })
  const dates = new Map<string, string[]>(o.doctors.map((d) => [d.id, o.booked.filter((b) => b.doctor_id === d.id).map((b) => b.date)])), out: Suggestion[] = []
  const pool = o.doctors.filter((d) => !c.area || d.area === c.area)

  const rank = (d: Doctor, day: string) => {
    const planned = dates.get(d.id)!, every = interval(d), before = [d.last_visit, ...planned].filter((x): x is string => !!x && x <= day).sort().at(-1), after = planned.filter((x) => x > day).sort()[0]
    if (planned.includes(day) || (after && daysBetween(day, after) < every / 2)) return null
    const over = before ? Math.floor(daysBetween(before, day) - every) : 0, never = !d.last_visit && !planned.length
    const promise = !planned.length && d.follow_up_due != null && d.follow_up_due <= day, fewer = d.declining && !planned.length && (!before || daysBetween(before, day) >= Math.min(7, every))
    if (!never && over < 0 && !promise && !fewer) return null
    const reasons = [promise && 'Pending commitment', never && 'Never visited', over > 0 && `Overdue by ${over} ${over === 1 ? 'day' : 'days'}`, over === 0 && !never && 'Due for a visit', fewer && 'Referrals declined'].filter((x): x is string => !!x)
    return { d, reasons, purpose: promise ? 'Follow-up on commitment' : never ? 'Introduce services' : fewer ? 'Discuss referrals' : 'Routine follow-up',
      score: Math.min(Math.max(over, 0), 60) + (never ? 25 : 0) + (promise ? 30 : 0) + (fewer ? 20 : 0) + Math.min(Number(d.visits_per_month) || 0, 8) * 2 + (3 - d.priority) * 5 }
  }
  for (const [n, day] of days.entries()) {
    const booked = o.booked.filter((b) => b.date === day), left = pool.flatMap((d) => rank(d, day) ?? []).sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name)), chosen: typeof left = []
    const spots: Spot[] = booked.filter((b) => b.latitude != null || b.area), room = c.max - booked.length, last = n === days.length - 1
    if (!spots.length && left.length && room > 0) { const first = left.splice(variant % Math.min(3, left.length), 1)[0]; chosen.push(first); spots.push(first.d) }
    while (chosen.length < room) {
      const near = left.map((x) => ({ x, km: Math.min(...spots.map((s) => away(s, x.d))) })).filter((y) => last || y.km <= NEAR_KM).sort((a, b) => b.x.score - b.km * 4 - (a.x.score - a.km * 4))[0]
      if (!near) break
      left.splice(left.indexOf(near.x), 1); chosen.push(near.x); spots.push(near.x.d)
    }
    // Travel from each clinic to the nearest one left.
    const lunch = c.lunch && c.lunchMin ? [{ time: c.lunch, duration: c.lunchMin }] : [], padded = booked.filter((b) => b.time).map((b) => { const s = Math.max(0, mins(b.time!) - c.buffer); return { time: hhmm(s), duration: mins(b.time!) + b.duration + c.buffer - s } })
    let at: Spot | undefined = chosen[0]?.d, free = Math.max(mins(c.start), day === now.day ? Math.ceil((now.mins + 15) / 15) * 15 : 0)
    while (chosen.length) {
      const next = chosen.sort((a, b) => away(at!, a.d) - away(at!, b.d)).shift()!, busy = [...lunch, ...padded]; let t = free
      for (let hit; (hit = busy.find((b) => overlaps(t, c.minutes, [b])));) t = mins(hit.time) + hit.duration
      if (t + c.minutes > mins(c.end)) continue
      out.push({ key: `${day}-${next.d.id}`, doctor: next.d, date: day, time: hhmm(t), duration: c.minutes, purpose: next.purpose, reasons: next.reasons })
      dates.get(next.d.id)!.push(day); at = next.d; free = t + c.minutes + c.buffer
    }
  }
  return out
}
