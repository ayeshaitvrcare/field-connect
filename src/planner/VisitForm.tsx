import { useMemo, useState } from 'react'
import { useAction, useRpc } from '../lib/data'
import { addDays, today } from '../lib/format'
import { rpc } from '../lib/supabase'
import { Button, FormModal, Input, Modal, Notice, Picker, Select, TextArea, cx, type Option } from '../ui'
import { Brief, DoctorFacts, groupName } from './parts'
import { CATEGORY, DURATIONS, PURPOSES, clock, freeSlot, hhmm, longDay, mins, nowMins, overlaps, shortDay, since, type Doctor, type Move, type Options, type Visit } from './plan'

const TIMES = Array.from({ length: 64 }, (_, i) => hhmm(360 + i * 15)) // 6:00 AM to 9:45 PM
type Hours = { start: string; end: string }

/** Choices of time for a day. Times already taken in this schedule cannot be chosen. */
function useTimes(options: Options | undefined, day: string, duration: number, current: string, ignore?: string) {
  const others = useMemo(() => (options?.booked ?? []).filter((b) => b.date === day && b.id !== ignore), [options, day, ignore])
  return { others, list: [...new Set([...TIMES, ...(current ? [current] : [])])].sort().map((t) => ({ value: t, label: clock(t), taken: overlaps(mins(t), duration, others) })) }
}
const TimeSelect = ({ value, onChange, list }: { value: string; onChange: (v: string) => void; list: (Option & { taken: boolean })[] }) => (
  <Select label="Time" required value={value} onChange={(e) => onChange(e.target.value)} empty="Select" options={list.map((t) => ({ value: t.value, label: t.taken ? `${t.label} (taken)` : t.label }))} />
)
const firstFree = (options: Options | undefined, day: string, duration: number, h: Hours, ignore?: string, want = 0) => {
  const t = freeSlot((options?.booked ?? []).filter((b) => b.date === day && b.id !== ignore), Math.max(want, mins(h.start), day === today() ? Math.ceil(nowMins() / 15) * 15 : 0), duration, mins(h.start), mins(h.end))
  return t === undefined ? '' : hhmm(t)
}
export type Clash = { clash: string; free: string | null }
export const ClashNotice = ({ c, onUse }: { c: Clash; onUse: (t: string) => void }) => <Notice><strong>This time is taken by {c.clash}.</strong>{c.free ? <span className="mt-2 block"><Button size="sm" className="min-h-10" onClick={() => onUse(c.free!)}>Use {clock(c.free)} instead</Button></span> : <span className="block">There is no free time left on this day. Choose another day.</span>}</Notice>

