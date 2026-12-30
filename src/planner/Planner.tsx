import { useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Plus, Sparkles, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAction, useRpc } from '../lib/data'
import { addDays, today } from '../lib/format'
import { rpc } from '../lib/supabase'
import { Button, Load, Picker, Select, cx, useToast, type Option } from '../ui'
import { Board, type Drop } from './Board'
import { SPANS, SuggestModal } from './SuggestModal'
import { Confirm, Reschedule, VisitForm, type Clash } from './VisitForm'
import { VisitPanel, type StartVisit } from './VisitPanel'
import { dayList, freeSlot, hhmm, isPending, mins, reorder, shortDay, type Doctor, type Move, type Options, type Visit } from './plan'

type Open = { kind: 'add'; day: string; pick?: { doctor: Doctor; dropped?: boolean; part?: Drop['part'] } } | { kind: 'suggest' } | { kind: 'view' | 'edit' | 'remove'; id: string } | { kind: 'move'; visit: Visit; clash?: Clash; to?: { date: string; time: string | null } }

/** One planner for both roles. With `executives` it is the Admin's; otherwise the signed-in executive sees only their own schedule. */
export function Planner({ executives, start, stripTop }: { executives?: Option[]; start?: StartVisit; stripTop: string }) {
  const [params, setParams] = useSearchParams(), admin = !!executives, who = admin ? params.get('executive') ?? executives[0]?.value : undefined, t = today()
  const given = params.get('from') ?? '', from = /^\d{4}-\d{2}-\d{2}$/.test(given) && !isNaN(Date.parse(given)) ? given : t, days = SPANS.some((s) => s.value === params.get('days')) ? Number(params.get('days')) : 7
  const put = (p: Record<string, string | null>) => { const n = new URLSearchParams(window.location.search); for (const [k, v] of Object.entries(p)) if (v === null) n.delete(k); else n.set(k, v); setParams(n, { replace: true }) }
  const args = { p_executive: who ?? null, p_from: from, p_to: addDays(from, days - 1) }, q = useRpc('visit_planner', args, { every: 60_000 }), options = useRpc<Options>('planner_options', { p_executive: who ?? null })
  const [open, setOpen] = useState<Open | null>(null), [undo, setUndo] = useState<{ moves: Move[]; text: string } | null>(null), [custom, setCustom] = useState(false), qc = useQueryClient(), toast = useToast(), close = () => setOpen(null)
  useEffect(() => { if (!undo) return; const id = setTimeout(() => setUndo(null), 10_000); return () => clearTimeout(id) }, [undo])
  useEffect(() => { setUndo(null) }, [who])

  const o = options.isPlaceholderData ? undefined : options.data, doctors = useMemo(() => new Map((o?.doctors ?? []).map((d) => [d.id, d])), [o]), visits: Visit[] = q.data?.visits ?? [], hours = { start: q.data?.work_start ?? '09:30', end: q.data?.work_end ?? '18:30' }
  const remove = useAction((id: string) => rpc('remove_planned_visit', { p_id: id }), 'Visit removed', close), done = useAction((id: string) => rpc('complete_place_visit', { p_id: id }), 'Visit marked as done', close)

  /** Shows the change at once, saves it, and offers Undo. Returns the clash when the time is taken. */
  const move = async (moves: Move[], text: string, isUndo = false): Promise<Clash | void> => {
    const key = ['visit_planner', args], back = moves.flatMap((m) => { const v = visits.find((x) => x.id === m.id); return v ? [{ id: v.id, date: v.date, time: v.time }] : [] })
    await qc.cancelQueries({ queryKey: key })
    qc.setQueryData(key, (d: any) => d && { ...d, visits: d.visits.map((v: Visit) => ({ ...v, ...moves.find((m) => m.id === v.id) })).sort((a: Visit, b: Visit) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99')) })
    try {
      const r = await rpc('move_planned_visits', { p_moves: moves }); if (r.clash) return r
      setUndo(isUndo ? null : { moves: back, text }); if (isUndo) toast('Change undone')
    } catch (e) { toast((e as Error).message, 'error') } finally { await qc.invalidateQueries() }
  }
  const drop = async (v: Visit, d: Drop) => {
    const day = visits.filter((x) => x.date === d.day), others = day.filter((x) => x.id !== v.id), begin = mins(hours.start), end = mins(hours.end), when = `${v.name} moved to ${shortDay(d.day)}`
    if (d.near) {
      const list = day.filter((x) => isPending(x) && x.id !== v.id), i = list.findIndex((x) => x.id === d.near!.id), next = d.near.after ? list[i + 1]?.id ?? null : d.near.id, moves = reorder(day, v.id, next, begin)
      if (!moves) return toast('There is not enough time left on this day', 'error')
      if (moves.length) await move(moves, 'Order changed')
      return
    }
    let time = v.time
    if (d.part || !time) {
      const late = d.part === 'afternoon', inPart = !d.part || (time && (mins(time) >= 720) === late)
      if (!inPart || !time) { const s = freeSlot(others, late ? Math.max(840, begin) : begin, v.duration, begin, end); if (s === undefined || (d.part && (s >= 720) !== late)) return toast(`There is no free time ${d.part ? `in the ${d.part}` : 'on this day'}`, 'error'); time = hhmm(s) }
    }
    if (d.day === v.date && time === v.time) return
    const r = await move([{ id: v.id, date: d.day, time }], when)
    if (r) setOpen({ kind: 'move', visit: v, clash: r, to: { date: d.day, time } })
  }
  // Days still to come for each doctor. A visit already completed today is not "planned" any more.
  const planned = useMemo(() => { const m = new Map<string, string[]>(); for (const b of o?.booked ?? []) if (b.doctor_id && !visits.some((v) => v.id === b.id && v.state === 'completed')) m.set(b.doctor_id, [...(m.get(b.doctor_id) ?? []), b.date].sort()); return m }, [o, visits])
  const dropDoctor = (doctor: Doctor, d: Drop) => {
    if (o?.booked.some((b) => b.doctor_id === doctor.id && b.date === d.day)) return toast(`${doctor.name} is already planned on ${shortDay(d.day)}`, 'error')
    setOpen({ kind: 'add', day: d.day, pick: { doctor, dropped: true, part: d.part } })
  }
  const saved = (text: string) => (u?: Move) => { close(); if (u) setUndo({ moves: [u], text: 'Visit rescheduled' }); else toast(text) }

  const near = [t, addDays(t, 1), addDays(t, 2)].indexOf(from), current = open && 'id' in open ? visits.find((v) => v.id === open.id) : undefined, count = (f: (v: Visit) => boolean) => visits.filter(f).length, missed = q.data?.missed_since
  if (admin && !who) return <p className="text-sm text-muted">Add an executive first to plan visits.</p>
  return <><header className="flex items-center justify-between gap-3"><div><h1 className={cx('font-semibold tracking-tight text-navy', admin ? 'text-xl md:text-2xl' : 'text-lg')}>Visit Planner</h1><p className="mt-0.5 text-sm text-muted">Plan, organise and manage your field visits.</p></div><Button variant="primary" icon={Plus} className="min-h-11 shrink-0" onClick={() => setOpen({ kind: 'add', day: from < t ? t : from })}>Add Visit</Button></header>
    <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
      {admin && <div className="col-span-2 sm:w-56"><Picker label="Executive" value={who!} onChange={(v) => put({ executive: v })} options={executives} /></div>}
      <Select label="Starting date" className="sm:w-44" value={custom || near < 0 ? 'custom' : String(near)} onChange={(e) => { const v = e.target.value; setCustom(v === 'custom'); if (v !== 'custom') put({ from: v === '0' ? null : addDays(t, Number(v)) }) }} options={[{ value: '0', label: 'Today' }, { value: '1', label: 'Tomorrow' }, { value: '2', label: 'Day After Tomorrow' }, { value: 'custom', label: 'Select Custom Date' }]} />
      <Select label="Planning duration" className="sm:w-36" value={days} onChange={(e) => put({ days: e.target.value === '7' ? null : e.target.value })} options={SPANS} />
      {(custom || near < 0) && <div className="col-span-2 sm:w-44"><label className="mb-1 block text-[13px] font-medium" htmlFor="planner-from">Custom date</label><input id="planner-from" type="date" value={from} onChange={(e) => e.target.value && put({ from: e.target.value })} className="min-h-10 w-full rounded-lg border border-line bg-white px-3 outline-none focus:border-teal focus:ring-2 focus:ring-teal/20" /></div>}
      <Button variant="primary" icon={Sparkles} className={cx('min-h-10', !admin && 'col-span-2')} onClick={() => setOpen({ kind: 'suggest' })} disabled={!q.data}>Suggest Visits</Button>
      {admin && <Button icon={X} onClick={() => { setCustom(false); setParams({}, { replace: true }) }}>Clear Filters</Button>}
    </div>
    <dl aria-label="Summary of this period" className="grid grid-cols-5 divide-x divide-line rounded-xl border border-line bg-white py-2.5 text-center">{([['Total', 'Planned', count(() => true), ''], ['Completed', '', count((v) => v.state === 'completed'), 'text-[#17714a]'], ['Pending', '', count((v) => isPending(v) || v.state === 'in_progress'), 'text-teal-dark'], ['Missed', '', count((v) => v.state === 'missed'), 'text-[#a02c2c]'], ['Rescheduled', '', count((v) => !!v.moved_from), 'text-[#4a5a6c]']] as const).map(([label, more, n, tone]) => <div key={label} className="flex min-w-0 flex-col-reverse justify-end px-1 lg:flex-row-reverse lg:items-baseline lg:justify-center lg:gap-2"><dt className="text-[10.5px] text-muted sm:text-xs lg:text-[13px]">{label} {more}</dt><dd className={cx('text-lg font-semibold tabular-nums', tone || 'text-navy')}>{n}</dd></div>)}</dl>
    {missed?.count > 0 && from > missed.from && <button type="button" onClick={() => put({ from: missed.from, days: missed.from < addDays(t, -6) ? '15' : null })} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-[#f3cfcf] bg-[#fdf2f2] px-4 py-2 text-left text-sm text-[#a02c2c]"><span><strong>{missed.count} missed {missed.count === 1 ? 'visit' : 'visits'}</strong> in the last 14 days</span><span className="shrink-0 font-semibold">Show</span></button>}
    <Load q={{ ...q, data: q.isPlaceholderData && q.data?.id !== who && admin ? undefined : q.data }}>{() => <Board days={dayList(from, days)} visits={visits} doctors={doctors} stripTop={stripTop} onAdd={(day) => setOpen({ kind: 'add', day })} onOpen={(v) => setOpen({ kind: 'view', id: v.id })} onDrop={drop} onDropDoctor={dropDoctor} onPick={(doctor) => setOpen({ kind: 'add', day: from < t ? t : from, pick: { doctor } })} list={o?.doctors} planned={planned} owner={executives?.find((x) => x.value === who)?.label} admin={admin} />}</Load>
    <p className="text-xs text-muted">Drag a visit to another day, or above or below another visit to change the order. On a phone, press and hold it first. You can also tap a visit and choose Reschedule.</p>

    {undo && <div role="status" className={cx('fixed inset-x-0 z-30 mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-xl bg-navy py-2 pr-2 pl-4 text-sm font-medium text-white shadow-xl', admin ? 'bottom-6' : 'bottom-20')}><CalendarClock size={17} className="shrink-0" />{undo.text}<button type="button" className="flex min-h-10 items-center gap-1.5 rounded-lg bg-white/15 px-3 font-semibold hover:bg-white/25" onClick={() => { const m = undo.moves; setUndo(null); void move(m, '', true).then((r) => { if (r) toast(`That time is now taken by ${r.clash}`, 'error') }) }}><Undo2 size={16} />Undo</button></div>}
    {open?.kind === 'add' && <VisitForm day={open.day} pick={open.pick} executive={who} executives={executives} hours={hours} onClose={close} onSaved={saved('Visit added')} />}
    {open?.kind === 'suggest' && <SuggestModal plan={q.data} executive={who} from={from} days={days} onClose={close} onSaved={(n) => { close(); toast(`${n} ${n === 1 ? 'visit' : 'visits'} added to the plan`) }} />}
    {open?.kind === 'view' && current && <VisitPanel visit={current} doctor={current.doctor_id ? doctors.get(current.doctor_id) : undefined} executive={who} admin={admin} busy={done.isPending} onClose={close} start={start && { ...start, start: (id) => { close(); start.start(id) } }} onEdit={() => setOpen({ kind: 'edit', id: current.id })} onReschedule={() => setOpen({ kind: 'move', visit: current })} onRemove={() => setOpen({ kind: 'remove', id: current.id })} onDone={() => done.mutate(current.id)} />}
    {open?.kind === 'edit' && current && <VisitForm visit={current} executive={who} hours={hours} onClose={close} onSaved={saved('Visit updated')} />}
    {open?.kind === 'remove' && current && <Confirm title="Remove this visit?" text={`${current.name} on ${shortDay(current.date)} will be taken out of the plan.`} action="Remove Visit" busy={remove.isPending} onClose={close} onYes={() => remove.mutate(current.id)} />}
    {open?.kind === 'move' && <Reschedule key={open.clash?.clash} visit={open.visit} clash={open.clash} to={open.to} options={o} hours={hours} onClose={close} onMove={async (m) => { const r = await move([m], `${open.visit.name} moved to ${shortDay(m.date)}`); if (!r) close(); return r }} />}
  </>
}
