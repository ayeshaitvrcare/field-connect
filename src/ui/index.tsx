import { ArrowDown, ArrowUp, Check, CircleAlert, Copy, Download, Inbox, LoaderCircle, Search, X, type LucideIcon } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { exportCsv, exportXlsx, type Column } from '../lib/files'
import { preset, today, type Range } from '../lib/format'
import { MicButton } from './voice'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---------------------------------------------------------------- basics
const variants = {
  primary: 'bg-teal text-white hover:bg-teal-dark', navy: 'bg-navy text-white hover:bg-navy-2',
  outline: 'border border-line bg-white hover:bg-app', ghost: 'hover:bg-app text-muted hover:text-ink',
  danger: 'bg-[#b93232] text-white hover:bg-[#9c2828]',
}
export function Button({ variant = 'outline', size = 'md', icon: Icon, busy, className, children, ...p }:
  ComponentProps<'button'> & { variant?: keyof typeof variants; size?: 'sm' | 'md' | 'lg'; icon?: LucideIcon; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50',
      size === 'sm' ? 'min-h-8 px-2.5 text-[13px]' : size === 'lg' ? 'min-h-13 px-5 text-base font-semibold' : 'min-h-10 px-4 text-sm', variants[variant], className)}>
      {busy ? <LoaderCircle size={16} className="animate-spin" /> : Icon && <Icon size={size === 'lg' ? 20 : 16} />}{children}
    </button>
  )
}
export const Card = ({ title, actions, className, children }: { title?: ReactNode; actions?: ReactNode; className?: string; children?: ReactNode }) => (
  <section className={cx('rounded-xl border border-line bg-white shadow-[0_1px_2px_#142b450a]', className)}>
    {(title || actions) && <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3"><h2 className="font-semibold text-navy">{title}</h2><div className="flex flex-wrap gap-2">{actions}</div></header>}
    {children}
  </section>
)
export const Page = ({ title, sub, actions, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-7">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-semibold tracking-tight text-navy md:text-2xl">{title}</h1>{sub && <div className="mt-0.5 text-sm text-muted">{sub}</div>}</div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </header>
    {children}
  </div>
)
export const Kpi = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="rounded-xl border border-line bg-white px-4 py-3.5"><div className="text-[13px] text-muted">{label}</div>
    <div className="mt-1 text-2xl font-semibold tracking-tight text-navy">{value}</div>{note && <div className="mt-0.5 text-xs text-muted">{note}</div>}</div>
)
const tones = { grey: 'bg-[#eef1f5] text-[#4a5a6c]', teal: 'bg-teal-soft text-teal-dark', green: 'bg-[#e4f5ec] text-[#17714a]', amber: 'bg-[#fdf3dc] text-[#82590a]', red: 'bg-[#fbe9e9] text-[#a02c2c]', blue: 'bg-[#e6effb] text-[#24589e]', purple: 'bg-[#efeafb] text-[#5b3fb8]' }
export type Tone = keyof typeof tones
export const Badge = ({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) => <span className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', tones[tone])}>{children}</span>
export const ActiveBadge = ({ on }: { on: boolean }) => <Badge tone={on ? 'green' : 'grey'}>{on ? 'Active' : 'Inactive'}</Badge>
export const referralTone = (s: string): Tone => (({ received: 'blue', contacted: 'blue', booked: 'amber', arrived: 'teal', completed: 'green' }) as Record<string, Tone>)[s] ?? 'grey'
export const Loading = () => <div className="grid place-items-center p-10 text-muted" role="status" aria-label="Loading"><LoaderCircle className="animate-spin" /></div>
export const Empty = ({ title = 'Nothing here yet', children }: { title?: string; children?: ReactNode }) => (
  <div className="flex flex-col items-center gap-1 px-6 py-10 text-center"><Inbox className="mb-1 text-[#a9b6c4]" /><div className="font-medium text-ink">{title}</div>{children && <div className="max-w-sm text-sm text-muted">{children}</div>}</div>
)
export const Notice = ({ tone = 'amber', children }: { tone?: Tone; children: ReactNode }) => <div className={cx('flex gap-2 rounded-lg px-3 py-2.5 text-sm', tones[tone])}><CircleAlert size={17} className="mt-0.5 shrink-0" /><div>{children}</div></div>
export const Facts = ({ items, className }: { items: [string, ReactNode][]; className?: string }) => (
  <dl className={cx('grid grid-cols-2 gap-x-5 gap-y-3 text-sm', className)}>{items.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="mt-0.5 font-medium break-words">{v ?? '–'}</dd></div>)}</dl>
)

/** Shows a spinner, an error with retry, or the data. */
export function Load<T>({ q, children }: { q: { data?: T; error: unknown; refetch: () => unknown }; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>
  if (q.error) return <Empty title="Could not load this">{(q.error as Error).message}<div className="mt-3"><Button size="sm" onClick={() => q.refetch()}>Try again</Button></div></Empty>
  return <Loading />
}

// ---------------------------------------------------------------- forms
const control = 'w-full rounded-lg border border-line bg-white px-3 min-h-10 outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-app disabled:text-muted'
export function Field({ label, hint, required, className, children }: { label: string; hint?: ReactNode; required?: boolean; className?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className={className}><label htmlFor={id} className="mb-1 block text-[13px] font-medium">{label}{required && <span className="text-[#b93232]"> *</span>}</label>{children(id)}{hint && <div className="mt-1 text-xs text-muted">{hint}</div>}</div>
}
type Base = { label: string; hint?: ReactNode; className?: string }
/** `voice` adds a microphone button that types what is spoken. */
type Voice = { voice?: boolean }
/** A required text box does not accept only spaces. */
const filled = (p: ComponentProps<'input'>) => (p.required && !p.pattern && (!p.type || p.type === 'text') ? { pattern: '.*\\S.*', title: 'Please fill in this field' } : {})
export function Input({ label, hint, className, voice, ...p }: Base & Voice & ComponentProps<'input'>) {
  const box = useRef<HTMLInputElement>(null)
  return <Field {...{ label, hint, className }} required={p.required}>{(id) => voice ? <div className="relative"><input id={id} ref={box} {...filled(p)} {...p} className={cx(control, 'min-h-11 pr-12')} /><MicButton box={box} label={label} /></div> : <input id={id} {...filled(p)} {...p} className={control} />}</Field>
}
/** Keeps digits only, at most 10. A pasted +91 or leading 0 is dropped. */
export const cleanPhone = (v: string) => { const d = v.replace(/\D/g, ''); return (d.length >= 12 && d.startsWith('91') ? d.slice(2) : d).replace(/^0+/, '').slice(0, 10) }
export const PhoneInput = ({ value, onChange, hint = '10 digits, without +91 or 0', ...p }: Base & { value: string | null | undefined; onChange: (v: string) => void; required?: boolean; autoComplete?: string }) => (
  <Input {...p} hint={hint} type="tel" inputMode="numeric" pattern="[1-9][0-9]{9}" title="Enter a 10-digit phone number" value={cleanPhone(value ?? '')} onChange={(e) => onChange(cleanPhone(e.target.value))} />
)
export function TextArea({ label, hint, className, voice, ...p }: Base & Voice & ComponentProps<'textarea'>) {
  const box = useRef<HTMLTextAreaElement>(null)
  return <Field {...{ label, hint, className }} required={p.required}>{(id) => <div className="relative"><textarea id={id} ref={box} rows={3} {...p} className={cx(control, 'block py-2', voice && 'pr-12')} />{voice && <MicButton box={box} label={label} />}</div>}</Field>
}
export type Option = { value: string; label: string }
export const Select = ({ label, hint, className, options, empty, ...p }: Base & ComponentProps<'select'> & { options: Option[]; empty?: string }) => (
  <Field {...{ label, hint, className }} required={p.required}>{(id) => <select id={id} {...p} className={control}>{empty !== undefined && <option value="">{empty}</option>}{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}</Field>
)
export const opts = (rows: any[] | undefined, label: string | ((r: any) => string) = 'name'): Option[] => (rows ?? []).map((r) => ({ value: r.id ?? r.executive_id, label: typeof label === 'string' ? r[label] : label(r) }))
export const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4.5 shrink-0 accent-teal" />{label}</label>
)
/** Compact unlabelled controls for filter rows. */
export const Filter = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Option[] }) => (
  <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cx(control, 'w-auto! max-w-48', value && 'border-teal text-teal-dark')}><option value="">{label}</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
)
export const SearchBox = ({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
  <div className="relative min-w-52 flex-1"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className={cx(control, 'pl-9')} /></div>
)
/** A dropdown with a search box, for long lists. */
export function Picker({ label, value, onChange, options, placeholder = 'Select', required, disabled }: { label: string; value: string; onChange: (v: string) => void; options: (Option & { note?: string })[]; placeholder?: string; required?: boolean; disabled?: boolean }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close); return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const hits = options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()))
  const pick = (v: string) => { onChange(v); setOpen(false); setQ('') }
  return (
    <Field label={label} required={required}>{(id) => (
      <div ref={box} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}>
        <button id={id} type="button" disabled={disabled} aria-expanded={open} aria-label={`${label}: ${options.find((o) => o.value === value)?.label ?? placeholder}`} onClick={() => setOpen(!open)} className={cx(control, 'flex items-center justify-between gap-2 text-left', !value && 'text-muted')}>
          <span className="truncate">{options.find((o) => o.value === value)?.label ?? placeholder}</span><ArrowDown size={14} className="shrink-0 text-muted" /></button>
        {open && <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-line bg-white shadow-lg">
          <div className="border-b border-line p-2"><input autoFocus aria-label={`Search ${label}`} placeholder="Type to search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (hits[0]) pick(hits[0].value) } }} className={control} /></div>
          <ul className="max-h-60 overflow-auto py-1">{hits.map((o) => <li key={o.value}><button type="button" onClick={() => pick(o.value)} className={cx('flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-app', o.value === value && 'bg-teal-soft')}><span>{o.label}</span><span className="shrink-0 text-muted">{o.note}</span></button></li>)}
            {!hits.length && <li className="px-3 py-3 text-sm text-muted">No matches</li>}</ul>
        </div>}
      </div>)}
    </Field>
  )
}
const PERIODS = { today: 'Today', yesterday: 'Yesterday', this_week: 'This week', last_week: 'Last week', this_month: 'This month', last_month: 'Last month', custom: 'Custom range' }
type Period = { value: Range; onChange: (r: Range) => void }
const CustomDates = ({ value, onChange }: Period) => <><input type="date" aria-label="From" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} className={cx(control, 'w-auto!')} />
  <input type="date" aria-label="To" value={value.to} min={value.from} max={today()} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} className={cx(control, 'w-auto!')} /></>
