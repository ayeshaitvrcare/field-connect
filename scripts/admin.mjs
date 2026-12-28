// npm run admin:create   creates the first Admin; refuses if one exists.
// npm run admin:recover  resets an Admin's password when nobody can sign in.
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'
import { need } from './env.mjs'

const mode = process.argv[2]
const db = createClient(need('VITE_SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false } })
const rpc = async (fn, args) => { const { data, error } = await db.rpc(fn, args); if (error) throw new Error(error.message); return data }
if (!process.stdin.isTTY) { console.error('Run this in a terminal so the password can be typed privately.'); process.exit(1) }

function ask(label, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    const write = rl._writeToOutput?.bind(rl)
    rl.question(label, (v) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(v) })
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(label)) write(label) }
  })
}
async function newPassword() {
  const a = await ask('Password (at least 6 characters, not shown): ', true)
  if (a.length < 6 || a.length > 72) throw new Error('Use 6 to 72 characters.')
  if (a !== (await ask('Repeat password: ', true))) throw new Error('The passwords do not match.')
  return a
}

try {
  const exists = await rpc('srv_admin_exists')
  if (mode === 'create') {
    if (exists) throw new Error('An Admin already exists. Use npm run admin:recover to reset its password.')
    const name = (await ask('Your full name: ')).trim()
    const username = (await ask('Admin username: ')).trim().toLowerCase()
    if (!name || !/^[a-z0-9._@-]{3,60}$/.test(username)) throw new Error('Enter a name, and a username of 3 to 60 letters, numbers, dots, dashes, underscores or @.')
    const password = await newPassword()
    const { data, error } = await db.auth.admin.createUser({ email: `${randomUUID()}@accounts.fieldconnect.invalid`, password, email_confirm: true })
    if (error) throw new Error(error.message)
    try { await rpc('srv_create_profile', { p_user: data.user.id, p_role: 'admin', p_username: username, p_full_name: name, p_link: null, p_actor: null }) }
    catch (e) { await db.auth.admin.deleteUser(data.user.id); throw e }
    console.log(`Admin "${username}" created. You can sign in now.`)
  } else if (mode === 'recover') {
    const user = await rpc('srv_recover_admin', { p_username: (await ask('Admin username: ')).trim() })
    const { error } = await db.auth.admin.updateUserById(user, { password: await newPassword() })
    if (error) throw new Error(error.message)
    console.log('Password reset, account active, and all earlier sessions signed out.')
  } else throw new Error('Use: npm run admin:create or npm run admin:recover')
} catch (e) { console.error(e.message); process.exit(1) }
