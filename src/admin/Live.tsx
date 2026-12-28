import { useEffect, useState } from 'react'
import { Marker, Tooltip } from 'react-leaflet'
import { useSearchParams } from 'react-router'
import { useRpc, useTable } from '../lib/data'
import { STATUS, STATUS_COLOR, ago, duration, km, time } from '../lib/format'
import { Load, cx } from '../ui'
import { Map, Route, initials, pin } from '../ui/Map'

const state = (e: any) => (e.location_unavailable ? 'unavailable' : e.status)
const field = 'min-h-10 rounded-lg border border-[#29435f] bg-[#0f2033] px-3 text-sm text-[#dbe6f0] outline-none focus:border-[#19b5c4]'

export default function Live() {
  const q = useRpc<any[]>('live_executives', {}, { every: 15_000 }), centres = useTable('centres'), [params] = useSearchParams(), [sel, setSel] = useState<string | undefined>(params.get('executive') ?? undefined), [text, setText] = useState(''), [centre, setCentre] = useState('')
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t) }, [])
  const pick = q.data?.find((e) => e.executive_id === sel), route = useRpc('session_route', { p_session: pick?.session_id }, { enabled: !!pick, every: 30_000 })
  return <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col bg-[#0b1826] text-[#dbe6f0] md:h-dvh">
    <header className="flex flex-wrap items-center gap-3 border-b border-[#1d3450] px-5 py-3"><h1 className="mr-auto text-lg font-semibold text-white">Live Tracking<span className="ml-3 text-sm font-normal text-[#8fa3b8]">{q.data?.length ?? 0} on duty</span></h1>
      <input type="search" aria-label="Search executive" placeholder="Search executive" value={text} onChange={(e) => setText(e.target.value)} className={field} /><select aria-label="Centre" value={centre} onChange={(e) => setCentre(e.target.value)} className={field}><option value="">All centres</option>{centres.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></header>
    <Load q={q}>{(all) => {
      const rows = all.filter((e) => e.name.toLowerCase().includes(text.toLowerCase()) && (!centre || e.centre_id === centre)), shown = rows.filter((e) => e.latitude != null)
      const r = pick && route.data?.summary?.session_id === pick.session_id ? route.data : null
      const points: [number, number][] = pick ? [...(r?.points ?? []).map((p: any) => [p[0], p[1]]), ...(pick.latitude != null ? [[pick.latitude, pick.longitude]] : [])] as any : shown.map((e) => [e.latitude, e.longitude])
      return <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="max-h-64 shrink-0 overflow-auto border-[#1d3450] md:max-h-none md:w-72 md:border-r">{rows.length ? rows.map((e) => <button key={e.executive_id} onClick={() => setSel(sel === e.executive_id ? undefined : e.executive_id)} aria-pressed={sel === e.executive_id} className={cx('flex w-full items-center gap-3 border-b border-[#1d3450] px-4 py-3.5 text-left text-sm hover:bg-[#12273d]', sel === e.executive_id && 'bg-[#17314b]')}><span className="size-3 shrink-0 rounded-full" style={{ background: STATUS_COLOR[state(e)] }} /><span className="min-w-0"><strong className="block truncate font-medium text-white">{e.name}</strong><span className="text-xs text-[#8fa3b8]">{STATUS[state(e)]} · {ago(e.updated_at)}</span></span></button>)
          : <p className="p-6 text-sm text-[#8fa3b8]">{all.length ? 'No one matches this filter.' : 'No executives are on duty right now. They appear here after pressing Start My Day.'}</p>}</aside>
        <div className="relative min-h-80 flex-1"><Map dark className="absolute inset-0" points={points} fitKey={`${sel}-${!!r}-${centre}`}>{r && <Route route={r} />}
          {shown.map((e) => <Marker key={e.executive_id} zIndexOffset={1000} position={[e.latitude, e.longitude]} icon={pin(STATUS_COLOR[state(e)], initials(e.name), sel === e.executive_id ? 38 : 30)} eventHandlers={{ click: () => setSel(e.executive_id) }}><Tooltip>{e.name}: {STATUS[state(e)]}</Tooltip></Marker>)}</Map></div>
        {pick && <aside className="shrink-0 overflow-auto border-[#1d3450] p-5 text-sm md:w-80 md:border-l"><h2 className="text-base font-semibold text-white">{pick.name}</h2><p className="text-[#8fa3b8]">{pick.centre ?? 'No centre'}</p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-md bg-[#12273d] px-2.5 py-1.5 font-medium"><span className="size-2.5 rounded-full" style={{ background: STATUS_COLOR[state(pick)] }} />{STATUS[state(pick)]}</div>
          {pick.location_unavailable && <p className="mt-2 text-[#f0b4b4]">Not live. Showing the last position received{pick.updated_at ? ` ${ago(pick.updated_at)}` : ': none yet'}. Activity status: {STATUS[pick.status]}.</p>}{pick.near_home && <p className="mt-2 text-[#8fa3b8]">Near their home, so the position is hidden.</p>}
          <dl className="mt-4 divide-y divide-[#1d3450]">{([['Latitude', pick.latitude?.toFixed(6) ?? '–'], ['Longitude', pick.longitude?.toFixed(6) ?? '–'], ['GPS accuracy', pick.accuracy_m != null ? `${Math.round(pick.accuracy_m)} m` : '–'], ['Last update', pick.updated_at ? time(new Date(Math.min(Date.now(), +new Date(pick.updated_at))).toISOString()) : '–'], [pick.visit_open ? 'Current doctor' : 'Last doctor', pick.doctor ?? '–'], ['Clinic', pick.clinic ?? '–'], ['Meeting started', time(pick.meeting_started_at)],
            ['Meeting duration', pick.meeting_started_at ? duration(((pick.meeting_ended_at ? +new Date(pick.meeting_ended_at) : Date.now()) - +new Date(pick.meeting_started_at)) / 1000) : '–'], ['Visits today', pick.visits], ['Distance today (GPS)', km(pick.distance_m)]] as [string, any][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2.5"><dt className="text-[#8fa3b8]">{k}</dt><dd className="text-right font-medium text-white">{v}</dd></div>)}</dl></aside>}
      </div>
    }}</Load></div>
}
