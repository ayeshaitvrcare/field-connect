import { Flag, Plus, Sun, Sunset } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as Press } from 'react'
import { createPortal } from 'react-dom'
import { OUTCOME, today } from '../lib/format'
import { cx } from '../ui'
import { DoctorList } from './DoctorList'
import { CATEGORY_ICON, STATE, StateChip, groupName } from './parts'
import { CATEGORY, canMove, clock, isPending, longDay, mins, since, weekday, type Doctor, type Visit } from './plan'

/** Where a visit was dropped: on a day, next to another visit, or on a part of the day. */
export type Drop = { day: string; near?: { id: string; after: boolean }; part?: 'morning' | 'afternoon' }
/** A visit already in the plan, or a doctor from the list. */
type Item = Visit | Doctor
const isVisit = (i: Item): i is Visit => 'state' in i
type Drag = { v: Item; /** The list is above the days, so the days are out of sight. */ bar: 'top' | 'bottom' | null; x: number; y: number; dx: number; dy: number; w: number; touch: boolean }
const NOON = 720

function target(x: number, y: number, v: Item): Drop | null {
  const el = document.elementFromPoint(x, y), day = el?.closest<HTMLElement>('[data-day]')?.dataset.day; if (!day || day < today()) return null
  const part = el!.closest<HTMLElement>('[data-part]')?.dataset.part as Drop['part'], card = el!.closest<HTMLElement>('[data-visit]')
  if (!isVisit(v)) { const half = part ?? (el!.closest<HTMLElement>('[data-half]')?.dataset.half as Drop['part']); return half ? { day, part: half } : { day } }
  if (part) return { day, part }
  if (card && day === v.date && card.dataset.visit !== v.id) { const r = card.getBoundingClientRect(); return { day, near: { id: card.dataset.visit!, after: y > r.top + r.height / 2 } } }
  return { day }
}
/** Mouse: drag straight away. Touch: press and hold, so that a swipe still scrolls the page. */
function useDrag(onDrop: (v: Item, d: Drop) => void, stacked: () => boolean) {
  const [drag, setDrag] = useState<Drag | null>(null), [over, setOver] = useState<Drop | null>(null), dropped = useRef(false), live = useRef<{ stop: () => void } | null>(null)
  const drop = useRef(onDrop); drop.current = onDrop
  useEffect(() => () => live.current?.stop(), [])
  const press = (e: Press<HTMLElement>, v: Item) => {
    dropped.current = false; if (e.button !== 0 || (isVisit(v) && !canMove(v)) || live.current) return
    const box = e.currentTarget.getBoundingClientRect(), from = { x: e.clientX, y: e.clientY }, touch = e.pointerType !== 'mouse', at = { ...from }
    let on = false, raf = 0
    const begin = () => { on = true; navigator.vibrate?.(15); getSelection()?.removeAllRanges(); setDrag({ v, bar: isVisit(v) || !stacked() ? null : from.y < innerHeight / 2 ? 'bottom' : 'top', ...at, dx: from.x - box.left, dy: from.y - box.top, w: box.width, touch }); raf = requestAnimationFrame(tick) }
    const show = () => { setDrag((d) => d && { ...d, ...at }); setOver(target(at.x, at.y, v)) }
    const tick = () => { const edge = document.elementFromPoint(at.x, at.y)?.closest('[data-strip]') ? 0 : at.y < 110 ? -9 : at.y > innerHeight - 110 ? 9 : 0; if (edge) { scrollBy(0, edge); show() } raf = requestAnimationFrame(tick) }
    const hold = touch ? setTimeout(begin, 350) : 0
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return
      at.x = m.clientX; at.y = m.clientY
      if (on) return show()
      if (Math.hypot(at.x - from.x, at.y - from.y) > (touch ? 10 : 6)) { if (touch) stop(); else { begin(); show() } }
    }
    const still = (t: TouchEvent) => { if (on && t.cancelable) t.preventDefault() }
    const up = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; const to = on ? target(at.x, at.y, v) : null; dropped.current = on; stop(); if (to) drop.current(v, to) }
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape' && on) { dropped.current = true; stop() } }
    const stop = () => {
      clearTimeout(hold); cancelAnimationFrame(raf); live.current = null; setDrag(null); setOver(null)
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop); removeEventListener('keydown', key); removeEventListener('touchmove', still)
    }
    live.current = { stop }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', stop); addEventListener('keydown', key); addEventListener('touchmove', still, { passive: false })
  }
  return { drag, over, press, wasDrag: () => { const d = dropped.current; dropped.current = false; return d } }
}

