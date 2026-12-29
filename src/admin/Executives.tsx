import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useAction, useTable } from '../lib/data'
import { DAYS } from '../lib/format'
import { api, from, run } from '../lib/supabase'
import { ActiveBadge, Button, Card, Filter, FormModal, Input, Load, Page, PhoneInput, SearchBox, Select, Table, opts } from '../ui'

export const EXEC = '*, centre:centres(name, latitude, longitude, address), region:regions(name), territory:territories(name), profile:profiles(username, is_active)'
const nil = (v: any) => (v === '' || v == null ? null : v)

export function DayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return <div className="flex flex-wrap gap-1.5" role="group" aria-label="Working days">{DAYS.map((d, i) => <button key={d} type="button" aria-pressed={value.includes(i + 1)} onClick={() => onChange(value.includes(i + 1) ? value.filter((x) => x !== i + 1) : [...value, i + 1].sort())} className={`min-h-9 rounded-lg border px-3 text-[13px] font-medium ${value.includes(i + 1) ? 'border-teal bg-teal text-white' : 'border-line'}`}>{d}</button>)}</div>
}
export function ExecutiveForm({ row, onClose }: { row?: any; onClose: (id?: string) => void }) {
  const [f, setF] = useState<any>({ code: '', full_name: '', phone: '', centre_id: '', region_id: '', territory_id: '', work_start: '', work_end: '', working_days: null, daily_visit_target: '', weekly_visit_target: '', monthly_visit_target: '', monthly_scan_target: '', username: '', password: '', ...row }), set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  const centres = useTable('centres'), regions = useTable('regions'), territories = useTable('territories'), cfg = useTable('app_settings', '*', 'id').data?.[0]
  const save = useAction(async () => {
    if (f.work_start && f.work_end && f.work_end <= f.work_start) throw new Error('Work must end after it starts')
    const data: any = Object.fromEntries(['full_name', 'phone', 'centre_id', 'region_id', 'territory_id', 'work_start', 'work_end', 'working_days', 'daily_visit_target', 'weekly_visit_target', 'monthly_visit_target', 'monthly_scan_target'].map((k) => [k, nil(f[k])]))
    if (f.code.trim()) data.code = f.code.trim()
    if (row) { await run(from('executives').update(data).eq('id', row.id)); return onClose() }
    const { id } = await run(from('executives').insert(data).select('id').single())
    if (f.username) try { await api('accounts/create', { role: 'executive', link_id: id, full_name: f.full_name, username: f.username, password: f.password }) } catch (e) { onClose(id); throw new Error(`Executive saved, but the login was not created: ${(e as Error).message}`) }
    onClose(id)
  }, 'Executive saved')
  return <FormModal wide title={row ? 'Edit executive' : 'Add executive'} onClose={() => onClose()} busy={save.isPending} onSubmit={() => save.mutate()}>
    <Input label="Full name" required value={f.full_name} onChange={set('full_name')} /><Input label="Executive ID" value={f.code} onChange={set('code')} placeholder="Created automatically if left blank" /><PhoneInput label="Contact number" value={f.phone} onChange={(phone) => setF({ ...f, phone })} />
    <Select label="Assigned centre" empty="None" value={f.centre_id ?? ''} onChange={set('centre_id')} options={opts(centres.data?.filter((c) => c.is_active || c.id === f.centre_id))} /><Select label="Region" empty="None" value={f.region_id ?? ''} onChange={(e) => setF({ ...f, region_id: e.target.value, territory_id: '' })} options={opts(regions.data)} /><Select label="Territory" empty="None" value={f.territory_id ?? ''} onChange={set('territory_id')} options={opts(territories.data?.filter((t) => !f.region_id || t.region_id === f.region_id))} />
    {!row && <><Input label="Username" pattern="[a-zA-Z0-9._@\-]{3,60}" autoCapitalize="none" autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })} hint="Leave blank to create the login later" /><Input label="Initial password" required={!!f.username} minLength={6} maxLength={72} autoComplete="new-password" value={f.password} onChange={set('password')} hint="At least 6 characters" /></>}
    <p className="border-t border-line pt-4 text-sm text-muted sm:col-span-2">Leave these blank to use the organisation defaults from Settings.</p>
    <Input label="Work starts" type="time" value={f.work_start ?? ''} onChange={set('work_start')} /><Input label="Work ends" type="time" value={f.work_end ?? ''} onChange={set('work_end')} />
    {(['daily', 'weekly', 'monthly'] as const).map((k) => <Input key={k} label={`${k[0].toUpperCase() + k.slice(1)} visit target (doctors met)`} type="number" min={0} value={f[k + '_visit_target'] ?? ''} placeholder={cfg ? `Default ${cfg[k + '_visit_target']}` : ''} onChange={set(k + '_visit_target')} />)}
    <Input label="Monthly scan target" type="number" min={0} value={f.monthly_scan_target ?? ''} placeholder={cfg ? `Default ${cfg.monthly_scan_target}` : ''} onChange={set('monthly_scan_target')} />
    <div className="sm:col-span-2"><div className="mb-1 text-[13px] font-medium">Working days {!f.working_days && <span className="font-normal text-muted">(using default)</span>}</div><div className="flex flex-wrap items-center gap-3"><DayPicker value={f.working_days ?? cfg?.working_days ?? []} onChange={(working_days) => setF({ ...f, working_days })} />{f.working_days && <Button size="sm" variant="ghost" onClick={() => setF({ ...f, working_days: null })}>Use default</Button>}</div></div></FormModal>
}
export default function Executives() {
  const q = useTable('executives', EXEC, 'full_name'), go = useNavigate(), [add, setAdd] = useState(false), [text, setText] = useState(''), [state, setState] = useState('active'), [centre, setCentre] = useState('')
  return <Page title="Executives" actions={<Button variant="primary" icon={Plus} onClick={() => setAdd(true)}>Add executive</Button>}><Card><Load q={q}>{(all) => {
    const rows = all.filter((r) => `${r.full_name} ${r.code} ${r.phone}`.toLowerCase().includes(text.toLowerCase()) && (!state || r.is_active === (state === 'active')) && (!centre || r.centre_id === centre))
    const centres = [...new globalThis.Map(all.filter((r) => r.centre).map((r) => [r.centre_id, r.centre.name]))].map(([value, label]) => ({ value: value as string, label: label as string }))
    return <><div className="flex flex-wrap gap-2 p-4"><SearchBox value={text} onChange={setText} placeholder="Search name, ID or phone" /><Filter label="All centres" value={centre} onChange={setCentre} options={centres} /><Filter label="All statuses" value={state} onChange={setState} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} /></div>
      <Table rows={rows} onRow={(r) => go(r.id)} empty={all.length ? 'No executives match' : 'No executives yet'} hint={!all.length && 'Add your first marketing executive to begin.'} cols={[{ key: 'full_name', header: 'Name', render: (r) => <strong className="font-medium text-navy">{r.full_name}</strong> }, { key: 'code', header: 'ID' }, { key: 'phone', header: 'Contact' }, { key: 'centre', header: 'Centre', value: (r) => r.centre?.name }, { key: 'territory', header: 'Territory', value: (r) => r.territory?.name }, { key: 'username', header: 'Username', value: (r) => r.profile?.username ?? 'No login' }, { key: 'is_active', header: 'Status', render: (r) => <ActiveBadge on={r.is_active} /> }]} /></>
  }}</Load></Card>{add && <ExecutiveForm onClose={(id) => { setAdd(false); if (id) go(id) }} />}</Page>
}
