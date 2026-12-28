import { BriefcaseMedical, Eye, EyeOff, LockKeyhole, ShieldCheck, Stethoscope, UserRound, type LucideIcon } from 'lucide-react'
import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { useAuth, type Role } from './lib/auth'
import { Button, Notice, cx } from './ui'
import { Logo } from './ui/Brand'

const WORKSPACES: { role: Role; label: string; about: string; icon: LucideIcon }[] = [
  { role: 'admin', label: 'Admin', about: 'Manage your team, referrals and reports.', icon: ShieldCheck },
  { role: 'executive', label: 'Executive', about: 'Plan your day and record doctor visits.', icon: BriefcaseMedical },
  { role: 'doctor', label: 'Doctor', about: 'Refer patients and follow their progress.', icon: Stethoscope },
]
const LAST = 'fc-workspace'

function Entry({ label, icon: Icon, end, ...p }: { label: string; icon: LucideIcon; end?: ReactNode } & ComponentProps<'input'>) {
  const id = useId()
  return <div><label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-navy">{label}</label>
    <div className="flex items-center rounded-xl border border-line bg-white focus-within:border-teal focus-within:ring-2 focus-within:ring-teal/20"><Icon size={18} className="ml-3.5 shrink-0 text-muted" />
      <input id={id} required className="min-h-12 w-full min-w-0 bg-transparent px-3 outline-none" {...p} />{end}</div></div>
}

export default function Login() {
  const { signIn } = useAuth()
  const [role, setRole] = useState<Role>(() => WORKSPACES.find((w) => w.role === localStorage.getItem(LAST))?.role ?? 'admin')
  const [u, setU] = useState(''), [p, setP] = useState(''), [show, setShow] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const now = WORKSPACES.find((w) => w.role === role)!
  const go = async () => {
    setBusy(true); setError('')
    try { await signIn(role, u, p); localStorage.setItem(LAST, role) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line bg-white px-5 py-4 md:px-10"><Logo /></header>
      <main className="grid flex-1 place-items-center px-4 py-8">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-[0_12px_40px_-16px_#142b4526] sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-navy">Welcome back</h1>
          <p className="mt-1.5 text-sm text-muted">Choose how you use Field Connect, then sign in.</p>
          <form className="mt-6 grid gap-5" onSubmit={(e) => { e.preventDefault(); void go() }}>
            <fieldset><legend className="sr-only">Sign in as</legend>
              <div className="grid grid-cols-3 gap-2">{WORKSPACES.map(({ role: r, label, icon: Icon }) => (
                <label key={r} className={cx('flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border py-3 text-[13px] font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal', r === role ? 'border-teal bg-teal-soft text-teal-dark' : 'border-line text-muted hover:bg-app')}>
                  <input type="radio" name="workspace" value={r} checked={r === role} onChange={() => { setRole(r); setError('') }} className="sr-only" /><Icon size={20} />{label}</label>))}</div>
              <p className="mt-2.5 text-center text-[13px] text-muted" aria-live="polite">{now.about}</p></fieldset>
            <Entry label="Username" icon={UserRound} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" maxLength={60} value={u} onChange={(e) => setU(e.target.value)} />
            <Entry label="Password" icon={LockKeyhole} type={show ? 'text' : 'password'} autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)}
              end={<button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} className="mr-1 grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:text-ink">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>} />
            {error && <div role="alert"><Notice tone="red">{error}</Notice></div>}
            <Button type="submit" variant="primary" size="lg" busy={busy} className="rounded-xl">Sign in as {now.label}</Button>
          </form>
          <p className="mt-5 text-center text-xs text-muted">Forgotten your password? Ask your administrator to reset it.</p>
        </div>
      </main>
    </div>
  )
}