/** With `pick`, a doctor chosen from the list. Dropped on a day, only the time is asked; tapped, the day and time. The rest is one tap away. */
export function VisitForm({ visit, day, pick, executive, executives, hours, onClose, onSaved }: { visit?: Visit; day?: string; pick?: { doctor: Doctor; dropped?: boolean; part?: 'morning' | 'afternoon' }; executive?: string; executives?: Option[]; hours: Hours; onClose: () => void; onSaved: (undo?: Move) => void }) {
  const [who, setWho] = useState(executive), q = useRpc<Options>('planner_options', { p_executive: who ?? null }), o = q.isPlaceholderData ? undefined : q.data
  const [more, setMore] = useState(!pick), [part, setPart] = useState(pick?.part)
  const [f, setF] = useState({ category: visit?.category ?? 'doctor', doctor_id: visit?.doctor_id ?? pick?.doctor.id ?? '', place_name: visit?.doctor_id ? '' : visit?.name ?? '', area: visit?.doctor_id ? '' : visit?.area ?? '', date: visit ? (visit.date < today() ? today() : visit.date) : day ?? today(), time: visit?.time ?? '', duration: visit?.duration ?? 30, purpose: visit?.purpose ?? (visit ? '' : PURPOSES[0]), priority: visit?.priority ?? pick?.doctor.priority ?? 2, remarks: visit?.remarks ?? '' })
  const [clash, setClash] = useState<Clash | null>(null), set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setClash(null) }
  const at = f.time || (o ? firstFree(o, f.date, f.duration, hours, visit?.id, part === 'afternoon' ? 840 : 0) : ''), { list } = useTimes(o, f.date, f.duration, at, visit?.id)
  const askDate = more || !pick?.dropped || (!!o && !at) || (!!clash && !clash.free) // a full day needs another date
  const doctor = o?.doctors.find((d) => d.id === f.doctor_id), isDoctor = f.category === 'doctor', places = (o?.places ?? []).filter((p) => p.category === f.category)
  const twice = isDoctor && !!f.doctor_id && (o?.booked ?? []).some((b) => b.doctor_id === f.doctor_id && b.date === f.date && b.id !== visit?.id)
  const save = useAction(async (time: string) => {
    const r = await rpc('save_planned_visit', { p: { ...f, time, id: visit?.id, executive_id: who, doctor_id: isDoctor ? f.doctor_id || null : null } })
    if (r.clash) return setClash(r)
    onSaved(visit && (visit.date !== f.date || visit.time !== time) ? { id: visit.id, date: visit.date, time: visit.time } : undefined)
  })
  return <FormModal title={visit ? 'Edit visit' : pick ? `Schedule ${pick.doctor.name}` : 'Add visit'} submit={visit ? 'Update Visit' : 'Save Visit'} busy={save.isPending} onClose={onClose} onSubmit={() => { if (!twice) save.mutate(at) }}>
    {executives && !visit && !pick && <Picker label="Executive" required value={who ?? ''} onChange={(v) => { setWho(v); set({ doctor_id: '', time: '' }) }} options={executives} />}
    {pick ? <p className="text-sm text-muted">{!askDate && <strong className="mb-0.5 block text-base font-semibold text-navy">{longDay(f.date)}</strong>}{[pick.doctor.area, `Last visited: ${since(pick.doctor.last_visit).toLowerCase()}`].filter(Boolean).join(' · ')}</p> : isDoctor ? <><Picker label="Doctor" required placeholder={o && !o.doctors.length ? 'No doctors assigned' : 'Search and select'} disabled={!o?.doctors.length} value={f.doctor_id} onChange={(doctor_id) => set({ doctor_id, ...(!visit && { priority: o?.doctors.find((d) => d.id === doctor_id)?.priority ?? 2 }) })} options={(o?.doctors ?? []).map((d) => ({ value: d.id, label: `${d.name}${d.area ? `, ${d.area}` : ''}`, note: [groupName(d.group), d.last_visit ? since(d.last_visit) : 'new'].filter(Boolean).join(' · ') }))} />
      {doctor && <><DoctorFacts d={doctor} /><Brief executive={who} doctorId={doctor.id} doctor={doctor} title="Previous conversation" /></>}</>
      : <><Input label={`${CATEGORY[f.category]} name`} required voice maxLength={120} list="planner-places" value={f.place_name} onChange={(e) => { const known = places.find((p) => p.name === e.target.value); set({ place_name: e.target.value, ...(known?.area && { area: known.area }) }) }} /><datalist id="planner-places">{places.map((p) => <option key={p.name + p.area} value={p.name} />)}</datalist>
        <Select label="Area" value={f.area} onChange={(e) => set({ area: e.target.value })} empty="Select" options={[...new Set([...(o?.areas ?? []), ...(f.area ? [f.area] : [])])].map((a) => ({ value: a, label: a }))} /></>}
    <div className={cx('grid gap-3', askDate && 'grid-cols-2')}>{askDate && <Input label="Date" type="date" required min={today()} value={f.date} onChange={(e) => { setPart(undefined); set({ date: e.target.value, ...(!visit && { time: '' }) }) }} />}<TimeSelect value={at} onChange={(time) => set({ time })} list={list} />
      {more && <Select label="Expected duration" value={f.duration} onChange={(e) => set({ duration: Number(e.target.value) })} options={[...new Set([...DURATIONS, f.duration])].sort((a, b) => a - b).map((d) => ({ value: String(d), label: `${d} minutes` }))} />}
      {more && <Select label="Priority" value={f.priority} onChange={(e) => set({ priority: Number(e.target.value) })} options={[{ value: '1', label: 'High' }, { value: '2', label: 'Normal' }, { value: '3', label: 'Low' }]} />}</div>
    {more && <Select label="Purpose of visit" value={f.purpose} onChange={(e) => set({ purpose: e.target.value })} empty="Not specified" options={[...new Set([...PURPOSES, ...(f.purpose ? [f.purpose] : [])])].map((p) => ({ value: p, label: p }))} />}
    {more ? <TextArea label="Remarks (optional)" voice rows={2} maxLength={500} value={f.remarks} onChange={(e) => set({ remarks: e.target.value })} hint="Please do not write patient names or details here." /> : <Button size="sm" className="min-h-10 justify-self-start" onClick={() => setMore(true)}>More options</Button>}
    {twice && <Notice tone="red">{doctor?.name} is already planned on {shortDay(f.date)}. Choose another date.</Notice>}
    {clash && <ClashNotice c={clash} onUse={(time) => { set({ time }); save.mutate(time) }} />}
  </FormModal>
}

/** Changes only the day and time. The buttons cover the usual choices in one tap. */
export function Reschedule({ visit, options, hours, clash: first, to, onClose, onMove }: { visit: Visit; options?: Options; hours: Hours; clash?: Clash; to?: { date: string; time: string | null }; onClose: () => void; onMove: (m: Move) => Promise<Clash | void> }) {
  const [d, setD] = useState(to?.date ?? (visit.date < today() ? today() : visit.date)), [t, setT] = useState(to?.time ?? visit.time ?? ''), [clash, setClash] = useState<Clash | null>(first ?? null), [busy, setBusy] = useState(false)
  const { list } = useTimes(options, d, visit.duration, t, visit.id)
  const go = async (time: string) => { setBusy(true); const r = await onMove({ id: visit.id, date: d, time }).finally(() => setBusy(false)); if (r) setClash(r) }
  return <FormModal title={`Reschedule: ${visit.name}`} submit="Reschedule" busy={busy} onClose={onClose} onSubmit={() => go(t || firstFree(options, d, visit.duration, hours, visit.id))}>
    <p className="text-sm text-muted">Now planned for {shortDay(visit.date)}, {clock(visit.time)}.</p>
    <div className="flex flex-wrap gap-2">{[0, 1, 2, 7].map((n) => addDays(today(), n)).map((x, i) => <Button key={x} size="sm" className="min-h-10" aria-pressed={d === x} variant={d === x ? 'primary' : 'outline'} onClick={() => { setD(x); setClash(null) }}>{['Today', 'Tomorrow', shortDay(x), 'Next week'][i]}</Button>)}</div>
    <div className="grid grid-cols-2 gap-3"><Input label="Date" type="date" required min={today()} value={d} onChange={(e) => { setD(e.target.value); setClash(null) }} /><TimeSelect value={t} onChange={(v) => { setT(v); setClash(null) }} list={list} /></div>
    {clash && <ClashNotice c={clash} onUse={(v) => { setT(v); go(v) }} />}
  </FormModal>
}
export const Confirm = ({ title, text, action, busy, onYes, onClose }: { title: string; text: string; action: string; busy: boolean; onYes: () => void; onClose: () => void }) => <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" busy={busy} onClick={onYes}>{action}</Button></>}><p className="text-sm">{text}</p></Modal>
