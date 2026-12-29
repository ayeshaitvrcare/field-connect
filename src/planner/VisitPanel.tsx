import { CalendarClock, Check, Navigation, Pencil, Phone, Play, Trash2 } from 'lucide-react'
import { OUTCOME, today } from '../lib/format'
import { Badge, Button, Facts, Modal, Notice } from '../ui'
import { Brief, StateChip, groupName } from './parts'
import { CATEGORY, canMove, clock, shortDay, since, type Doctor, type Visit } from './plan'

export type StartVisit = { blocked: string | null; start: (doctorId: string) => void }
const link = 'flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white text-sm font-medium hover:bg-app'

export function VisitPanel({ visit: v, doctor, executive, admin, start, busy, onClose, onEdit, onReschedule, onRemove, onDone }: { visit: Visit; doctor?: Doctor; executive?: string; admin: boolean; start?: StartVisit; busy: boolean; onClose: () => void; onEdit: () => void; onReschedule: () => void; onRemove: () => void; onDone: () => void }) {
  const open = canMove(v), now = v.date === today() && open, place = [v.area, v.region].filter(Boolean).join(', ')
  return <Modal title={v.name} onClose={onClose} footer={open ? <>{(admin || v.state !== 'missed') && <Button icon={Trash2} className="mr-auto" onClick={onRemove}><span className="max-sm:sr-only">Remove</span></Button>}<Button icon={Pencil} onClick={onEdit}>Edit</Button><Button icon={CalendarClock} variant="primary" onClick={onReschedule}>Reschedule</Button></> : undefined}>
    <div className="grid gap-4"><div className="flex flex-wrap items-center gap-2 text-sm"><strong className="text-base text-navy">{shortDay(v.date)}, {clock(v.time)}</strong><StateChip state={v.state} />{v.priority === 1 && <Badge tone="amber">High priority</Badge>}{v.by_admin && <Badge tone="blue">Planned by Admin</Badge>}</div>
      {start && now && (v.doctor_id ? <div><Button size="lg" variant="primary" icon={Play} className="w-full" disabled={!!start.blocked} onClick={() => start.start(v.doctor_id!)}>Start Visit</Button>{start.blocked && <p className="mt-1.5 text-center text-xs text-muted">{start.blocked}</p>}</div>
        : <div><Button size="lg" variant="primary" icon={Check} className="w-full" busy={busy} onClick={onDone}>Mark visit as done</Button><p className="mt-1.5 text-center text-xs text-muted">GPS check-in is available for doctors only.</p></div>)}
      {(v.phone || v.latitude != null) && <div className="grid grid-flow-col auto-cols-fr gap-2">{v.phone && <a className={link} href={`tel:${v.phone}`}><Phone size={16} />Call doctor</a>}{v.latitude != null && <a className={link} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${v.latitude},${v.longitude}`}><Navigation size={16} />Navigate</a>}</div>}
      {v.outcome && v.outcome !== 'met_doctor' && <Notice tone="blue">{OUTCOME[v.outcome]}</Notice>}
      <Facts items={v.doctor_id ? [['Speciality', v.speciality], ...(doctor?.group ? [['Classification', groupName(doctor.group)] as [string, string | null]] : []), ['Clinic', v.clinic], ['Mobile number', v.phone], ['Address', v.address], ['Area', place || null], ['Last visited', since(v.last_visit).replace(/^./, (c) => c.toUpperCase())], ['Expected duration', `${v.duration} minutes`], ['Purpose', v.purpose], ...(v.moved_from ? [['First planned for', shortDay(v.moved_from)] as [string, string]] : [])]
        : [['Category', CATEGORY[v.category]], ['Area', place || null], ['Expected duration', `${v.duration} minutes`], ['Purpose', v.purpose], ...(v.moved_from ? [['First planned for', shortDay(v.moved_from)] as [string, string]] : [])]} />
      {v.remarks && <div className="text-sm"><div className="text-xs text-muted">Remarks</div>{v.remarks}</div>}
      {v.doctor_id && <Brief executive={executive} doctorId={v.doctor_id} doctor={doctor} purpose={v.purpose} />}</div>
  </Modal>
}
