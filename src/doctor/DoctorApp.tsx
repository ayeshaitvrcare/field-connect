import { House, LogOut, Plus, QrCode, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'
import { useAuth } from '../lib/auth'
import { useRpc } from '../lib/data'
import { REFERRAL, addDays, date, inr, num, preset, today } from '../lib/format'
import { rpc } from '../lib/supabase'
import { Submitted } from '../referral/PublicReferral'
import { ReferralForm, type Context } from '../referral/ReferralForm'
import { Badge, Button, Card, DateRange, Empty, Kpi, Load, Notice, SearchBox, referralTone } from '../ui'
import { LinkCard } from '../ui/LinkCard'
import { MobileShell } from '../ui/MobileShell'
import { useQueryClient } from '@tanstack/react-query'

function Home() {
  const [range, setRange] = useState(preset('this_month')), [q, setQ] = useState('')
  const args = { p_from: range.from, p_to: range.to }, dash = useRpc('doctor_dashboard', args), list = useRpc<any[]>('doctor_referrals', args)
  return <Load q={dash}>{(d) => <>
    <div><h1 className="text-lg font-semibold text-navy">{d.doctor}</h1><p className="text-sm text-muted">{d.centre ?? 'No diagnostic centre mapped yet'}</p></div>
    <Link to="/doctor/refer" className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-teal font-semibold text-white"><Plus size={20} />Refer a patient</Link>
    <DateRange value={range} onChange={setRange} />
    <div className="grid grid-cols-2 gap-3"><Kpi label="Patients referred" value={num(d.referred)} /><Kpi label="Patients arrived" value={num(d.arrived)} /><Kpi label="Investigations completed" value={num(d.completed)} /><Kpi label="Pending referrals" value={num(d.pending)} />
      <div className="col-span-2"><Kpi label="Total Referral Value" value={inr(d.value)} note="Sum of standard tariffs for the investigations referred" /></div></div>
    {d.investigations.length > 0 && <Card title="Referrals by investigation"><ul className="px-5 pb-4 text-sm">{d.investigations.map((i: any) => <li key={i.name} className="flex justify-between gap-3 border-t border-line/70 py-2.5"><span>{i.name}</span><strong>{i.count}</strong></li>)}</ul></Card>}
    <Card title="Referral history"><div className="px-4 pb-3"><SearchBox value={q} onChange={setQ} placeholder="Search patient or reference" /></div>
      <Load q={list}>{(rows) => { const hits = rows.filter((r) => `${r.patient_name} ${r.reference}`.toLowerCase().includes(q.toLowerCase())); return hits.length ? <ul>{hits.map((r) => <li key={r.reference} className="border-t border-line px-5 py-3.5 text-sm">
        <div className="flex items-start justify-between gap-2"><strong>{r.patient_name}</strong><Badge tone={referralTone(r.status)}>{REFERRAL[r.status]}</Badge></div>
        <div className="mt-1">{r.investigations.join(', ')}</div><div className="mt-1 flex justify-between gap-2 text-muted"><span>{r.centre}</span><span>{inr(r.tariff)}</span></div>
        <div className="mt-1 text-xs text-muted">{r.reference} · {date(r.referred_at)}{r.patient_phone && ` · ${r.patient_phone}`}</div></li>)}</ul> : <Empty title="No referrals in this period" /> }}</Load></Card>
  </>}</Load>
}
function Refer() {
  const q = useRpc<Context | null>('doctor_refer_context'), [done, setDone] = useState(''), qc = useQueryClient()
  return <><h1 className="text-lg font-semibold text-navy">Refer a patient</h1><Load q={q}>{(c) => !c ? <Notice>No active diagnostic centre is mapped to your profile. Please contact the administrator.</Notice> : done ? <Submitted reference={done} onAgain={() => setDone('')} /> :
    <Card className="p-4"><p className="mb-4 text-sm text-muted">Referring to <strong className="text-ink">{c.centre_name}</strong></p><ReferralForm context={c} onSubmit={async (p) => { setDone((await rpc('doctor_submit_referral', { p })).reference); void qc.invalidateQueries(); scrollTo(0, 0) }} /></Card>}</Load></>
}
function MyLink() {
  const { signOut, user } = useAuth(), q = useRpc('doctor_dashboard', { p_from: addDays(today(), 0), p_to: today() })
  return <><h1 className="text-lg font-semibold text-navy">My referral link</h1><Load q={q}>{(d) => <Card className="p-6">{d.link_token ? <LinkCard token={d.link_token} doctor={d.doctor} /> : <Notice>Your referral link is not active. Please contact the administrator.</Notice>}</Card>}</Load>
    <Card className="flex items-center justify-between p-4 text-sm"><span>Signed in as <strong>{user?.username}</strong></span><Button icon={LogOut} onClick={signOut}>Sign out</Button></Card></>
}
export default function DoctorApp() {
  return <MobileShell nav={[['/doctor', 'Home', House], ['/doctor/refer', 'Refer', UserPlus], ['/doctor/link', 'My link', QrCode]]}>
    <Routes><Route index element={<Home />} /><Route path="refer" element={<Refer />} /><Route path="link" element={<MyLink />} /><Route path="*" element={<Navigate to="/doctor" replace />} /></Routes></MobileShell>
}
