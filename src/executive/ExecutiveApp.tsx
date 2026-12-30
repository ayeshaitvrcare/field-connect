import { CalendarDays, ChevronRight, Coffee, History as HistoryIcon, House, LogOut, MapPin, Navigation, Phone, PhoneCall, Play, Plus, Square, Stethoscope, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { useAuth } from '../lib/auth'
import { useAction, useRpc } from '../lib/data'
import { OUTCOME, STATUS, addDays, ago, date, duration, km, num, preset, time, today } from '../lib/format'
import { api, rpc } from '../lib/supabase'
import { Badge, Button, Card, DateRange, Empty, Facts, FormModal, Input, Kpi, Load, Modal, Notice, PhoneInput, SearchBox, Tabs, Toggle, cx, useToast } from '../ui'
import { LinkCard } from '../ui/LinkCard'
import { MobileShell } from '../ui/MobileShell'
import { Planner } from '../planner/Planner'
import { clock } from '../planner/plan'
import { Referrals } from './Referrals'
import { Targets } from './Targets'
import { FieldProvider, locateOnce, useField } from './tracker'
import { CallForm, CheckIn, DaySummary, VisitBar, VisitFlow, metres, nearest } from './Visit'

const mapsUrl = (p: any) => `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`
const summary = (s: any): [string, React.ReactNode][] => [['Total visits', s.visits], ['Unique doctors visited', s.unique_doctors], ['Doctors met', s.met], ['Unsuccessful attempts', s.unsuccessful], ['Telephone calls', s.calls],
  ['Total working time', duration(s.working_seconds)], ['Total meeting time', duration(s.meeting_seconds)], ['Recorded travel (GPS)', km(s.distance_m)],
  ['Estimated return distance', s.return_distance_m == null ? 'Not available' : km(s.return_distance_m)], ['Total with estimated return', km(Number(s.distance_m) + Number(s.return_distance_m ?? 0))], ['Follow-ups created', s.follow_ups]]

function GpsPill() {
  const { gps } = useField()
  if (gps === 'off') return <span className="text-xs text-white/70">Tracking off</span>
  const [label, color] = { searching: ['Finding GPS', '#e3b341'], on: ['Tracking on', '#3fd08a'], weak: ['Weak GPS', '#e3b341'], denied: ['Location blocked', '#ff8b8b'], unavailable: ['No GPS', '#ff8b8b'] }[gps]
  return <span className="flex items-center gap-2 text-xs font-medium" role="status"><span className="size-2.5 rounded-full" style={{ background: color }} />{label}</span>
}

const visitedToday = (d: any) => !!d.last_visit && new Date(d.last_visit).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === today()

function Home() {
  const { home, fix, gps, sentAt } = useField(), docs = useRpc<any[]>('executive_doctors')
  const [place, setPlace] = useState<any>(null), [end, setEnd] = useState<any>(null), [ask, setAsk] = useState<'start' | 'end' | null>(null), [unmet, setUnmet] = useState<any>(null)
  const start = useAction(async (allowNoGps: boolean) => {
    const f = await locateOnce()
    if (!f && !allowNoGps) return setAsk('start')
    await rpc('start_day', { p_lat: f?.lat ?? null, p_lng: f?.lng ?? null, p_accuracy: f?.accuracy ?? null }); setAsk(null)
  })
  const finish = useAction(async () => {
    const f = await locateOnce(), s = await rpc('end_day', { p_lat: f?.lat ?? null, p_lng: f?.lng ?? null, p_accuracy: f?.accuracy ?? null })
    const road = await api('field/return-route', { session_id: s.session_id }).catch(() => null)
    setAsk(null); setEnd(road?.updated ? { ...s, return_distance_m: road.return_distance_m } : s)
  })
  const rest = useAction((on: boolean) => rpc('set_break', { p_on: on })), toast = useToast()
  const done = useAction(async (f: any) => {
    try { await rpc('complete_follow_up', { p_id: f.id }); toast('Follow-up completed') }
    catch (e) { if (/have not met this doctor/.test((e as Error).message)) return setUnmet(f); throw e }
  })
  return <Load q={home}>{(h) => {
    const s = h.session, on = s && !s.ended_at, near = on ? nearest(docs.data ?? [], fix).filter((p) => p.away != null && p.away <= h.gps.radius_m && !visitedToday(p.doctor)) : []
    const placeOf = (doctor: string) => nearest(docs.data ?? [], fix).find((p) => p.doctor.id === doctor)
    // Only this executive's present doctors can be visited, so only their follow-ups are listed.
    const follow = h.follow_ups.filter((f: any) => !docs.data || docs.data.some((d) => d.id === f.doctor_id)), free = on && s.status !== 'on_break'
    const next = h.plan.find((p: any) => !p.done), left = h.plan.filter((p: any) => !p.done).length
    if (on && h.visit) return <VisitFlow key={h.visit.id} visit={h.visit} />
    return <>
      <div className="flex items-start justify-between gap-3"><div><h1 className="text-lg font-semibold text-navy">{h.executive.name}</h1><p className="text-sm text-muted">{h.executive.centre ?? 'No centre assigned'}</p></div>
        <Badge tone={on ? 'teal' : 'grey'}>{on ? STATUS[s.status] : s ? 'Day completed' : 'Not started'}</Badge></div>
      {!on ? <Button size="lg" variant="primary" icon={Play} className="w-full" busy={start.isPending} onClick={() => start.mutate(false)}>{s ? 'Start again today' : 'Start My Day'}</Button>
        : <>
          {near.length > 0 && s.status !== 'on_break' && <Card className="border-teal p-4"><div className="mb-3 flex items-center gap-2 font-semibold text-navy"><MapPin size={18} className="text-teal" />You have arrived. Who are you visiting?</div>
            <div className="grid gap-2">{near.map((p) => <button key={p.id} onClick={() => setPlace(p)} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3 text-left hover:bg-app"><span><strong className="block">{p.doctor.name}</strong><span className="text-sm text-muted">{p.clinic} · {metres(p.away)}</span></span><span className="shrink-0 rounded-lg bg-teal px-3.5 py-2 text-sm font-medium text-white">Check in</span></button>)}</div></Card>}
          {(gps === 'denied' || gps === 'unavailable') && <Notice tone="red">Location is not available, so your route is not being recorded. {gps === 'denied' ? 'Allow location for this site in your browser settings.' : 'Check that location is turned on.'} You can still check in with a reason.</Notice>}
          <Card className="p-4 text-sm"><div className="flex justify-between"><span className="text-muted">Started</span><strong>{time(s.started_at)} · {s.start_place}</strong></div><div className="mt-2 flex justify-between"><span className="text-muted">Location last sent</span><strong>{ago(sentAt ?? h.last_fix_at)}</strong></div>
            <p className="mt-3 border-t border-line pt-3 text-xs text-muted">Keep this page open while travelling. Browsers stop sharing location when the phone is locked or the page is in the background.</p></Card>
          <div className="grid grid-cols-2 gap-2.5"><Button size="lg" icon={Coffee} busy={rest.isPending} onClick={() => rest.mutate(s.status !== 'on_break')}>{s.status === 'on_break' ? 'End break' : 'Take a break'}</Button><Button size="lg" variant="navy" icon={Square} onClick={() => setAsk('end')}>End My Day</Button></div></>}
      <Targets />
      <div className="grid grid-cols-2 gap-3"><Kpi label="Planned visits today" value={h.plan.length} note={h.plan.length ? `${left} remaining` : undefined} /><Kpi label="Visits completed" value={h.today.visits} /><Kpi label="Doctors met" value={h.today.met} /><Kpi label="Distance travelled" value={km(h.today.distance_m)} />
        <Link to="/executive/referrals" className="relative col-span-2 block rounded-xl"><Kpi label="Patient referrals today" value={num(h.referrals_today)} note={`${num(h.referrals_month)} this month`} /><span className="absolute top-1/2 right-4 flex -translate-y-1/2 items-center gap-1 text-sm font-medium text-teal-dark">View details<ChevronRight size={16} /></span></Link></div>
      {next && <Card title="Next planned visit"><PlanItem p={next} />{free && placeOf(next.doctor_id) && <div className="px-5 pb-4"><Button variant="primary" className="min-h-11 w-full" onClick={() => setPlace(placeOf(next.doctor_id))}>Check in</Button></div>}</Card>}
      <Card title={`Pending follow-ups${follow.length ? ` (${follow.length})` : ''}`}>{follow.length ? follow.map((f: any) => <div key={f.id} className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm"><div><strong>{f.doctor}</strong><div className="text-muted">{f.note || 'Follow up'}</div><div className={cx('text-xs', f.due_date < today() ? 'font-medium text-[#a02c2c]' : 'text-muted')}>{f.due_date < today() ? 'Overdue since' : 'Due'} {date(f.due_date)}</div></div><Button size="sm" className="min-h-10" disabled={done.isPending} onClick={() => done.mutate(f)}>Done</Button></div>) : <Empty title="No pending follow-ups" />}</Card>
      {place && <CheckIn place={place} onClose={() => setPlace(null)} />}
      {unmet && <Modal title="Meet the doctor first" onClose={() => setUnmet(null)} footer={<><Button onClick={() => setUnmet(null)}>Close</Button>{free && placeOf(unmet.doctor_id) && <Button variant="primary" onClick={() => { setPlace(placeOf(unmet.doctor_id)); setUnmet(null) }}>Check in now</Button>}</>}>
        <p className="text-sm">You have not met <strong>{unmet.doctor}</strong> since this follow-up was set, so it cannot be marked as done.</p><p className="mt-3 text-sm text-muted">{on ? 'Check in at the clinic and record the meeting.' : 'Start your day, check in at the clinic and record the meeting.'} A follow-up that is due is then completed for you.</p></Modal>}
      {ask === 'start' && <FormModal title="Location not available" submit="Start without location" busy={start.isPending} onClose={() => setAsk(null)} onSubmit={() => start.mutate(true)}><Notice>Your location could not be read. Allow location for this site in your browser settings, then try again. If you start without it, your route will not be recorded.</Notice></FormModal>}
      {ask === 'end' && <FormModal title="End your day?" submit="End My Day" busy={finish.isPending} onClose={() => setAsk(null)} onSubmit={() => finish.mutate()}><p className="text-sm">Location tracking will stop and your daily summary will be created.{left > 0 && ` You still have ${left} planned ${left === 1 ? 'visit' : 'visits'}.`}</p></FormModal>}
      {end && <DaySummary items={summary(end)} onClose={() => setEnd(null)} />}
    </>
  }}</Load>
}
const PlanItem = ({ p }: { p: any }) => <div className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm"><div>{p.time && <div className="text-xs font-medium text-teal-dark">{clock(p.time)}</div>}<strong className={cx(p.done && 'text-muted line-through')}>{p.doctor}</strong><div className="text-muted">{[p.clinic, p.address].filter(Boolean).join(', ')}</div>{p.note && <div className="mt-1">{p.note}</div>}{p.priority === 1 && <div className="mt-1.5"><Badge tone="amber">High priority</Badge></div>}</div>
  {p.done ? <Badge tone="green">Visited</Badge> : p.latitude != null && <a href={mapsUrl(p)} target="_blank" rel="noreferrer" aria-label={`Directions to ${p.doctor}`} className="grid size-11 shrink-0 place-items-center rounded-full bg-teal-soft text-teal-dark"><Navigation size={18} /></a>}</div>

function Doctors() {
  const q = useRpc<any[]>('executive_doctors'), { fix, home } = useField(), [text, setText] = useState(''), [near, setNear] = useState(false), [own, setOwn] = useState<any>(null)
  const [open, setOpen] = useState<any>(null), [ask, setAsk] = useState(false), here = fix ?? own
  const toggle = async (v: boolean) => { setNear(v); if (v && !fix) setOwn(await locateOnce()) }
  return <><div className="flex items-center justify-between"><h1 className="text-lg font-semibold text-navy">My doctors</h1><Button size="sm" icon={Plus} onClick={() => setAsk(true)}>New doctor</Button></div>
    <SearchBox value={text} onChange={setText} placeholder="Search doctor, clinic or area" /><Toggle label="Nearby only (within 5 km)" checked={near} onChange={toggle} />
    <Load q={q}>{(list) => {
      const seen = new Set(), rows = nearest(list, here).filter((p) => !seen.has(p.doctor.id) && seen.add(p.doctor.id)).filter((p) => (!near || (p.away != null && p.away < 5000)) && `${p.doctor.name} ${p.doctor.speciality} ${p.doctor.locations.map((l: any) => l.clinic + l.address).join(' ')}`.toLowerCase().includes(text.toLowerCase()))
      return rows.length ? <Card>{rows.map((p) => <button key={p.doctor.id} onClick={() => setOpen(p.doctor)} className="flex w-full items-center justify-between gap-3 border-b border-line px-5 py-4 text-left text-sm last:border-0"><span><strong>{p.doctor.name}</strong><span className="block text-muted">{[p.doctor.speciality, p.clinic].filter(Boolean).join(' · ')}</span><span className="block text-xs text-muted">Last visit: {p.doctor.last_visit ? date(p.doctor.last_visit) : 'none yet'} · {p.doctor.referrals} referrals</span></span>{p.away != null && <span className="shrink-0 text-xs text-muted">{metres(p.away)}</span>}</button>)}</Card>
        : <Card><Empty title={list.length ? 'No doctors match' : 'No doctors assigned yet'}>{!list.length && 'Your administrator assigns doctors to you.'}</Empty></Card>
    }}</Load>
    {open && <DoctorSheet d={open} home={home.data} onClose={() => setOpen(null)} />}{ask && <NewDoctor onClose={() => setAsk(false)} />}</>
}
function DoctorSheet({ d, home, onClose }: { d: any; home: any; onClose: () => void }) {
  const [tab, setTab] = useState('details'), [place, setPlace] = useState<any>(null), [call, setCall] = useState(false), on = home?.session && !home.session.ended_at && !home.visit
  const h = useRpc('executive_history', { p_from: addDays(today(), -730), p_to: today(), p_doctor: d.id }, { enabled: tab === 'history' }), log = useAction((p: object) => rpc('log_phone_call', { p_doctor: d.id, p }), 'Call saved', () => setCall(false))
  if (place) return <CheckIn place={place} onClose={onClose} />
  if (call) return <CallForm title={`Telephone call: ${d.name}`} busy={log.isPending} onSubmit={(p) => log.mutate(p)} onClose={() => setCall(false)} />
  return <Modal title={d.name} onClose={onClose}><Tabs value={tab} onChange={setTab} tabs={[['details', 'Details'], ['history', 'Visits'], ['link', 'Referral link']]} /><div className="pt-4">
    {tab === 'details' && <div className="grid gap-4"><Facts items={[['Speciality', d.speciality], ['Qualification', d.qualification], ['Visits by you', d.visits], ['Patients referred', d.referrals]]} />
      <div className="grid grid-cols-2 gap-2">{d.phone && <a href={`tel:${d.phone}`} className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line text-sm font-medium"><Phone size={16} />Call</a>}<Button className="min-h-11" icon={PhoneCall} onClick={() => setCall(true)}>Record a call</Button></div>
      {d.locations.map((l: any) => <div key={l.id} className="rounded-xl border border-line p-3.5 text-sm"><strong>{l.clinic}</strong><p className="text-muted">{l.address ?? 'No address recorded'}</p><div className="mt-3 flex gap-2">{l.latitude != null && <a href={mapsUrl(l)} target="_blank" rel="noreferrer" className="flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-line font-medium"><Navigation size={16} />Directions</a>}<Button variant="primary" className="flex-1" disabled={!on} onClick={() => setPlace({ ...l, doctor: d })}>Check in</Button></div></div>)}
      {!on && <p className="text-xs text-muted">{home?.visit ? 'Finish your current visit to check in here.' : 'Start your day to check in.'}</p>}</div>}
    {tab === 'history' && <Load q={h}>{(x) => <VisitList rows={x.visits} />}</Load>}
    {tab === 'link' && (d.link_token ? <LinkCard token={d.link_token} doctor={d.name} /> : <Notice>This doctor has no active referral link. Ask your administrator.</Notice>)}</div></Modal>
}
function NewDoctor({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState<any>({ name: '', qualification: '', speciality: '', phone: '', clinic_name: '', address: '' }), [at, setAt] = useState<any>(null), set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  const save = useAction(() => rpc('request_doctor', { p: { ...f, latitude: at?.lat ?? null, longitude: at?.lng ?? null } }), 'Sent to the administrator for approval', onClose)
  return <FormModal title="Request a new doctor" submit="Send request" onClose={onClose} busy={save.isPending} onSubmit={() => save.mutate()}><Input label="Doctor name" required voice value={f.name} onChange={set('name')} /><Input label="Clinic or hospital" required voice value={f.clinic_name} onChange={set('clinic_name')} /><Input label="Speciality" voice value={f.speciality} onChange={set('speciality')} /><Input label="Qualification" voice value={f.qualification} onChange={set('qualification')} /><PhoneInput label="Professional contact number" value={f.phone} onChange={(phone) => setF({ ...f, phone })} /><Input label="Address" voice value={f.address} onChange={set('address')} />
    <Button icon={MapPin} onClick={async () => setAt(await locateOnce())}>{at ? `Location added (within ${Math.round(at.accuracy)} m)` : 'I am at the clinic: add location'}</Button></FormModal>
}
const VisitList = ({ rows }: { rows: any[] }) => rows.length ? <ul className="text-sm">{rows.map((v) => <li key={v.id} className="border-t border-line py-3 first:border-0"><div className="flex justify-between gap-2"><strong>{v.doctor}</strong><span className="shrink-0 text-xs text-muted">{date(v.checked_in_at)}, {time(v.checked_in_at)}</span></div><div className="text-muted">{v.outcome ? OUTCOME[v.outcome] : v.auto_closed ? 'Not completed' : 'In progress'}{v.meeting_ended_at && ` · ${duration((+new Date(v.meeting_ended_at) - +new Date(v.meeting_started_at)) / 1000)} meeting`}</div>{v.notes && <p className="mt-1">{v.notes}</p>}{v.follow_up_date && <p className="mt-1 text-xs text-muted">Follow-up: {date(v.follow_up_date)}</p>}</li>)}</ul> : <Empty title="No visits in this period" />

function Plan() {
  const { home, fix } = useField(), docs = useRpc<any[]>('executive_doctors'), [place, setPlace] = useState<any>(null), s = home.data?.session
  const blocked = !home.data || !docs.data ? 'Loading…' : home.data.visit ? 'Finish your current visit first.' : !s || s.ended_at ? 'Press Start My Day on Home first.' : s.status === 'on_break' ? 'End your break on Home first.' : null
  const start = (id: string) => { const p = nearest(docs.data ?? [], fix).find((x) => x.doctor.id === id); if (p) setPlace(p) }
  return <><Planner stripTop="top-13" start={{ blocked, start }} />{place && <CheckIn place={place} onClose={() => setPlace(null)} />}</>
}
function History() {
  const [r, setR] = useState(preset('this_week')), q = useRpc('executive_history', { p_from: r.from, p_to: r.to })
  return <><h1 className="text-lg font-semibold text-navy">History</h1><DateRange value={r} onChange={setR} /><Load q={q}>{(h) => <>{h.days.map((s: any) => <Card key={s.session_id} title={date(s.work_date)} actions={<span className="text-xs text-muted">{time(s.started_at)} to {s.ended_at ? time(s.ended_at) : 'now'}{s.auto_closed && ' (closed automatically)'}</span>}><Facts className="px-5 pb-4" items={summary(s).slice(0, 9)} /></Card>)}<Card title="Visits and calls"><div className="px-5 pb-3"><VisitList rows={h.visits} /></div></Card></>}</Load></>
}
function Profile() {
  const { home } = useField(), { user, signOut } = useAuth(), on = home.data?.session && !home.data.session.ended_at
  return <><h1 className="text-lg font-semibold text-navy">Profile</h1><Load q={home}>{(h) => <><Card className="p-5"><Facts items={[['Name', h.executive.name], ['Executive ID', h.executive.code], ['Username', user?.username], ['Contact', h.executive.phone], ['Centre', h.executive.centre], ['Territory', [h.executive.territory, h.executive.region].filter(Boolean).join(', ') || '–'], ['Working hours', `${h.executive.work_start.slice(0, 5)} to ${h.executive.work_end.slice(0, 5)}`], ['Visits this month', h.month_visits]]} /></Card>
    <Card title="Registered home location"><p className="px-5 pb-4 text-sm">{h.executive.home ? <>{h.executive.home.address}<span className="block text-muted">{h.executive.home.latitude}, {h.executive.home.longitude}</span></> : 'Not registered'}<span className="mt-2 block text-xs text-muted">Visible only to you and administrators. Used to estimate your return distance.</span></p></Card></>}</Load>
    <Card title="About location"><p className="px-5 pb-4 text-sm text-muted">Your location is recorded only between Start My Day and End My Day, and only while this page is open.</p></Card>
    <Button className="w-full" icon={LogOut} disabled={on} onClick={signOut}>Sign out</Button>{on && <p className="text-center text-xs text-muted">End your day before signing out.</p>}</>
}
export default function ExecutiveApp() {
  return <FieldProvider><MobileShell wide={useLocation().pathname === '/executive/plan'} status={<GpsPill />} nav={[['/executive', 'Home', House], ['/executive/doctors', 'Doctors', Stethoscope], ['/executive/plan', 'Planner', CalendarDays], ['/executive/history', 'History', HistoryIcon], ['/executive/profile', 'Profile', UserRound]]}>
    <VisitBar /><Routes><Route index element={<Home />} /><Route path="doctors" element={<Doctors />} /><Route path="plan" element={<Plan />} /><Route path="referrals" element={<Referrals />} /><Route path="history" element={<History />} /><Route path="profile" element={<Profile />} /><Route path="*" element={<Navigate to="/executive" replace />} /></Routes></MobileShell></FieldProvider>
}
