import { ArrowLeft, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useRpc } from '../lib/data'
import { REFERRAL, date, inr, preset, time } from '../lib/format'
import { Badge, Card, Empty, Load, PeriodTabs, referralTone } from '../ui'

type Row = { id: string; doctor_id: string; doctor: string; patient: string; investigations: string | null; referred_at: string; status: string; revenue: number; expected: number }
const sum = (rows: Row[], k: 'revenue' | 'expected') => rows.reduce((n, r) => n + Number(r[k]), 0)
const patients = (n: number) => `${n} ${n === 1 ? 'patient' : 'patients'}`

/** The executive's own results: every patient referred to their credit, by doctor. */
export function Referrals() {
  const [range, setRange] = useState(preset('today')), q = useRpc<Row[]>('my_referrals', { p_from: range.from, p_to: range.to })
  return <><div className="flex items-center gap-2"><Link to="/executive" aria-label="Back to Home" className="-ml-2 grid size-11 place-items-center rounded-lg"><ArrowLeft size={20} /></Link><h1 className="text-lg font-semibold text-navy">Patient referrals</h1></div>
    <div className="flex flex-wrap gap-2"><PeriodTabs only={['today', 'this_week', 'this_month', 'last_month', 'custom']} value={range} onChange={setRange} /></div>
    <Load q={q.isPlaceholderData ? { ...q, data: undefined } : q}>{(rows) => {
      const groups = [...new Set(rows.map((r) => r.doctor_id))].map((id) => rows.filter((r) => r.doctor_id === id)).sort((a, b) => b.length - a.length || sum(b, 'revenue') - sum(a, 'revenue')), expected = sum(rows, 'expected')
      return <><Card className="p-5"><div className="text-sm text-muted">Revenue</div><div className="text-3xl font-semibold tracking-tight text-navy">{inr(sum(rows, 'revenue'))}</div>{expected > 0 && <p className="mt-0.5 text-sm text-muted">{inr(expected)} more expected from open referrals</p>}
        <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4">{([['Patients', rows.length], ['Completed', rows.filter((r) => r.status === 'completed').length], ['Doctors', groups.length]] as const).map(([k, v]) => <div key={k}><dd className="text-xl font-semibold text-navy">{v}</dd><dt className="text-xs text-muted">{k}</dt></div>)}</dl></Card>
        {!rows.length && <Card><Empty title="No patients referred in this period">Choose a longer period above.</Empty></Card>}
        {groups.map((list) => <Card key={range.from + range.to + list[0].doctor_id}><details open={rows.length <= 10 || groups.length === 1} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden"><span className="min-w-0 flex-1"><strong className="block text-navy">{list[0].doctor}</strong><span className="text-sm text-muted">{patients(list.length)}</span></span><strong className="tabular-nums">{inr(sum(list, 'revenue'))}</strong><ChevronDown size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" /></summary>
          <ul>{list.map((r) => <li key={r.id} className="flex items-start justify-between gap-3 border-t border-line px-5 py-3 text-sm"><div className="min-w-0"><div className="font-medium">{r.patient}</div><div className="text-muted">{r.investigations}</div><div className="mt-0.5 text-xs text-muted">{date(r.referred_at)}, {time(r.referred_at)}</div></div>
            <div className="shrink-0 text-right"><div className="font-medium tabular-nums">{Number(r.revenue) || !Number(r.expected) ? inr(r.revenue) : <span className="font-normal text-muted">{inr(r.expected)} expected</span>}</div><div className="mt-1"><Badge tone={referralTone(r.status)}>{r.status === 'completed' ? 'Completed' : REFERRAL[r.status]}</Badge></div></div></li>)}</ul></details></Card>)}
        {rows.length > 0 && <p className="text-xs text-muted">Revenue is the amount collected so far from patients referred in this period, less refunds. Expected amounts use the standard tariff.</p>}</>
    }}</Load></>
}
