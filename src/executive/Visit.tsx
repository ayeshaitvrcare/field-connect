import { Check, CircleX, Clock3, UserRound, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAction } from '../lib/data'
import { OUTCOME, date, distance, time, today } from '../lib/format'
import { rpc } from '../lib/supabase'
import { Button, Card, FormModal, Input, Modal, Notice, TextArea, Toggle, cx, useToast } from '../ui'
import { Brief } from '../planner/parts'
import { useField } from './tracker'

export const metres = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`)
/** Practice locations with their distance from the current position, nearest first. */
export function nearest(doctors: any[], fix: { lat: number; lng: number } | null) {
  return doctors.flatMap((d) => d.locations.map((l: any) => ({ doctor: d, ...l, away: fix && l.latitude != null ? distance(l.latitude, l.longitude, fix.lat, fix.lng) : null })))
    .sort((a, b) => (a.away ?? 1e12) - (b.away ?? 1e12))
}
const Clock = ({ since }: { since: string }) => {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.floor((Date.now() - +new Date(since)) / 1000))
  return <div className="my-6 text-center text-5xl font-semibold text-navy tabular-nums">{[Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':')}</div>
}

/** Checks in at once and opens the visit. It asks for a reason only when GPS cannot confirm the clinic. */
export function CheckIn({ place, onClose }: { place: any; onClose: () => void }) {
  const { locate } = useField(), nav = useNavigate(), [reason, setReason] = useState(''), [needReason, setNeed] = useState(false)
  const go = useAction(async () => {
    const f = await locate()
    try { await rpc('check_in', { p_location: place.id, p_lat: f?.lat ?? null, p_lng: f?.lng ?? null, p_accuracy: f?.accuracy ?? null, p_reason: reason || null }) }
    catch (e) { if ((e as Error).message === 'REASON_REQUIRED') { setNeed(true); return } throw e }
    onClose(); nav('/executive'); scrollTo(0, 0)
  })
  useEffect(() => { const t = setTimeout(() => go.mutate()); return () => clearTimeout(t) }, []) // eslint-disable-line
  return <FormModal title={`Check in: ${place.doctor.name}`} onClose={onClose} onSubmit={() => go.mutate()} busy={go.isPending} submit="Check in">
    <p className="text-sm">{place.clinic}{place.address && <span className="block text-muted">{place.address}</span>}</p>
    {needReason ? <><Notice>We could not confirm by GPS that you are at this clinic. You can still check in with a reason.</Notice><TextArea label="Reason" required voice autoFocus maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: no GPS signal inside the building" /></>
      : go.isPending && <p role="status" className="text-sm text-muted">Confirming your location…</p>}
  </FormModal>
}

// ---------------------------------------------------------------- questionnaire
type Answers = Record<string, string[]>
const unanswered = (questions: any[], a: Answers) => questions.find((q) => q.required && !a[q.id]?.some((x) => x.trim()))
const Choice = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cx('flex min-h-11 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-left text-sm font-medium', on ? 'border-teal bg-teal-soft text-teal-dark' : 'border-line bg-white')}>{on && <Check size={16} className="shrink-0" />}{children}</button>
)
function Questions({ questions, value, onChange }: { questions: any[]; value: Answers; onChange: (a: Answers) => void }) {
  return questions.map((q) => {
    const a = value[q.id] ?? [], put = (v: string[]) => onChange({ ...value, [q.id]: v })
    if (q.kind === 'text') return <TextArea key={q.id} label={q.label} required={q.required} voice rows={3} maxLength={1000} value={a[0] ?? ''} onChange={(e) => put([e.target.value])} />
    return <fieldset key={q.id}><legend className="mb-2 text-sm font-medium">{q.label}{q.required && <span className="text-[#b93232]"> *</span>}{q.kind === 'checkbox' && <span className="font-normal text-muted"> Choose all that apply</span>}</legend>
      <div className="flex flex-wrap gap-2">{q.options.map((o: string) => { const on = a.includes(o); return <Choice key={o} on={on} onClick={() => put(on ? a.filter((x) => x !== o) : q.kind === 'dropdown' ? [o] : [...a, o])}>{o}</Choice> })}</div></fieldset>
  })
}
type Closing = { notes: string; next_action: string; follow: boolean; follow_up_date: string }
const closing: Closing = { notes: '', next_action: '', follow: false, follow_up_date: '' }
const NOTES_HINT = 'Please do not write patient names or details here.'
function ClosingFields({ value: v, set }: { value: Closing; set: (p: Partial<Closing>) => void }) {
  return <><TextArea label="Discussion notes" voice rows={3} maxLength={2000} value={v.notes} onChange={(e) => set({ notes: e.target.value })} hint={NOTES_HINT} />
    <Input label="Next action" voice maxLength={500} value={v.next_action} onChange={(e) => set({ next_action: e.target.value })} />
    <Toggle label="Follow-up required" checked={v.follow} onChange={(follow) => set({ follow })} />
    {v.follow && <Input label="Follow-up date" type="date" required min={today()} value={v.follow_up_date} onChange={(e) => set({ follow_up_date: e.target.value })} />}</>
}
const payload = (outcome: string, answers: Answers, c: Closing) => ({ outcome, answers, notes: c.notes, next_action: c.next_action, follow_up_date: c.follow ? c.follow_up_date : '' })

export function CallForm({ title, busy, onSubmit, onClose }: { title: string; busy: boolean; onSubmit: (p: object) => void; onClose: () => void }) {
  const { home } = useField(), toast = useToast(), [answers, setAnswers] = useState<Answers>({}), [c, setC] = useState(closing), questions = home.data?.questions ?? []
  const save = () => { const q = unanswered(questions, answers); if (q) toast(`Please answer: ${q.label}`, 'error'); else onSubmit(payload('telephone', answers, c)) }
  return <FormModal title={title} onClose={onClose} busy={busy} submit="Save call" onSubmit={save}><Questions questions={questions} value={answers} onChange={setAnswers} /><ClosingFields value={c} set={(p) => setC((x) => ({ ...x, ...p }))} /></FormModal>
}

// ---------------------------------------------------------------- guided visit
// What has been entered survives a reload or an incoming call, and is removed when the visit is saved.
const DRAFT = 'fc-visit-draft'
type Draft = Closing & { visit: string; page: 'questions' | 'finish'; outcome: string; answers: Answers }
const load = (visit: string): Draft => {
  const blank: Draft = { ...closing, visit, page: 'questions', outcome: '', answers: {} }
  try { const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null'); return d?.visit === visit ? { ...blank, ...d } : blank } catch { return blank }
}
const STEPS = ['Check in', 'Meeting', 'Questions', 'Finish']
const NOT_MET: [string, typeof Users, string][] = [['met_staff', Users, 'I met the clinic staff'], ['unavailable', CircleX, 'Doctor is not available'], ['postponed', Clock3, 'Appointment postponed']]

/** Leads the executive from check-in to a saved visit. The next step opens by itself. */
export function VisitFlow({ visit }: { visit: any }) {
  const { home } = useField(), toast = useToast(), [d, setD] = useState(() => load(visit.id)), set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }))
  useEffect(() => { try { localStorage.setItem(DRAFT, JSON.stringify(d)) } catch { /* storage full */ } }, [d])
  const start = useAction(() => rpc('start_meeting')), end = useAction(() => rpc('end_meeting'))
  const save = useAction((p: object) => rpc('check_out', { p }), 'Visit saved', () => { localStorage.removeItem(DRAFT); scrollTo(0, 0) })
  const known = new Set((home.data?.questions ?? []).map((q: any) => q.id)), questions = home.data?.questions ?? []
  const answers = Object.fromEntries(Object.entries(d.answers).filter(([k]) => known.has(k)))
  const inMeeting = visit.meeting_started_at && !visit.meeting_ended_at, met = !!visit.meeting_ended_at
  const outcome = met ? (d.outcome === 'met_staff' ? 'met_staff' : 'met_doctor') : d.outcome, talked = outcome === 'met_doctor' || outcome === 'met_staff'
  const step = inMeeting ? 'meeting' : !outcome ? 'arrive' : talked && questions.length && d.page === 'questions' ? 'questions' : 'finish'
  const at = { arrive: 1, meeting: 1, questions: 2, finish: 3 }[step]
  useEffect(() => { scrollTo(0, 0) }, [step])
  const pending = (home.data?.follow_ups ?? []).filter((f: any) => f.doctor_id === visit.doctor_id)

  const next = () => { const q = unanswered(questions, answers); if (q) toast(`Please answer: ${q.label}`, 'error'); else set({ page: 'finish' }) }
  const finish = () => { const q = talked && unanswered(questions, answers); if (q) { toast(`Please answer: ${q.label}`, 'error'); return set({ page: 'questions' }) } save.mutate(payload(outcome, talked ? answers : {}, d)) }
  return <>
    <div><h1 className="text-lg font-semibold text-navy">{visit.doctor_name}</h1><p className="text-sm text-muted">{visit.clinic_name} · checked in {time(visit.checked_in_at)}{!visit.gps_verified && ' · manual'}</p></div>
    <ol aria-label="Visit progress" className="grid grid-cols-4 gap-2">{STEPS.map((s, i) => <li key={s} aria-current={i === at ? 'step' : undefined} className={cx('border-t-4 pt-1.5 text-xs font-medium', i < at ? 'border-teal text-teal-dark' : i === at ? 'border-navy text-navy' : 'border-line text-muted')}>{i < at && <Check size={13} className="mr-0.5 inline" />}{s}</li>)}</ol>
    {(step === 'arrive' || step === 'meeting') && pending.map((f: any) => <Notice key={f.id} tone="blue"><strong>Follow-up due {date(f.due_date)}</strong>{f.note && <span className="block">{f.note}</span>}</Notice>)}
    {(step === 'arrive' || step === 'meeting') && <Brief short doctorId={visit.doctor_id} />}
    {step === 'arrive' && <Card className="p-5"><h2 className="text-center font-semibold text-navy">Waiting for the doctor</h2><Clock since={visit.checked_in_at} />
      <Button size="lg" variant="primary" icon={UserRound} className="w-full" busy={start.isPending} onClick={() => start.mutate()}>Start meeting</Button>
      <p className="mt-6 mb-2 text-sm text-muted">Could not meet the doctor?</p>
      <div className="grid gap-2">{NOT_MET.map(([k, Icon, label]) => <Button key={k} icon={Icon} disabled={start.isPending} className="min-h-12 justify-start!" onClick={() => set({ outcome: k, page: 'questions' })}>{label}</Button>)}</div></Card>}
    {step === 'meeting' && <Card className="p-5"><h2 className="text-center font-semibold text-navy">Meeting in progress</h2><Clock since={visit.meeting_started_at} />
      <TextArea label="Notes" voice rows={4} maxLength={2000} value={d.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Type, or tap the microphone and speak" hint={NOTES_HINT} />
      <Button size="lg" variant="primary" className="mt-5 w-full" busy={end.isPending} onClick={() => end.mutate()}>End meeting</Button></Card>}
    {step === 'questions' && <Card className="p-5"><form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); next() }}>
      {met && <fieldset><legend className="mb-2 text-sm font-medium">Who did you meet?</legend><div className="flex flex-wrap gap-2"><Choice on={outcome === 'met_doctor'} onClick={() => set({ outcome: '' })}>The doctor</Choice><Choice on={outcome === 'met_staff'} onClick={() => set({ outcome: 'met_staff' })}>Clinic staff only</Choice></div></fieldset>}
      <Questions questions={questions} value={answers} onChange={(a) => set({ answers: a })} />
      <div className="flex gap-2.5">{!met && <Button size="lg" onClick={() => set({ outcome: '' })}>Back</Button>}<Button size="lg" variant="primary" type="submit" className="flex-1">Next</Button></div></form></Card>}
    {step === 'finish' && <Card className="p-5"><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); finish() }}>
      <div className="text-sm"><span className="text-muted">Outcome: </span><strong>{OUTCOME[outcome]}</strong></div>
      <ClosingFields value={d} set={set} />
      {outcome === 'met_doctor' && pending.some((f: any) => f.due_date <= today()) && <Notice tone="green">Saving this visit completes your pending follow-up with this doctor.</Notice>}
      <div className="flex gap-2.5">{(!met || questions.length > 0) && <Button size="lg" disabled={save.isPending} onClick={() => (talked && questions.length ? set({ page: 'questions' }) : set({ outcome: '' }))}>Back</Button>}<Button size="lg" variant="primary" type="submit" className="flex-1" busy={save.isPending}>Save and check out</Button></div></form></Card>}
  </>
}
/** On the other tabs, a way back to the open visit. */
export function VisitBar() {
  const { home } = useField(), { pathname } = useLocation(), v = home.data?.visit
  if (!v || pathname === '/executive' || pathname === '/executive/') return null
  return <Link to="/executive" className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-teal px-4 py-2 text-sm font-medium text-white"><span>Visit in progress: {v.doctor_name}</span><strong className="shrink-0">Continue</strong></Link>
}
export const DaySummary = ({ items, onClose }: { items: [string, ReactNode][]; onClose: () => void }) => <Modal title="Your day" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Done</Button>}><dl className="divide-y divide-line text-sm">{items.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl></Modal>