function Body({ v, group }: { v: Visit; group: string | null }) {
  const Icon = CATEGORY_ICON[v.category], place = v.doctor_id ? [v.area, v.region].filter(Boolean).join(', ') : v.area
  return <><span className="flex items-center justify-between gap-2"><span className="text-[13px] font-semibold text-navy tabular-nums">{clock(v.time)}</span><span className="flex items-center gap-1">{v.priority === 1 && <Flag size={13} aria-label="High priority" className="fill-[#d98a14] text-[#d98a14]" />}{v.state !== 'scheduled' && <StateChip state={v.state} />}</span></span>
    <strong className="mt-0.5 block leading-snug font-semibold text-ink">{v.name}</strong>
    <span className="mt-0.5 flex items-start gap-1.5 text-xs text-muted"><Icon size={13} className="mt-0.5 shrink-0" /><span>{v.doctor_id ? v.speciality ?? 'Doctor' : CATEGORY[v.category]}{place && <span className="block">{place}</span>}{group && <span className="block">{group}</span>}</span></span>
    <span className="mt-1.5 block text-xs text-muted">{v.state === 'completed' ? (v.outcome && v.outcome !== 'met_doctor' ? OUTCOME[v.outcome] : v.doctor_id ? 'Doctor met' : 'Marked as done') : v.doctor_id ? `Last visited: ${since(v.last_visit).toLowerCase()}` : v.purpose}</span>
    {v.pending && v.state !== 'completed' && <span className="mt-0.5 block text-xs font-medium text-[#82500a]">Pending: {v.pending}</span>}</>
}

