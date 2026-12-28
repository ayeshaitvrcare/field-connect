import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, Empty } from '.'

export const TEAL = '#087F8C', ORANGE = '#C2701C'
const axis = { tick: { fill: '#5c6b7d', fontSize: 12 }, tickLine: false, axisLine: false } as const
const tip = { contentStyle: { borderRadius: 10, border: '1px solid #dfe5ec', fontSize: 13 }, itemStyle: { color: '#243447' }, labelStyle: { fontWeight: 600, color: '#142b45' } }
export type Series = { key: string; label: string; color?: string }
type P = { title: string; data: any[]; x: string; series: Series[]; format?: (v: number) => string; note?: ReactNode }

const Frame = ({ title, note, empty, height, children }: { title: string; note?: ReactNode; empty: boolean; height: number; children: ReactNode }) => (
  <Card title={title}>{empty ? <Empty title="No activity in this period" /> : <div className="px-3 pb-4" style={{ height }}>{children}</div>}{note && !empty && <p className="px-5 pb-4 text-xs text-muted">{note}</p>}</Card>
)
const has = (data: any[], s: Series[]) => data.some((d) => s.some((k) => Number(d[k.key])))

/** Ranked horizontal bars: the largest ten, highest first. */
export function Bars({ title, data, x, series, format = String, note }: P) {
  const top = data.map((d) => ({ ...d, ...Object.fromEntries(series.map((s) => [s.key, Number(d[s.key])])) }))
    .filter((d) => series.some((s) => d[s.key])).sort((a, b) => b[series[0].key] - a[series[0].key]).slice(0, 10)
  return <Frame {...{ title, note }} empty={!has(top, series)} height={Math.max(150, top.length * (series.length > 1 ? 42 : 32) + 60)}>
    <ResponsiveContainer><BarChart data={top} layout="vertical" barGap={2} margin={{ left: 8, right: 16 }}>
      <CartesianGrid horizontal={false} stroke="#edf1f5" /><XAxis type="number" {...axis} tickFormatter={format} allowDecimals={false} /><YAxis type="category" dataKey={x} {...axis} width={112} interval={0} tickFormatter={(v) => (String(v).length > 16 ? String(v).slice(0, 15) + '…' : v)} />
      <Tooltip {...tip} cursor={{ fill: '#f3f6fa' }} formatter={(v) => format(Number(v))} />{series.length > 1 && <Legend itemSorter={null} iconType="square" formatter={(v) => <span className="text-[13px] text-ink">{v}</span>} />}
      {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color ?? TEAL} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />)}
    </BarChart></ResponsiveContainer></Frame>
}
export function Trend({ title, data, x, series, format = String, note }: P) {
  return <Frame {...{ title, note }} empty={!has(data, series)} height={250}>
    <ResponsiveContainer><LineChart data={data} margin={{ left: 0, right: 16, top: 6 }}>
      <CartesianGrid vertical={false} stroke="#edf1f5" /><XAxis dataKey={x} {...axis} minTickGap={24} /><YAxis {...axis} width={48} tickFormatter={format} allowDecimals={false} />
      <Tooltip {...tip} formatter={(v) => format(Number(v))} />{series.length > 1 && <Legend itemSorter={null} iconType="plainline" formatter={(v) => <span className="text-[13px] text-ink">{v}</span>} />}
      {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.label} stroke={s.color ?? TEAL} strokeWidth={2} dot={data.length < 2 ? { r: 4 } : false} activeDot={{ r: 5 }} isAnimationActive={false} />)}
    </LineChart></ResponsiveContainer></Frame>
}
/** A small trend without axes, for a figure that already shows its value. */
export function Spark({ data, color, label }: { data: number[]; color: string; label: string }) {
  const top = Math.max(...data, 1), at = data.map((v, i) => `${((i / (data.length - 1)) * 100).toFixed(2)},${(26 - (Math.max(v, 0) / top) * 23).toFixed(2)}`).join(' ')
  return <svg role="img" aria-label={`${label}: ${data.join(', ')}`} viewBox="0 0 100 28" preserveAspectRatio="none" className="block h-8 w-full"><polygon points={`0,28 ${at} 100,28`} fill={color} opacity={0.12} /><polyline points={at} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
}
