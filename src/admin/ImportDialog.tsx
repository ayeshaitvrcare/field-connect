import { Download, Upload } from 'lucide-react'
import { useState } from 'react'
import { useAction } from '../lib/data'
import { exportCsv, readTable, type Row } from '../lib/files'
import { rpc } from '../lib/supabase'
import { Badge, Button, Modal, Notice, Table, type Tone } from '../ui'

type Result = { row: number; state: string; message?: string }
const look: Record<string, [string, Tone]> = { ok: ['Ready', 'green'], matched: ['Matched', 'green'], unchanged: ['No change', 'grey'], review: ['Needs review', 'amber'], error: ['Error', 'red'] }

/** Choose a file, preview the server's checks on every row, then import. */
export function ImportDialog({ title, fn, columns, example, note, args = () => ({}), onClose }: { title: string; fn: string; columns: string[]; example: string[]; note?: string; args?: (file: string) => object; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>([]), [name, setName] = useState(''), [res, setRes] = useState<Result[] | null>(null)
  const preview = useAction(async (file: File) => {
    const all = await readTable(file); if (!all.length) throw new Error('The file has no rows')
    const missing = columns.filter((c) => c.endsWith('*')).map((c) => c.slice(0, -1)).filter((c) => !(c in all[0])); if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}`)
    const clean = all.map((r) => Object.fromEntries(columns.map((c) => c.replace('*', '')).map((c) => [c, r[c] ?? '']))); const out = await rpc(fn, { ...args(file.name), p_rows: clean, p_commit: false })
    setRows(clean); setName(file.name); setRes(out)
  })
  const count = (s: string) => res?.filter((r) => r.state === s).length ?? 0, good = (res?.length ?? 0) - count('error')
  const save = useAction(() => rpc(fn, { ...args(name), p_rows: rows, p_commit: true }), `${good} rows imported`, onClose), keys = columns.map((c) => c.replace('*', ''))
  return <Modal wide title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!good} busy={save.isPending} onClick={() => save.mutate()}>{res ? `Import ${good} rows` : 'Import'}</Button></>}><div className="grid gap-4">
    <div className="flex flex-wrap items-center gap-2"><label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-teal px-4 text-sm font-medium text-white focus-within:outline-2 hover:bg-teal-dark"><Upload size={16} />{preview.isPending ? 'Checking…' : 'Choose CSV or Excel file'}<input type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) preview.mutate(f); e.target.value = '' }} /></label>
      <Button icon={Download} onClick={() => exportCsv(title.toLowerCase().replace(/\W+/g, '-') + '-template', keys.map((k) => ({ key: k, header: k })), [Object.fromEntries(keys.map((k, i) => [k, example[i]]))])}>Download template</Button></div>
    <p className="text-sm text-muted">Columns: {keys.join(', ')}. {note}</p>
    {res && <>{count('error') > 0 && <Notice>{count('error')} rows have errors and will be skipped. The other {good} can be imported.</Notice>}<Table rows={res.map((r) => ({ ...rows[r.row - 1], ...r }))} cols={[{ key: 'row', header: 'Row', right: true }, { key: 'state', header: 'Check', render: (r) => <Badge tone={look[r.state][1]}>{look[r.state][0]}</Badge> }, { key: 'message', header: 'Message' }, ...keys.slice(0, 7).map((k) => ({ key: k, header: k.replace(/_/g, ' ') }))]} /></>}</div></Modal>
}
