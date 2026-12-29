import { Briefcase, CalendarSync, Check, CircleX, Hospital, House, MapPin, Navigation, Stethoscope, Tent, UserRound, type LucideIcon } from 'lucide-react'
import { OUTCOME, date, time, today } from '../lib/format'
import { useRpc } from '../lib/data'
import { Loading, cx } from '../ui'
import { since, type Doctor } from './plan'

type Look = { label: string; card: string; chip: string; icon?: LucideIcon }
export const STATE: Record<string, Look> = {
  scheduled: { label: 'Scheduled', card: 'border-[#cfe8ea] bg-[#f1f9f9]', chip: 'bg-teal-soft text-teal-dark' },
  en_route: { label: 'En route', card: 'border-[#c6dbf7] bg-[#eef5fe]', chip: 'bg-[#dbe9fc] text-[#24589e]', icon: Navigation },
  in_progress: { label: 'Meeting in progress', card: 'border-[#f6d9ae] bg-[#fff6e9]', chip: 'bg-[#fde8c8] text-[#82500a]', icon: UserRound },
  completed: { label: 'Completed', card: 'border-[#c9e9d7] bg-[#effaf4]', chip: 'bg-[#d8f1e3] text-[#17714a]', icon: Check },
  missed: { label: 'Missed', card: 'border-[#f3cfcf] bg-[#fdf2f2]', chip: 'bg-[#fbdfdf] text-[#a02c2c]', icon: CircleX },
  rescheduled: { label: 'Rescheduled', card: 'border-line bg-[#f4f6f9]', chip: 'bg-[#e6eaf0] text-[#4a5a6c]', icon: CalendarSync },
}
export const CATEGORY_ICON: Record<string, LucideIcon> = { doctor: Stethoscope, hospital: Hospital, society: House, corporate: Briefcase, camp: Tent, other: MapPin }
export const StateChip = ({ state }: { state: string }) => { const { label, chip, icon: Icon } = STATE[state]; return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap', chip)}>{Icon && <Icon size={12} />}{label}</span> }

const istDay = (v: string) => new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const Line = ({ label, children }: { label: string; children: React.ReactNode }) => <div><div className="text-xs text-muted">{label}</div><div className="mt-0.5">{children}</div></div>

/** What was said and promised before. It comes from recorded visits, calls and follow-ups. */
export function Brief({ executive, doctorId, doctor, purpose, short, title = 'Before you meet the doctor' }: { /** Only the last conversation, with the rest one tap away. */ short?: boolean; executive?: string; doctorId: string; doctor?: Doctor; purpose?: string | null; title?: string }) {
  const q = useRpc('doctor_brief', { p_executive: executive ?? null, p_doctor: doctorId })
  if (q.error) return <p className="text-sm text-muted">The previous conversation could not be loaded.</p>
  if (!q.data || q.isPlaceholderData) return <Loading />
  const { last, commitments } = q.data, open = commitments.filter((c: any) => !c.closed_on), closed = commitments.length - open.length
  const answers: { q: string; a: string[] }[] = last?.answers ?? [], concern = answers.some((x) => x.a.some((v) => /concern|complaint/i.test(v))), unsure = answers.some((x) => x.a.some((v) => /more information/i.test(v)))
  const points = [...open.map((c: any) => `Close the commitment: ${c.note}`), last?.next_action && !open.some((c: any) => c.note === last.next_action) && !commitments.some((c: any) => c.note === last.next_action && c.closed_on) && `Next action from the last visit: ${last.next_action}`, concern && 'Ask whether the concern raised last time is resolved', unsure && 'Bring the information the doctor asked for',
    doctor?.declining && 'Referrals have fallen in the last 30 days. Ask what has changed', !last && 'Introduce the services and share the referral link', purpose && `Purpose of this visit: ${purpose}`].filter(Boolean) as string[]
  if (short) return <section aria-label="Last visit" className="rounded-xl border border-line bg-white p-4 text-sm">
    <div className="flex items-baseline justify-between gap-3"><h2 className="font-semibold text-navy">{last?.outcome === 'telephone' ? 'Last conversation' : 'Last visit'}</h2>{last && <span className="text-xs text-muted">{since(istDay(last.checked_in_at)).replace(/^./, (c) => c.toUpperCase())}</span>}</div>
    {!last ? <p className="mt-1 text-muted">No earlier conversation is recorded with this doctor.</p> : <><p className="text-xs text-muted">{date(last.checked_in_at)}, {time(last.checked_in_at)} · {OUTCOME[last.outcome]}</p>
      <p className="mt-2 whitespace-pre-line">{last.notes || 'No notes were written.'}</p>{last.next_action && <p className="mt-1.5"><span className="text-muted">Next action: </span><strong className="font-medium">{last.next_action}</strong></p>}
      <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center font-medium text-teal-dark">See full details</summary><div className="grid gap-3">{answers.map((x) => <Line key={x.q} label={x.q}>{x.a.join(', ')}</Line>)}{commitments.length > 0 && <Line label="Commitments"><ul className="grid gap-1">{commitments.map((c: any) => <li key={c.id}>{c.note} <span className="text-xs text-muted">{c.closed_on ? `closed ${date(c.closed_on)}` : `due ${date(c.due_date)}`}</span></li>)}</ul></Line>}{points.length > 0 && <Line label="Suggested discussion points"><ul className="list-disc pl-4.5">{points.map((p) => <li key={p}>{p}</li>)}</ul></Line>}</div></details></>}
  </section>
  return <section aria-label={title} className="grid gap-3.5 rounded-xl bg-teal-soft/60 p-4 text-sm">
    <h3 className="font-semibold text-navy">{title}</h3>
    {open.length > 0 && <div className="grid gap-2">{open.map((c: any) => <div key={c.id} className="rounded-lg border border-[#f0d596] bg-[#fdf3dc] px-3 py-2.5 text-[#6d4a07]"><div className="flex items-center justify-between gap-2"><strong>Commitment</strong><span className="text-xs font-semibold">{c.due_date < today() ? 'Overdue' : 'Pending'}</span></div><div>{c.note}</div><div className="text-xs">Due {date(c.due_date)}</div></div>)}</div>}
    {last ? <><Line label="Last conversation"><strong>{date(last.checked_in_at)}, {time(last.checked_in_at)}</strong> · {OUTCOME[last.outcome]}</Line>
      <Line label="What was discussed">{last.notes || 'No notes were written'}</Line>
      {answers.map((x) => <Line key={x.q} label={x.q}>{x.a.join(', ')}</Line>)}
      <Line label="Open concerns">{concern ? <span className="font-medium text-[#a02c2c]">A service concern was noted at the last visit</span> : 'None noted at the last visit'}</Line></> : <p>No earlier conversation is recorded with this doctor.</p>}
    {commitments.length > 0 && <Line label="Commitments">{closed} closed, {open.length} pending</Line>}
    <Line label="Suggested discussion points"><ul className="list-disc pl-4.5">{(points.length ? points : ['Ask for feedback on recent reports']).map((p) => <li key={p}>{p}</li>)}</ul></Line>
  </section>
}
export const DoctorFacts = ({ d }: { d: Doctor }) => <p className="text-sm text-muted">{[d.speciality, d.clinic, d.address, d.area].filter(Boolean).join(' · ')}{d.group && ` · ${groupName(d.group)}`}<span className="block">Last visited: {since(d.last_visit)}</span></p>
export const groupName = (g?: string | null) => (g ? (g.length < 3 ? `Group ${g}` : g) : null)