const choose = ({ value, onChange }: Period, k: string) => onChange(k === 'custom' ? { ...value, preset: 'custom' } : preset(k))
/** The same periods as DateRange, as a row of buttons for wide pages. */
export function PeriodTabs(p: Period & { only?: (keyof typeof PERIODS)[] }) {
  return <><div role="group" aria-label="Period" className="flex max-w-full gap-0.5 overflow-x-auto rounded-xl border border-line bg-white p-1">{(p.only ?? (Object.keys(PERIODS) as (keyof typeof PERIODS)[])).map((k) => [k, PERIODS[k]]).map(([k, v]) => <button key={k} type="button" aria-pressed={k === p.value.preset} onClick={() => choose(p, k)} className={cx('min-h-9 rounded-lg px-3 text-sm font-medium whitespace-nowrap', k === p.value.preset ? 'bg-teal text-white' : 'text-muted hover:bg-app hover:text-ink')}>{v}</button>)}</div>
    {p.value.preset === 'custom' && <CustomDates {...p} />}</>
}
export function DateRange({ value, onChange }: Period) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Period" value={value.preset} onChange={(e) => choose({ value, onChange }, e.target.value)} className={cx(control, 'w-auto!')}>{Object.entries(PERIODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      {value.preset === 'custom' && <CustomDates value={value} onChange={onChange} />}
    </div>
  )
}

