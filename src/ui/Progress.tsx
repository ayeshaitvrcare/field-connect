import { num } from '../lib/format'

export type Goal = { target: number; done: number }
/** Rounded, but 100% appears only when the target is reached. */
export const percent = (g: Goal) => { const p = g.target ? Math.round((g.done / g.target) * 100) : 0; return g.done < g.target ? Math.min(99, p) : p }
export const Bar = ({ goal, label }: { goal: Goal; label: string }) => (
  <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent(goal))} className="h-2.5 overflow-hidden rounded-full bg-teal-soft"><div className="h-full rounded-full bg-teal" style={{ width: `${Math.min(100, percent(goal))}%` }} /></div>
)
export function Ring({ goal, label }: { goal: Goal; label: string }) {
  const p = percent(goal), r = 42, all = 2 * Math.PI * r
  return <svg viewBox="0 0 100 100" className="size-28 shrink-0" role="img" aria-label={`${label}: ${p}% of target completed`}><circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-teal-soft" />
    {p > 0 && <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-teal" strokeDasharray={`${(Math.min(100, p) / 100) * all} ${all}`} transform="rotate(-90 50 50)" />}
    <text x="50" y="57" textAnchor="middle" className="fill-navy text-[21px] font-semibold">{p}%</text></svg>
}
export const toGo = (g: Goal) => (g.done >= g.target ? 'Target achieved' : `${num(g.target - g.done)} more to go`)
