import { useState } from 'react'
import { useRpc } from '../lib/data'
import { num, today } from '../lib/format'
import { Card, cx } from '../ui'
import { Bar, Ring, percent, toGo, type Goal } from '../ui/Progress'

const PERIODS = [['day', 'Today'], ['week', 'This week'], ['month', 'This month']] as const
const daysLeft = () => { const [y, m, d] = today().split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate() - d }

export function Targets() {
  const q = useRpc<Record<'day' | 'week' | 'month' | 'scans', Goal>>('my_targets', {}, { every: 60_000 }), [period, setPeriod] = useState<'day' | 'week' | 'month'>('day')
  if (!q.data) return null
  const visits = q.data[period], scans = q.data.scans, left = daysLeft()
  return <>
    <Card title="Visit target"><div className="px-5 pb-5">
      <div role="group" aria-label="Period" className="grid grid-cols-3 gap-1 rounded-xl bg-app p-1">{PERIODS.map(([k, label]) => <button key={k} type="button" aria-pressed={k === period} onClick={() => setPeriod(k)} className={cx('min-h-10 rounded-lg text-sm font-medium', k === period ? 'bg-teal text-white' : 'text-muted')}>{label}</button>)}</div>
      {visits.target ? <><div className="mt-4 mb-2.5 flex items-end justify-between gap-3"><div><span className="text-3xl font-semibold text-navy">{num(visits.done)}</span><span className="text-muted"> of {num(visits.target)} doctors met</span></div><strong className="text-teal-dark">{percent(visits)}%</strong></div>
        <Bar goal={visits} label="Visit target completed" /><p className="mt-2.5 text-sm font-medium text-ink">{toGo(visits)}</p></> : <p className="mt-4 text-sm text-muted">{num(visits.done)} doctors met. No target is set for this period.</p>}</div></Card>
    <Card title="Scan target this month"><div className="flex items-center gap-5 px-5 pb-5">
      {scans.target ? <><Ring goal={scans} label="Scans this month" /><div><p className="font-semibold text-navy">{percent(scans)}% of target completed</p><p className="mt-1 text-sm">{num(scans.done)} of {num(scans.target)} scans done</p><p className="text-sm font-medium">{toGo(scans)}</p><p className="mt-1 text-xs text-muted">{left ? `${left} ${left === 1 ? 'day' : 'days'} left after today` : 'Last day of the month'}</p></div></> : <p className="text-sm text-muted">{num(scans.done)} scans done. No target is set.</p>}</div></Card>
  </>
}
