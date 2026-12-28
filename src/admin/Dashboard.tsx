import { ArrowRight, CircleCheck, ClipboardCheck, IndianRupee, MapPin, Radio, UserCheck, UserRoundPlus, Users, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useRpc, useTable } from '../lib/data'
import { STATUS, STATUS_COLOR, addDays, ago, date, inr, inrShort, km, num, preset, shortDate } from '../lib/format'
import { Badge, Card, Empty, Filter, Load, Loading, Page, PeriodTabs, Table, cx, opts, type Col, type Tone } from '../ui'
import { Avatar } from '../ui/Avatar'
import { Bars, ORANGE, Spark, Trend } from '../ui/charts'

const FieldMap = lazy(() => import('./FieldMap'))
const TONE: Record<string, Tone> = { in_meeting: 'green', waiting: 'amber', arrived: 'teal', travelling: 'blue', meeting_completed: 'purple', on_break: 'grey', unavailable: 'red' }
const ORDER = [...Object.keys(TONE), 'off']
const stateOf = (r: any) => (!r.on_duty ? 'off' : r.location_stale ? 'unavailable' : r.status)
export const DutyBadge = ({ r }: { r: any }) => { const s = stateOf(r); return s === 'off' ? <Badge>Off duty</Badge> : <Badge tone={TONE[s]}><span className="mr-1.5 size-1.5 rounded-full bg-current" />{STATUS[s]}</Badge> }
const place = (r: any) => !r.last_seen ? '–' : r.near_home ? 'Near home (hidden)' : <span title={`Updated ${ago(r.last_seen)}`}>{r.latitude?.toFixed(4)}, {r.longitude?.toFixed(4)}<span className="block text-xs text-muted">{ago(r.last_seen)}</span></span>

const Stat = ({ label, value, icon: Icon, look, note, children }: { label: string; value: ReactNode; icon: LucideIcon; look: string; note?: string; children?: ReactNode }) => (
  <div className="flex min-h-34 flex-col rounded-xl border border-line bg-white p-3.5 shadow-[0_1px_2px_#142b450a]"><div className="flex items-start justify-between gap-2"><span className="text-[13px] leading-tight text-muted">{label}</span><span className={cx('grid size-8 shrink-0 place-items-center rounded-lg', look)}><Icon size={17} /></span></div>
    <div className="mt-1 text-2xl font-semibold tracking-tight whitespace-nowrap text-navy">{value}</div><div className="mt-auto pt-1">{note ? <p className="text-xs text-muted">{note}</p> : children}</div></div>
)

