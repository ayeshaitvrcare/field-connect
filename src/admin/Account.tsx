import { KeyRound } from 'lucide-react'
import { useState } from 'react'
import { useAction } from '../lib/data'
import { api, rpc } from '../lib/supabase'
import { ActiveBadge, Button, FormModal, Input } from '../ui'

/** Create a login, reset its password, or switch it on and off. */
export function Account({ role, linkId, name, userId, username, active }: { role: 'executive' | 'doctor' | 'admin'; linkId?: string; name: string; userId?: string | null; username?: string | null; active?: boolean | null }) {
  const [mode, setMode] = useState<'create' | 'reset' | null>(null), toggle = useAction(() => rpc('set_account_active', { p_user: userId, p_active: !active }), active ? 'Login deactivated and signed out' : 'Login activated')
  return <div className="flex flex-wrap items-center gap-2 text-sm">{userId ? <><span>Username <strong>{username}</strong></span><ActiveBadge on={!!active} /><Button size="sm" icon={KeyRound} onClick={() => setMode('reset')}>Reset password</Button><Button size="sm" busy={toggle.isPending} onClick={() => toggle.mutate()}>{active ? 'Deactivate login' : 'Activate login'}</Button></> : <><span className="text-muted">No login yet</span><Button size="sm" variant="primary" icon={KeyRound} onClick={() => setMode('create')}>Create login</Button></>}
    {mode && <AccountForm {...{ mode, role, linkId, name, userId }} onClose={() => setMode(null)} />}</div>
}
export function AccountForm({ mode, role, linkId, name, userId, onClose }: { mode: 'create' | 'reset'; role: string; linkId?: string; name: string; userId?: string | null; onClose: () => void }) {
  const [f, setF] = useState({ full_name: name, username: '', password: '' }), fresh = mode === 'create'
  const save = useAction(() => fresh ? api('accounts/create', { role, link_id: linkId ?? null, ...f }) : api('accounts/reset-password', { user_id: userId, password: f.password }), fresh ? 'Login created' : 'Password changed. Earlier sessions are signed out.', onClose)
  return <FormModal title={fresh ? 'Create login' : `Reset password: ${name}`} onClose={onClose} busy={save.isPending} onSubmit={() => save.mutate()}>
    {fresh && !name && <Input label="Full name" required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />}
    {fresh && <Input label="Username" required pattern="[a-zA-Z0-9._@\-]{3,60}" autoCapitalize="none" autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })} hint="3 to 60 letters, numbers, dots, dashes, underscores or @" />}
    <Input label={fresh ? 'Initial password' : 'New password'} required minLength={6} maxLength={72} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} hint="At least 6 characters. Share it with them privately; it cannot be viewed again." /></FormModal>
}