export function Board({ days, visits, doctors, onOpen, onAdd, onDrop, onDropDoctor, onPick, list, planned, owner, admin, stripTop }: { days: string[]; visits: Visit[]; doctors: Map<string, Doctor>; onOpen: (v: Visit) => void; onAdd: (day: string) => void; onDrop: (v: Visit, d: Drop) => void; onDropDoctor: (d: Doctor, to: Drop) => void; onPick: (d: Doctor) => void; list?: Doctor[]; planned: Map<string, string[]>; owner?: string; admin: boolean; stripTop: string }) {
  const root = useRef<HTMLDivElement>(null), { drag, over, press, wasDrag } = useDrag((i, d) => (isVisit(i) ? onDrop(i, d) : onDropDoctor(i, d)), () => root.current!.offsetWidth < 704), group = (v: Visit) => groupName(v.doctor_id ? doctors.get(v.doctor_id)?.group : null)
  const card = (v: Visit) => {
    const near = over?.near?.id === v.id ? over.near : null
    return <li key={v.id} data-visit={isPending(v) ? v.id : undefined} className="relative">{near && <span className={cx('absolute inset-x-0 h-0.5 rounded bg-teal', near.after ? '-bottom-1.5' : '-top-1.5')} />}
      <button type="button" onPointerDown={(e) => press(e, v)} onContextMenu={(e) => { if (drag) e.preventDefault() }} onClick={() => { if (!wasDrag()) onOpen(v) }} style={{ WebkitTouchCallout: 'none' }}
        className={cx('block w-full rounded-xl border p-3 text-left text-sm select-none', STATE[v.state].card, canMove(v) && 'cursor-grab', drag?.v.id === v.id && 'opacity-35')}><Body v={v} group={group(v)} /></button></li>
  }
  return <div ref={root} className="@container/plan"><div className="flex flex-col gap-4 @min-[44rem]/plan:flex-row @min-[44rem]/plan:items-start">
    <DoctorList doctors={list} planned={planned} owner={owner} top={admin ? '@min-[44rem]/plan:top-4' : '@min-[44rem]/plan:top-17'} dragging={drag && !isVisit(drag.v) ? drag.v.id : undefined} onPress={press} onPick={(d) => { if (!wasDrag()) onPick(d) }} />
    <div className="@container w-full min-w-0 flex-1">
    {days.length > 1 && <nav aria-label="Days" data-strip className={cx('sticky z-10 -mx-4 mb-3 flex gap-2 overflow-x-auto bg-app/95 px-4 py-2 @min-[33rem]:hidden', stripTop)}>{days.map((d) => { const n = visits.filter((v) => v.date === d).length; return <button key={d} type="button" data-day={d} onClick={() => document.getElementById(`day-${d}`)?.scrollIntoView({ behavior: 'smooth' })} aria-label={`${longDay(d)}, ${n} visits`}
      className={cx('grid min-h-13 min-w-12 shrink-0 place-items-center rounded-lg border px-2 py-1 text-xs leading-tight', over?.day === d ? 'border-teal bg-teal text-white' : d === today() ? 'border-teal bg-white' : 'border-line bg-white')}><span className="pointer-events-none">{weekday(d)}</span><strong className="pointer-events-none text-sm">{Number(d.slice(8))}</strong><span className={cx('pointer-events-none size-1.5 rounded-full', n ? 'bg-teal' : 'bg-transparent')} /></button> })}</nav>}
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4">{days.map((d) => {
      const mine = visits.filter((v) => v.date === d), done = mine.filter((v) => v.state === 'completed').length, late = (v: Visit) => !!v.time && mins(v.time) >= NOON, past = d < today(), hot = over?.day === d
      const part = (key: 'morning' | 'afternoon', label: string, Icon: typeof Sun, rows: Visit[]) => <div data-half={past ? undefined : key}><div data-part={past ? undefined : key} className={cx('flex items-center gap-1.5 rounded-md px-1 py-1.5 text-[11px] font-medium', hot && over?.part === key ? 'bg-teal text-white' : 'text-muted')}><Icon size={12} />{label}</div>{rows.length > 0 && <ol className="mt-1 grid gap-2.5">{rows.map(card)}</ol>}</div>
      return <section key={d} id={`day-${d}`} data-day={d} aria-label={longDay(d)} className={cx('flex min-h-56 scroll-mt-32 flex-col rounded-2xl border bg-white shadow-[0_1px_3px_#142b4512]', hot ? 'border-teal ring-2 ring-teal/30' : d === today() ? 'border-teal' : 'border-line')}>
        <header className="flex items-start justify-between gap-2 border-b border-line py-3 pr-2 pl-4"><div><h2 className="text-[15px] font-semibold tracking-tight text-navy">{longDay(d)}</h2><p className="mt-0.5 text-xs text-muted">{d === today() && <span className="font-semibold text-teal-dark">Today · </span>}{mine.length} {mine.length === 1 ? 'Visit' : 'Visits'} | {done} Completed</p></div>
          {!past && <button type="button" onClick={() => onAdd(d)} aria-label={`Add visit on ${longDay(d)}`} className="grid size-10 shrink-0 place-items-center rounded-lg text-teal-dark hover:bg-teal-soft"><Plus size={18} /></button>}</header>
        <div className="grid content-start gap-2 p-2.5">{past && !mine.length ? <p className="px-1 py-1.5 text-xs text-muted">No visits were planned</p> : <>{part('morning', 'Morning', Sun, mine.filter((v) => v.time && !late(v)))}{part('afternoon', 'Afternoon', Sunset, mine.filter((v) => late(v)))}{mine.some((v) => !v.time) && <div><div className="px-1 py-1.5 text-[11px] font-medium text-muted">No time set</div><ol className="grid gap-2.5">{mine.filter((v) => !v.time).map(card)}</ol></div>}</>}</div>
      </section>
    })}</div></div></div>
    {drag?.bar && createPortal(<div data-strip aria-hidden className={cx('fixed inset-x-0 z-40 border-line bg-white p-3 shadow-[0_0_24px_#142b4533]', drag.bar === 'top' ? 'top-0 rounded-b-2xl' : 'bottom-0 rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]')}><p className="mb-2 text-center text-xs font-medium text-muted">Drop on a date</p>
      <div className="mx-auto grid max-w-xl grid-cols-7 gap-1.5">{days.map((d) => <div key={d} data-day={d} className={cx('grid min-h-13 place-content-center rounded-lg border text-center text-xs leading-tight', over?.day === d ? 'border-teal bg-teal text-white' : d < today() ? 'border-line text-muted opacity-40' : d === today() ? 'border-teal' : 'border-line')}><span>{weekday(d)}</span><strong className="text-sm">{Number(d.slice(8))}</strong></div>)}</div></div>, document.body)}
    {drag && createPortal(<div aria-hidden className={cx('pointer-events-none fixed z-50 rounded-xl border p-3 text-sm shadow-xl', isVisit(drag.v) ? STATE[drag.v.state].card : 'border-teal bg-white')} style={{ left: 0, top: 0, ...(drag.touch ? { transform: `translate(${Math.max(8, Math.min(drag.x - 80, innerWidth - 200))}px, ${drag.bar === 'bottom' ? drag.y - 92 : drag.y + 36}px)` } : { width: drag.w, transform: `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px) rotate(1deg)` }) }}>{!isVisit(drag.v) ? <><strong className="block font-semibold text-navy">{drag.v.name}</strong><span className="text-xs text-muted">{drag.v.area}</span></> : drag.touch ? <><span className="text-xs font-semibold text-navy">{clock(drag.v.time)}</span><strong className="block max-w-44 truncate">{drag.v.name}</strong></> : <Body v={drag.v} group={group(drag.v)} />}</div>, document.body)}
  </div>
}
