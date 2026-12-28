// All dates are Indian Standard Time, whatever the device is set to.
const TZ = 'Asia/Kolkata'
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...o })
const D = fmt({ day: '2-digit', month: 'short', year: 'numeric' }), T = fmt({ hour: 'numeric', minute: '2-digit', hour12: true })

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
const utc = (d: string) => new Date(d + 'T00:00:00Z')
export const addDays = (d: string, n: number) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
// A plain date is anchored to midday IST so it never shifts a day.
const parse = (v: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T12:00:00+05:30' : v)
export const date = (v?: string | null) => (v ? D.format(parse(v)) : '–')
export const shortDate = (v: string) => fmt({ day: 'numeric', month: 'short' }).format(parse(v))
export const time = (v?: string | null) => (v ? T.format(new Date(v)) : '–')
export const dateTime = (v?: string | null) => (v ? `${date(v)}, ${time(v)}` : '–')

export const num = (v: unknown) => Number(v ?? 0).toLocaleString('en-IN')
export const inr = (v: unknown) => (v == null ? '–' : '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }))
export const inrShort = (v: number) => '₹' + new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v)
export const km = (m: unknown) => (m == null ? '–' : (Number(m) / 1000).toFixed(1) + ' km')
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) + '%' : '–')
export const duration = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h}h ${m}m` : `${m}m`
}
export const ago = (v?: string | null) => {
  if (!v) return 'never'
  const s = Math.max(0, (Date.now() - +new Date(v)) / 1000)
  return s < 60 ? 'just now' : s < 86400 ? duration(s) + ' ago' : dateTime(v)
}

export type Range = { preset: string; from: string; to: string }
export function preset(name: string): Range {
  const t = today(), dow = (utc(t).getUTCDay() + 6) % 7, monday = addDays(t, -dow), first = t.slice(0, 8) + '01'
  const r: Record<string, [string, string]> = {
    today: [t, t], yesterday: [addDays(t, -1), addDays(t, -1)], this_week: [monday, t],
    last_week: [addDays(monday, -7), addDays(monday, -1)], this_month: [first, t],
    last_month: [addDays(first, -1).slice(0, 8) + '01', addDays(first, -1)],
  }
  const [from, to] = r[name] ?? r.today
  return { preset: name, from, to }
}

export const STATUS: Record<string, string> = {
  travelling: 'Travelling', arrived: 'Arrived', waiting: 'Waiting for doctor', in_meeting: 'In meeting',
  meeting_completed: 'Meeting completed', on_break: 'On break', day_completed: 'Day completed', unavailable: 'Location unavailable',
}
export const STATUS_COLOR: Record<string, string> = {
  travelling: '#2f7de1', arrived: '#0fa3b1', waiting: '#d99a1c', in_meeting: '#1f9d61',
  meeting_completed: '#7a63d2', on_break: '#8695a6', day_completed: '#5c6b7d', unavailable: '#d64545',
}
export const OUTCOME: Record<string, string> = {
  met_doctor: 'Doctor met personally', met_staff: 'Clinic staff met', unavailable: 'Doctor unavailable',
  postponed: 'Appointment postponed', telephone: 'Telephone discussion only',
}
export const REFERRAL: Record<string, string> = {
  received: 'Received', contacted: 'Contacted', booked: 'Booked', arrived: 'Arrived',
  completed: 'Investigation completed', cancelled: 'Cancelled', lost: 'Lost to follow-up',
}
export const ENGAGEMENT: Record<string, string> = { new: 'New', engaged: 'Engaged', needs_attention: 'Needs attention', dormant: 'Dormant' }
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const distance = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(x)))
}
export const referralUrl = (token: string) => `${location.origin}/r/${token}`