// ---------------------------------------------------------------- overlays
export function Modal({ title, onClose, wide, children, footer }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = '' } }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} className={cx('m-auto max-h-[92dvh] w-[min(100vw-1rem,var(--w))] flex-col overflow-hidden rounded-2xl bg-white p-0 text-ink shadow-2xl backdrop:bg-navy/50 open:flex', wide ? '[--w:60rem]' : '[--w:34rem]')}>
      <header className="flex items-center justify-between border-b border-line px-5 py-3.5"><h2 className="font-semibold text-navy">{title}</h2><button aria-label="Close" onClick={onClose} className="-mr-2 rounded-lg p-2 text-muted hover:bg-app"><X size={18} /></button></header>
      <div className="flex-1 overflow-auto p-5">{children}</div>
      {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</footer>}
    </dialog>
  )
}
/** A modal form with Save and Cancel. */
export function FormModal({ title, onClose, onSubmit, busy, submit = 'Save', wide, children }: { title: string; onClose: () => void; onSubmit: () => void; busy?: boolean; submit?: string; wide?: boolean; children: ReactNode }) {
  const id = useId()
  return <Modal title={title} onClose={onClose} wide={wide} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form={id} busy={busy}>{submit}</Button></>}>
    <form id={id} onSubmit={(e) => { e.preventDefault(); onSubmit() }} className={cx('grid gap-4', wide ? 'sm:grid-cols-2' : 'grid-cols-1')}>{children}</form></Modal>
}
const ToastCtx = createContext<(m: string, kind?: 'ok' | 'error') => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ m: string; kind: string; n: number } | null>(null), ref = useRef<HTMLDivElement>(null)
  const show = useCallback((m: string, kind: 'ok' | 'error' = 'ok') => setT({ m, kind, n: Date.now() }), [])
  useEffect(() => {
    if (!t) return
    ref.current?.showPopover?.() // top layer, so it appears above open dialogs
    const id = setTimeout(() => setT(null), t.kind === 'error' ? 6000 : 2800)
    return () => clearTimeout(id)
  }, [t])
  return <ToastCtx.Provider value={show}>{children}{t && <div key={t.n} ref={ref} popover="manual" role={t.kind === 'error' ? 'alert' : 'status'} className={cx('pointer-events-none fixed inset-x-0 top-auto bottom-24 mx-auto flex w-fit max-w-[92vw] items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl', t.kind === 'error' ? 'bg-[#a02c2c]' : 'bg-navy')}>{t.kind === 'error' ? <CircleAlert size={17} /> : <Check size={17} />}{t.m}</div>}</ToastCtx.Provider>
}
export function CopyButton({ text, label = 'Copy link' }: { text: string; label?: string }) {
  const toast = useToast()
  return <Button icon={Copy} onClick={() => navigator.clipboard.writeText(text).then(() => toast('Link copied'), () => toast('Copying was blocked by the browser', 'error'))}>{label}</Button>
}

