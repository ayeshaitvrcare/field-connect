// CSV and Excel reading and writing. The Excel libraries load only when used.
import Papa from 'papaparse'

export type Row = Record<string, unknown>
export type Column = { key: string; header: string; value?: (r: any) => unknown }

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
const cell = (c: Column, r: Row) => { const v = c.value ? c.value(r) : r[c.key]; return v == null ? '' : v }

export function exportCsv(name: string, columns: Column[], rows: Row[]) {
  // Text that a spreadsheet would run as a formula is neutralised.
  const safe = (v: unknown) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d .]+$/.test(v) ? "'" + v : v)
  const text = Papa.unparse({ fields: columns.map((c) => c.header), data: rows.map((r) => columns.map((c) => safe(cell(c, r)))) })
  save(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }), name + '.csv')
}
export async function exportXlsx(name: string, columns: Column[], rows: Row[]) {
  const { default: write } = await import('write-excel-file/browser')
  const head = columns.map((c) => ({ value: c.header, fontWeight: 'bold' as const }))
  const body = rows.map((r) => columns.map((c) => { const v = cell(c, r); return typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String } }))
  const out: any = await (write as any)([head, ...body], { columns: columns.map((c) => ({ width: Math.max(12, c.header.length + 4) })) })
  save(out instanceof Blob ? out : await out.toBlob(), name + '.xlsx')
}

/** Reads the first sheet as text, keyed by normalised header ("Clinic Name" becomes clinic_name). */
export async function readTable(file: File): Promise<Row[]> {
  let grid: unknown[][]
  if (/\.csv$/i.test(file.name)) grid = Papa.parse<string[]>(await file.text(), { skipEmptyLines: 'greedy' }).data
  else if (/\.xlsx$/i.test(file.name)) {
    const m: any = await import('read-excel-file/browser')
    const out: any = await (m.readSheet ?? m.default)(file)
    grid = Array.isArray(out[0]?.data) ? out[0].data : out
  } else throw new Error('Choose a .csv or .xlsx file')
  const [head = [], ...body] = grid
  const keys = head.map((h) => String(h ?? '').replace(/^\ufeff/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/_+$/, ''))
  const str = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim())
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, str(r[i])]))).filter((r) => Object.values(r).some(Boolean))
}
