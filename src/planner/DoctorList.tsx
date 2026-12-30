import { ChevronDown, GripVertical, Plus, Search } from 'lucide-react'
import { useMemo, useState, type PointerEvent as Press } from 'react'
import { today } from '../lib/format'
import { Loading, cx } from '../ui'
import { shortDay, type Doctor } from './plan'

const dayName = (d: string) => (d === today() ? 'Today' : shortDay(d))

/** The executive's doctors, to drag onto a day or tap. Beside the days on a wide screen; above them, and closed at first, on a phone. */
export function DoctorList({ doctors, planned, owner, top, dragging, onPress, onPick }: { doctors?: Doctor[]; planned: Map<string, string[]>; owner?: string; top: string; dragging?: string; onPress: (e: Press<HTMLElement>, d: Doctor) => void; onPick: (d: Doctor) => void }) {
  const [text, setText] = useState(''), [open, setOpen] = useState(false)
  const list = useMemo(() => { const t = text.trim().toLowerCase(); return (doctors ?? []).filter((d) => !t || `${d.name} ${d.area ?? ''}`.toLowerCase().includes(t)) }, [doctors, text])
  return <aside aria-label="Doctors" className={cx('flex w-full flex-col rounded-2xl border border-line bg-white shadow-[0_1px_3px_#142b4512] @min-[44rem]/plan:sticky @min-[44rem]/plan:order-2 @min-[44rem]/plan:max-h-[calc(100dvh-9.5rem)] @min-[44rem]/plan:w-72 @min-[44rem]/plan:shrink-0', top)}>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-13 items-center justify-between gap-3 px-4 py-2.5 text-left @min-[44rem]/plan:hidden"><span><strong className="block text-[15px] font-semibold text-navy">Doctors</strong><span className="text-xs text-muted">Choose a doctor to schedule</span></span><ChevronDown size={18} className={cx('shrink-0 text-muted transition-transform', open && 'rotate-180')} /></button>
    <header className="hidden items-center justify-between gap-3 border-b border-line px-4 py-3.5 @min-[44rem]/plan:flex"><h2 className="font-semibold text-navy">Doctors</h2>{owner && <span className="truncate text-[13px] text-muted">{owner}</span>}</header>
    <div className={cx('min-h-0 flex-col gap-3 p-3 @min-[44rem]/plan:flex', open ? 'flex border-t border-line @min-[44rem]/plan:border-0' : 'hidden')}>
      <p className="text-[13px] text-muted"><span className="hidden @min-[44rem]/plan:inline">Drag a doctor onto a date or tap to schedule.</span><span className="@min-[44rem]/plan:hidden">Tap a doctor to schedule. Or press and hold, then drag onto a date.</span></p>
      <label className="relative block"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search name or area" placeholder="Search name or area" value={text} onChange={(e) => setText(e.target.value)} className="min-h-10 w-full rounded-lg border border-line bg-white pr-3 pl-9 outline-none focus:border-teal focus:ring-2 focus:ring-teal/20" /></label>
      {!doctors ? <Loading /> : !list.length ? <p className="px-1 py-3 text-sm text-muted">{doctors.length ? 'No doctor matches this search' : 'No doctors assigned'}</p>
        : <ul className="-mx-1 grid max-h-[55dvh] content-start gap-2 overflow-y-auto px-1 pb-1 @min-[44rem]/plan:max-h-none">{list.map((d) => {
          const on = planned.get(d.id) ?? []
          return <li key={d.id}><button type="button" onPointerDown={(e) => onPress(e, d)} onContextMenu={(e) => { if (dragging) e.preventDefault() }} onClick={() => onPick(d)} style={{ WebkitTouchCallout: 'none' }} className={cx('flex w-full cursor-grab items-center gap-2 rounded-xl border border-line bg-white py-2.5 pr-3 pl-2 text-left select-none hover:border-teal', dragging === d.id && 'opacity-35')}>
            <GripVertical size={17} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1"><strong className="block text-sm leading-snug font-semibold text-navy">{d.name}</strong>{d.area && <span className="block text-xs text-muted">{d.area}</span>}
              {on.length > 0 && <span className="mt-0.5 block text-xs font-medium text-teal-dark">Planned · {dayName(on[0])}{on.length > 1 && ` +${on.length - 1} more`}</span>}</span>
            <Plus size={18} className="shrink-0 text-teal-dark" /></button></li>
        })}</ul>}
    </div>
  </aside>
}
