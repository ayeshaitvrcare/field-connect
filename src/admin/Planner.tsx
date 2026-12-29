import { useQuery } from '@tanstack/react-query'
import { from, run } from '../lib/supabase'
import { Planner } from '../planner/Planner'
import { Load, opts } from '../ui'

export default function AdminPlanner() {
  const q = useQuery({ queryKey: ['executives', 'planner'], queryFn: () => run<any[]>(from('executives').select('id, full_name').eq('is_active', true).order('full_name')) })
  return <div className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-7"><Load q={q}>{(rows) => <Planner executives={opts(rows, 'full_name')} stripTop="top-0" />}</Load></div>
}