// ---------------------------------------------------------------- navigation and data
export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)} className={cx('-mb-px border-b-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap', k === value ? 'border-teal text-teal-dark' : 'border-transparent text-muted hover:text-ink')}>{l}</button>)}</div>
}
export type Col<T = any> = Column & { render?: (r: T) => ReactNode; right?: boolean; sort?: boolean; wrap?: boolean }
export function Table<T extends object>({ cols, rows, onRow, empty = 'Nothing to show', hint, foot, page = 50 }: { cols: Col<T>[]; rows: T[]; onRow?: (r: T) => void; empty?: string; hint?: ReactNode; foot?: Partial<Record<string, ReactNode>>; page?: number }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null), [n, setN] = useState(page)
  const sorted = useMemo(() => {
    const c = sort && cols.find((x) => x.key === sort.key); if (!c) return rows
    const val = (r: any) => { const v = c.value ? c.value(r) : r[c.key]; return typeof v === 'string' && v !== '' && !isNaN(Number(v)) ? Number(v) : v }
    return [...rows].sort((a, b) => { const x: any = val(a), y: any = val(b); if (x == null || x === '') return 1; if (y == null || y === '') return -1; return (typeof x === 'string' ? x.localeCompare(String(y)) : x - y) * sort!.dir })
  }, [rows, sort, cols])
  if (!rows.length) return <Empty title={empty}>{hint}</Empty>
  const text = (c: Col<T>, r: any) => c.render ? c.render(r) : ((c.value ? c.value(r) : r[c.key]) as ReactNode) ?? '–'
  return (
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="border-y border-line bg-[#f8fafc] text-left text-xs text-muted">{cols.map((c) => <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined} className={cx('px-4 py-2.5 font-medium whitespace-nowrap', c.right && 'text-right')}>
        {c.header && c.sort !== false ? <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (-s.dir as 1 | -1) : c.right ? -1 : 1 }))}>{c.header}{sort?.key === c.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button> : c.header}</th>)}</tr></thead>
      <tbody>{sorted.slice(0, n).map((r: any, i) => <tr key={r.id ?? r.session_id ?? r.doctor_id ?? r.executive_id ?? i} tabIndex={onRow ? 0 : undefined} onClick={onRow && (() => onRow(r))} onKeyDown={onRow && ((e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onRow(r) })} className={cx('border-b border-line/70 last:border-0', onRow && 'cursor-pointer hover:bg-[#f8fafc]')}>{cols.map((c) => <td key={c.key} className={cx('px-4 py-3', c.right && 'text-right tabular-nums', !c.wrap && 'whitespace-nowrap')}>{text(c, r)}</td>)}</tr>)}</tbody>
      {foot && <tfoot><tr className="border-t border-line bg-[#f8fafc] font-semibold">{cols.map((c) => <td key={c.key} className={cx('px-4 py-3 whitespace-nowrap', c.right && 'text-right tabular-nums')}>{foot[c.key]}</td>)}</tr></tfoot>}
    </table>{sorted.length > n && <div className="p-3 text-center"><Button size="sm" onClick={() => setN(n + 100)}>Show more ({sorted.length - n} left)</Button></div>}</div>
  )
}
export function ExportButtons({ name, cols, rows }: { name: string; cols: Column[]; rows: any[] | (() => Promise<any[]>) }) {
  const [busy, setBusy] = useState(false), toast = useToast(), use = cols.filter((c) => c.header)
  const go = async (f: typeof exportCsv | typeof exportXlsx) => {
    setBusy(true)
    try { await f(`${name}-${today()}`, use, typeof rows === 'function' ? await rows() : rows) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const off = busy || (Array.isArray(rows) && !rows.length)
  return <><Button icon={Download} disabled={off} onClick={() => go(exportCsv)}>CSV</Button><Button icon={Download} disabled={off} onClick={() => go(exportXlsx)}>Excel</Button></>
}
