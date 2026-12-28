import { Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { inr } from '../lib/format'
import { Button, Input, Notice, PhoneInput, Picker, TextArea, Toggle, opts } from '../ui'

export type Context = { doctor_name: string; centre_name: string; centre_city: string | null; investigations: { id: string; name: string; category: string; subcategory: string | null; tariff: number }[] }
type Line = { key: number; category: string; sub: string; id: string; manual: string | null }
const blank = (): Line => ({ key: Math.random(), category: '', sub: '', id: '', manual: null })
const uniq = (a: string[]) => [...new Set(a)].map((v) => ({ id: v, name: v }))

/** One form for the public link, the doctor's own login and Admin entry. */
export function ReferralForm({ context, onSubmit, submitLabel = 'Submit referral' }: { context: Context; onSubmit: (p: object) => Promise<unknown>; submitLabel?: string }) {
  const [f, setF] = useState({ patient_name: '', patient_phone: '', indication: '', instructions: '', consent: false })
  const [lines, setLines] = useState<Line[]>([blank()]), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const key = useRef(crypto.randomUUID()) // the same key on retry prevents duplicates
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const edit = (i: number, p: Partial<Line>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...p } : l)))
  const menu = context.investigations, chosen = lines.map((l) => menu.find((m) => m.id === l.id))
  const total = chosen.reduce((s, m) => s + Number(m?.tariff ?? 0), 0)

  const submit = async () => {
    if (lines.some((l) => (l.manual === null ? !l.id : !l.manual.trim()))) return setError('Select an investigation, or enter its name')
    setBusy(true); setError('')
    try {
      await onSubmit({ ...f, submission_key: key.current, items: lines.map((l) => (l.manual === null ? { investigation_id: l.id } : { manual_name: l.manual })) })
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Input label="Patient name" required voice maxLength={120} autoComplete="off" value={f.patient_name} onChange={set('patient_name')} />
      <PhoneInput label="Patient contact number" autoComplete="off" value={f.patient_phone} onChange={(patient_phone) => setF({ ...f, patient_phone })} hint="Optional. 10 digits, without +91 or 0" />
      <TextArea label="Clinical condition or indication" required voice maxLength={1000} rows={2} value={f.indication} onChange={set('indication')} />
      <fieldset className="grid gap-3"><legend className="mb-2 text-sm font-semibold text-navy">Investigation</legend>
        {lines.map((l, i) => {
          const inCat = menu.filter((m) => m.category === l.category), subs = uniq(inCat.flatMap((m) => m.subcategory ?? []))
          const list = inCat.filter((m) => !l.sub || m.subcategory === l.sub).filter((m) => m.id === l.id || !lines.some((x) => x.id === m.id))
          return (
            <div key={l.key} className="grid gap-3 rounded-xl border border-line bg-[#fafbfd] p-3.5">
              {l.manual === null ? <>
                <Picker label="Category" required value={l.category} options={opts(uniq(menu.map((m) => m.category)))} onChange={(category) => edit(i, { category, sub: '', id: '' })} />
                {subs.length > 0 && <Picker label="Subcategory" value={l.sub} options={[{ value: '', label: 'All' }, ...opts(subs)]} placeholder="All" onChange={(sub) => edit(i, { sub, id: '' })} />}
                <Picker label="Investigation" required disabled={!l.category} placeholder={l.category ? 'Select' : 'Choose a category first'} value={l.id} options={list.map((m) => ({ value: m.id, label: m.name, note: inr(m.tariff) }))} onChange={(id) => edit(i, { id })} />
                {chosen[i] && <div className="flex justify-between rounded-lg bg-teal-soft px-3 py-2.5 text-sm"><span>Standard tariff</span><strong className="text-teal-dark">{inr(chosen[i].tariff)}</strong></div>}
              </> : <Input label="Investigation name" required voice maxLength={160} value={l.manual} onChange={(e) => edit(i, { manual: e.target.value })} hint="The centre will confirm availability and tariff." />}
              <div className="flex items-center justify-between">
                <Button size="sm" variant="ghost" className="-ml-2.5 text-teal-dark" onClick={() => edit(i, { ...blank(), key: l.key, manual: l.manual === null ? '' : null })}>{l.manual === null ? 'Not listed? Enter it' : 'Choose from the list'}</Button>
                {lines.length > 1 && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove</Button>}
              </div>
            </div>
          )
        })}
        {lines.length < 10 && <Button icon={Plus} onClick={() => setLines([...lines, blank()])}>Add another investigation</Button>}
        {lines.length > 1 && total > 0 && <div className="flex justify-between px-1 text-sm font-semibold"><span>Total standard tariff</span><span>{inr(total)}</span></div>}
      </fieldset>
      <TextArea label="Additional instructions" voice maxLength={1000} rows={2} value={f.instructions} onChange={set('instructions')} hint="Optional" />
      <Toggle label="The patient has agreed to share these details with the diagnostic centre." checked={f.consent} onChange={(consent) => setF({ ...f, consent })} />
      {error && <Notice tone="red">{error}</Notice>}
      <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!f.consent}>{submitLabel}</Button>
    </form>
  )
}
