import { useQuery } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { api } from '../lib/supabase'
import { Button, Card, Load } from '../ui'
import { Logo } from '../ui/Brand'
import { ReferralForm, type Context } from './ReferralForm'

export function Submitted({ reference, onAgain }: { reference: string; onAgain: () => void }) {
  return <Card className="p-7 text-center"><CircleCheck size={46} className="mx-auto text-[#1f9d61]" /><h2 className="mt-3 text-lg font-semibold text-navy">Referral received</h2>
    <p className="mt-1 text-sm text-muted">Reference number</p><p className="mt-1 text-xl font-semibold tracking-wide">{reference}</p>
    <p className="mt-3 text-sm text-muted">The diagnostic centre will take it from here.</p><Button className="mt-5 w-full" onClick={onAgain}>Refer another patient</Button></Card>
}
export default function PublicReferral() {
  const { token = '' } = useParams(), [done, setDone] = useState('')
  const q = useQuery<Context>({ queryKey: ['portal', token], queryFn: () => api('portal/context', { token }), retry: false, staleTime: Infinity })
  return (
    <div className="min-h-dvh"><header className="border-b border-line bg-white px-5 py-3.5"><Logo size={34} /></header>
      <main className="mx-auto max-w-lg space-y-4 p-4 pb-12"><Load q={q}>{(c) => <>
        <Card className="p-4"><div className="text-xs text-muted">Referring doctor</div><div className="font-semibold text-navy">{c.doctor_name}</div>
          <div className="mt-2 text-xs text-muted">Diagnostic centre</div><div className="font-medium">{[c.centre_name, c.centre_city].filter(Boolean).join(', ')}</div></Card>
        {done ? <Submitted reference={done} onAgain={() => setDone('')} /> : <Card className="p-4"><h1 className="mb-4 text-lg font-semibold text-navy">Refer a patient</h1>
          <ReferralForm context={c} onSubmit={async (referral) => { setDone((await api('portal/submit', { token, referral })).reference); scrollTo(0, 0) }} /></Card>}
      </>}</Load></main></div>
  )
}