export default function Dashboard() {
  const [range, setRange] = useState(preset('today')), [centre, setCentre] = useState(''), go = useNavigate(), a = { p_from: range.from, p_to: range.to }, every = 30_000
  // The small charts need several days, so a short period shows the week that ends with it.
  const week = addDays(range.to, -6), from = range.from < week ? range.from : week
  const ex = useRpc<any[]>('executive_performance', a, { every }), total = useRpc<any[]>('business_performance', { p_by: 'total', ...a }, { every }), live = useRpc<any[]>('live_executives', {}, { every: 15_000 })
  const trend = useRpc<any[]>('dashboard_trend', { p_from: from, p_to: range.to, p_centre: centre || null }, { every }), centres = useTable('centres')
  const cols: Col[] = [{ key: 'name', header: 'Executive', render: (r) => <strong className="font-medium text-navy">{r.name}</strong> }, { key: 'centre_name', header: 'Assigned centre', wrap: true }, { key: 'status', header: 'Status', render: (r) => <DutyBadge r={r} /> }, { key: 'last_doctor', header: 'Current or last doctor' }, { key: 'last_seen', header: 'Last known location', render: place },
    { key: 'visits', header: 'Visits', right: true }, { key: 'met', header: 'Doctors met', right: true }, { key: 'referrals', header: 'Patients referred', right: true }, { key: 'distance_m', header: 'Distance', right: true, render: (r) => km(r.distance_m) }]
  const days = trend.data ?? [], spark = (key: string, color: string, name: string) => days.length > 1 && <Spark data={days.map((d) => Number(d[key]))} color={color} label={`${name} by day, ${date(from)} to ${date(range.to)}`} />
  return <Page title="Dashboard" sub={`${range.from === range.to ? date(range.from) : `${date(range.from)} to ${date(range.to)}`} · small charts show ${from === range.from ? 'this period' : 'the last 7 days'}`} actions={<span className="text-sm text-muted">All times in IST</span>}>
    <div className="flex flex-wrap items-center gap-3"><PeriodTabs value={range} onChange={setRange} /><Filter label="All centres" value={centre} onChange={setCentre} options={opts(centres.data)} /></div>
    <Load q={ex}>{(every_) => {
      const all = every_.filter((r) => !centre || r.centre_id === centre), rows = all.filter((r) => r.is_active || r.visits || r.referrals), sum = (k: string) => rows.reduce((s, r) => s + Number(r[k]), 0)
      // Without a centre, the total also counts referrals that have no executive.
      const t = total.data?.[0], of = (k: string) => (centre ? sum(k) : Number(t?.[k] ?? 0))
      const now = (live.data ?? []).filter((e) => !centre || e.centre_id === centre), shown = now.filter((e) => e.latitude != null), byId = new globalThis.Map(now.map((e) => [e.executive_id, e]))
      const team = rows.filter((r) => r.is_active).sort((x, y) => ORDER.indexOf(stateOf(x)) - ORDER.indexOf(stateOf(y)) || x.name.localeCompare(y.name))
      return <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          <Stat label="Total executives" value={all.filter((r) => r.is_active).length} icon={Users} look="bg-navy text-white" note="Active accounts" />
          <Stat label="On duty now" value={all.filter((r) => r.on_duty).length} icon={Radio} look="bg-teal-soft text-teal-dark" note="Live, not filtered by date" />
          <Stat label="Doctor visits" value={num(sum('visits'))} icon={ClipboardCheck} look="bg-[#e6effb] text-[#24589e]">{spark('visits', '#2f7de1', 'Doctor visits')}</Stat>
          <Stat label="Doctors met" value={num(sum('met'))} icon={UserCheck} look="bg-[#e4f5ec] text-[#17714a]">{spark('met', '#1f9d61', 'Doctors met')}</Stat>
          <Stat label="Patients referred" value={num(of('referrals'))} icon={UserRoundPlus} look="bg-[#efeafb] text-[#5b3fb8]">{spark('referrals', '#7a63d2', 'Patients referred')}</Stat>
          <Stat label="Investigations done" value={num(of('investigations_completed'))} icon={CircleCheck} look="bg-[#e4f5ec] text-[#17714a]">{spark('investigations_completed', '#1f9d61', 'Investigations done')}</Stat>
          <Stat label="Net collections" value={inr(of('net_collections'))} icon={IndianRupee} look="bg-[#fdf3dc] text-[#82590a]">{spark('net_collections', ORANGE, 'Net collections')}</Stat></div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <Card title="Field activity" actions={<Link to="/admin/live" className="flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline"><MapPin size={16} />Open Live Tracking</Link>}>
            <div className="relative h-96 border-y border-line">{shown.length ? <Suspense fallback={<Loading />}><FieldMap rows={shown} fitKey={centre} /></Suspense> : <Empty title="No one is on the map right now">Executives appear here after pressing Start My Day.</Empty>}</div>
            <div className="px-5 py-3 text-xs text-muted"><ul className="flex flex-wrap gap-x-4 gap-y-1.5">{Object.keys(TONE).map((s) => <li key={s} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: STATUS_COLOR[s] }} />{STATUS[s]}</li>)}</ul>
              <p className="mt-2">{shown.length} on the map. Numbered circles group nearby executives. Off-duty and near-home positions are not shown.</p></div></Card>
          <Card title="Executive status" actions={<Link to="/admin/executives" className="flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">View team<ArrowRight size={16} /></Link>}>
            {team.length ? <ul className="max-h-[29.5rem] overflow-auto border-t border-line">{team.map((r) => { const l = byId.get(r.executive_id); return <li key={r.executive_id}><Link to={`/admin/executives/${r.executive_id}`} className="flex items-center gap-3 border-b border-line/70 px-5 py-3 hover:bg-[#f8fafc]"><Avatar name={r.name} /><span className="min-w-0 flex-1"><strong className="block truncate text-sm font-medium text-navy">{r.name}</strong><span className="block truncate text-xs text-muted">{l ? `${l.visits} ${l.visits === 1 ? 'visit' : 'visits'} today${l.doctor ? ` · ${l.doctor}` : ''}` : r.centre_name ?? 'No centre assigned'}</span></span><DutyBadge r={r} /></Link></li> })}</ul> : <Empty title="No executives yet" />}</Card></div>
        <Card title="Executive activity"><Table cols={cols} rows={rows} onRow={(r: any) => go(`/admin/executives/${r.executive_id}`)} empty="No executives yet" hint="Add your marketing executives in the Executives section." /></Card>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3"><Bars title="Doctor visits by executive" data={rows} x="name" series={[{ key: 'visits', label: 'Visits' }, { key: 'met', label: 'Doctors met', color: ORANGE }]} />
          {range.from === range.to ? <Bars title="Patient referrals by executive" data={rows} x="name" series={[{ key: 'referrals', label: 'Patients referred' }]} /> : <Trend title="Patient referrals by day" data={days.filter((d) => d.day >= range.from).map((d) => ({ ...d, day: shortDate(d.day) }))} x="day" series={[{ key: 'referrals', label: 'Patients referred' }]} />}
          <Bars title="Net collections by executive" data={rows} x="name" format={inrShort} series={[{ key: 'net_collections', label: 'Net collections' }]} note="Payments received in this period, less refunds and adjustments." /></div></>
    }}</Load></Page>
}
