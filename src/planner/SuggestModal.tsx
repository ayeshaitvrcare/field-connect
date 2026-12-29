import { Pencil, RefreshCw, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useRpc } from '../lib/data'
import { addDays, today } from '../lib/format'
import { rpc } from '../lib/supabase'
import { Badge, Button, Empty, FormModal, Input, Modal, Notice, Select, Toggle, cx } from '../ui'
import { groupName } from './parts'
import { NATIONAL_HOLIDAYS, clock, dayList, longDay, mins, overlaps, shortDay, suggest, type Config, type Options, type Suggestion } from './plan'

export const SPANS = [1, 3, 7, 15, 30].map((n) => ({ value: String(n), label: `${n} ${n === 1 ? 'Day' : 'Days'}` }))
const minutes = (list: number[], now: number) => [...new Set([...list, now])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: n ? `${n} minutes` : 'None' }))

export function SuggestModal({ plan, executive, from, days, onClose, onSaved }: { plan: any; executive?: string; from: string; days: number; onClose: () => void; onSaved: (n: number) => void }) {
  const q = useRpc<Options>('planner_options', { p_executive: executive ?? null }), o = q.data
  const [c, setC] = useState<Config>({ from: from < today() ? today() : from, days, start: plan.work_start, end: plan.work_end, lunch: '13:00', lunchMin: 45, max: Math.min(Math.max(plan.daily_target, 1), 15), minutes: 30, buffer: 20, area: '', noSunday: true, skip: [] })
  const [holidays, setHolidays] = useState(true), [variant, setVariant] = useState(0), [rows, setRows] = useState<Suggestion[] | null>(null), [edit, setEdit] = useState(false), set = (p: Partial<Config>) => setC((x) => ({ ...x, ...p }))
  const period = dayList(c.from, c.days), known = period.filter((d) => NATIONAL_HOLIDAYS[d.slice(5)]), skip = holidays ? [...new Set([...known.filter((d) => !c.skip.includes('-' + d)), ...c.skip.filter((d) => !d.startsWith('-'))])] : []
  const run = async (v: number) => { const fresh = (await q.refetch()).data ?? o; if (!fresh) return; setVariant(v); setEdit(false); setRows(suggest({ ...c, skip }, fresh, plan.working_days, v)) }
  const save = useAction(async () => { onSaved(await rpc('save_planned_visits', { p_executive: executive ?? null, p_visits: rows!.map((r) => ({ category: 'doctor', doctor_id: r.doctor.id, date: r.date, time: r.time, duration: r.duration, purpose: r.purpose, priority: r.doctor.priority })) })) })
  const areas = useMemo(() => [...new Set((o?.doctors ?? []).flatMap((d) => d.area ?? []))].sort(), [o])
  const change = (key: string, p: Partial<Suggestion>) => setRows((all) => all!.map((r) => (r.key === key ? { ...r, ...p } : r)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)))
  const bad = (r: Suggestion) => (!r.date || !r.time ? 'Choose a date and time' : r.date < today() ? 'This day has passed' : [...rows!.filter((x) => x.key !== r.key), ...(o?.booked ?? []).map((b) => ({ ...b, doctor: { id: b.doctor_id } }))].some((x) => x.date === r.date && x.doctor.id === r.doctor.id) ? 'Already planned on this day'
    : overlaps(mins(r.time), r.duration, [...rows!.filter((x) => x.key !== r.key && x.date === r.date), ...(o?.booked ?? []).filter((b) => b.date === r.date)]) ? 'Overlaps with another visit' : null)

  if (!rows) return <FormModal title="Suggest visits" submit="Show suggestions" busy={q.isFetching && !o} onClose={onClose} onSubmit={() => run(0)}>
    <p className="text-sm text-muted">Visits already planned are kept. You see the suggestions before anything is saved.</p>
    <div className="grid grid-cols-2 gap-3"><Input label="Start date" type="date" required min={today()} value={c.from} onChange={(e) => e.target.value && set({ from: e.target.value })} /><Select label="Duration" value={c.days} onChange={(e) => set({ days: Number(e.target.value) })} options={SPANS} />
      <Input label="Work starts" type="time" required value={c.start} onChange={(e) => set({ start: e.target.value })} /><Input label="Work ends" type="time" required min={c.start} value={c.end} onChange={(e) => set({ end: e.target.value })} />
      <Input label="Lunch at" type="time" required disabled={!c.lunchMin} value={c.lunch} onChange={(e) => set({ lunch: e.target.value })} /><Select label="Lunch break" value={c.lunchMin} onChange={(e) => set({ lunchMin: Number(e.target.value) })} options={minutes([0, 30, 45, 60], c.lunchMin)} />
      <Select label="Average meeting" value={c.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })} options={minutes([15, 20, 30, 45, 60], c.minutes)} /><Select label="Travel between visits" value={c.buffer} onChange={(e) => set({ buffer: Number(e.target.value) })} options={minutes([0, 10, 15, 20, 30, 45, 60], c.buffer)} />
      <Select label="Most visits in a day" value={c.max} onChange={(e) => set({ max: Number(e.target.value) })} options={Array.from({ length: 15 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} /><Select label="Area" value={c.area} onChange={(e) => set({ area: e.target.value })} empty="All areas" options={areas.map((a) => ({ value: a, label: a }))} /></div>
    <div><Toggle label="Exclude Sundays" checked={c.noSunday} onChange={(noSunday) => set({ noSunday })} /><Toggle label="Exclude holidays" checked={holidays} onChange={setHolidays} />
      {holidays && <div className="mt-1 grid gap-2"><div className="flex flex-wrap gap-2">{skip.sort().map((d) => <button key={d} type="button" aria-label={`Do not skip ${shortDay(d)}`} onClick={() => set({ skip: known.includes(d) ? [...c.skip, '-' + d] : c.skip.filter((x) => x !== d) })} className="flex min-h-10 items-center gap-1.5 rounded-lg bg-teal-soft px-3 text-sm text-teal-dark">{shortDay(d)}{NATIONAL_HOLIDAYS[d.slice(5)] && `, ${NATIONAL_HOLIDAYS[d.slice(5)]}`}<X size={14} /></button>)}</div>
        <Select label="Add a holiday" value="" onChange={(e) => e.target.value && set({ skip: [...c.skip.filter((x) => x !== '-' + e.target.value), e.target.value] })} empty="Choose a day" options={period.filter((d) => !skip.includes(d)).map((d) => ({ value: d, label: shortDay(d) }))} hint="26 January, 15 August and 2 October are left out by themselves." /></div>}</div>
  </FormModal>

  const byDay = [...new Set(rows.map((r) => r.date))], wrong = rows.some(bad)
  return <Modal wide title="Suggested visits" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button icon={RefreshCw} busy={q.isFetching} onClick={() => run(variant + 1)}>Regenerate</Button>{rows.length > 0 && <><Button icon={Pencil} aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Finish editing' : 'Edit Suggestions'}</Button><Button variant="primary" busy={save.isPending} disabled={wrong} onClick={() => save.mutate()}>Accept All ({rows.length})</Button></>}</>}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted"><span>{rows.length} {rows.length === 1 ? 'visit' : 'visits'} on {byDay.length} {byDay.length === 1 ? 'day' : 'days'}. Nothing is saved yet.</span><Button size="sm" variant="ghost" className="min-h-10" onClick={() => setRows(null)}>Change settings</Button></div>
    {!rows.length && <Empty title="No visits to suggest">No assigned doctor is due in this period, or the days are already full. Try a longer period, another area or more visits in a day.</Empty>}
    <div className="grid gap-5">{byDay.map((d) => <section key={d}><h3 className="mb-2 font-semibold text-navy">{d ? longDay(d) : 'No date'}</h3><ul className="grid gap-2">{rows.filter((r) => r.date === d).map((r) => { const wrongHere = bad(r); return <li key={r.key} className={cx('rounded-xl border p-3 text-sm', wrongHere ? 'border-[#e3a3a3]' : 'border-line')}>
      <div className="flex items-start gap-3"><strong className="w-20 shrink-0 text-navy tabular-nums">{clock(r.time)}</strong><div className="min-w-0 flex-1"><strong>{r.doctor.name}</strong><div className="text-muted">{[r.doctor.speciality, r.doctor.area, groupName(r.doctor.group)].filter(Boolean).join(' · ')}</div><div className="mt-1.5 flex flex-wrap gap-1.5">{r.reasons.map((x) => <Badge key={x} tone={/commitment|Overdue/.test(x) ? 'amber' : 'teal'}>{x}</Badge>)}</div></div>
        {edit && <button type="button" aria-label={`Remove ${r.doctor.name}`} onClick={() => setRows(rows.filter((x) => x !== r))} className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-app"><X size={18} /></button>}</div>
      {edit && <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm"><Input label="Date" type="date" min={today()} max={addDays(today(), 90)} value={r.date} onChange={(e) => e.target.value && change(r.key, { date: e.target.value })} /><Input label="Time" type="time" step={300} value={r.time} onChange={(e) => e.target.value && change(r.key, { time: e.target.value })} /></div>}
      {wrongHere && <div className="mt-2"><Notice tone="red">{wrongHere}</Notice></div>}</li> })}</ul></section>)}</div>
  </Modal>
}
