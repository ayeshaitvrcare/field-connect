import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useRpc } from '../lib/data'
import { STATUS, ago, inr, inrShort, km, num, preset, shortDate } from '../lib/format'
import { Badge, Card, DateRange, Kpi, Load, Page, Table, type Col } from '../ui'
import { Bars, ORANGE, Trend } from '../ui/charts'

export const DutyBadge = ({ r }: { r: any }) => !r.on_duty ? <Badge>Off duty</Badge> : r.location_stale ? <Badge tone="red">Location unavailable</Badge> : <Badge tone="teal">{STATUS[r.status]}</Badge>
const place = (r: any) => !r.last_seen ? '–' : r.near_home ? 'Near home (hidden)' : <span title={`Updated ${ago(r.last_seen)}`}>{r.latitude?.toFixed(4)}, {r.longitude?.toFixed(4)}<span className="block text-xs text-muted">{ago(r.last_seen)}</span></span>

export default function Dashboard() {
  const [range, setRange] = useState(preset('today')), go = useNavigate(), a = { p_from: range.from, p_to: range.to }, every = 30_000
  const ex = useRpc<any[]>('executive_performance', a, { every }), total = useRpc<any[]>('business_performance', { p_by: 'total', ...a }, { every }), trend = useRpc<any[]>('daily_trend', a, { every })
  const cols: Col[] = [{ key: 'name', header: 'Executive', render: (r) => <strong className="font-medium text-navy">{r.name}</strong> }, { key: 'centre_name', header: 'Assigned centre' }, { key: 'status', header: 'Status', render: (r) => <DutyBadge r={r} /> }, { key: 'last_doctor', header: 'Current or last doctor' }, { key: 'last_seen', header: 'Last known location', render: place },
    { key: 'visits', header: 'Visits', right: true }, { key: 'met', header: 'Doctors met', right: true }, { key: 'referrals', header: 'Patients referred', right: true }, { key: 'distance_m', header: 'Distance', right: true, render: (r) => km(r.distance_m) }]
  return <Page title="Dashboard" actions={<DateRange value={range} onChange={setRange} />}><Load q={ex}>{(all) => {
    const rows = all.filter((r) => r.is_active || r.visits || r.referrals), sum = (k: string) => rows.reduce((s, r) => s + Number(r[k]), 0), t = total.data?.[0]
    return <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7"><Kpi label="Total executives" value={all.filter((r) => r.is_active).length} /><Kpi label="On duty now" value={all.filter((r) => r.on_duty).length} /><Kpi label="Doctor visits" value={num(sum('visits'))} /><Kpi label="Doctors met" value={num(sum('met'))} /><Kpi label="Patients referred" value={num(t?.referrals)} /><Kpi label="Investigations done" value={num(t?.investigations_completed)} /><Kpi label="Net collections" value={inr(t?.net_collections ?? 0)} /></div>
      <Card title="Executive activity"><Table cols={cols} rows={rows} onRow={(r: any) => go(`/admin/executives/${r.executive_id}`)} empty="No executives yet" hint="Add your marketing executives in the Executives section." /></Card>
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3"><Bars title="Doctor visits by executive" data={rows} x="name" series={[{ key: 'visits', label: 'Visits' }, { key: 'met', label: 'Doctors met', color: ORANGE }]} />
        {range.from === range.to ? <Bars title="Patient referrals by executive" data={rows} x="name" series={[{ key: 'referrals', label: 'Patients referred' }]} /> : <Trend title="Patient referrals by day" data={(trend.data ?? []).map((d) => ({ ...d, day: shortDate(d.day) }))} x="day" series={[{ key: 'referrals', label: 'Patients referred' }]} />}
        <Bars title="Net collections by executive" data={rows} x="name" format={inrShort} series={[{ key: 'net_collections', label: 'Net collections' }]} note="Payments received in this period, less refunds and adjustments." /></div></>
  }}</Load></Page>
}
