import { beforeAll, expect, test } from 'vitest'
import { account, as, call } from './db'
import { fixture, type Fx } from './fixture'

let f: Fx
beforeAll(async () => { f = await fixture(); await call(f.db, 'service', 'srv_portal_submit', f.token, f.payload()) }, 60000)

const tables = async () => (await f.db.query<any>(`select relname n from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')`)).rows.map((r) => r.n as string)

test('the public can read no table and call no function', async () => {
  for (const t of await tables()) await expect(as(f.db, 'anon', `select * from public.${t} limit 1`), t).rejects.toThrow(/permission denied/)
  const fns = (await f.db.query<any>(`select p.oid::regprocedure::text f from pg_proc p where pronamespace in ('public'::regnamespace, 'app'::regnamespace) and has_function_privilege('anon', p.oid, 'execute')`)).rows
  expect(fns).toEqual([])
})

test('server functions are closed to signed-in users', async () => {
  const fns = (await f.db.query<any>(`select proname n from pg_proc p where proname like 'srv\\_%' and has_function_privilege('authenticated', p.oid, 'execute')`)).rows
  expect(fns).toEqual([])
})

test('every public table has row level security', async () => {
  const off = (await f.db.query<any>(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).rows
  expect(off).toEqual([])
})

test('executives and doctors see zero rows in every table and view', async () => {
  for (const who of [f.a, f.d1]) for (const t of await tables())
    expect(await as(f.db, who, `select * from public.${t} limit 1`), t).toEqual([])
  expect((await as(f.db, f.admin, 'select * from referral_directory')).length).toBe(1)
})

test('executives and doctors cannot write to tables', async () => {
  for (const who of [f.a, f.d1]) {
    await expect(as(f.db, who, `insert into regions (name) values ('x')`)).rejects.toThrow(/row-level security/)
    expect(await as(f.db, who, `update doctors set name = 'x' returning id`).catch(() => [])).toEqual([])
  }
})

test('admin functions refuse executives and doctors', async () => {
  const t = f.today
  for (const who of [f.a, f.d1]) {
    for (const [fn, ...args] of [['executive_performance', t, t], ['doctor_performance', t, t], ['business_performance', 'total', t, t],
      ['live_executives'], ['work_days', t, t], ['daily_trend', t, t], ['dashboard_trend', t, t, null], ['admin_referral_context', f.doc1, t],
      ['set_account_active', f.b.sub, false], ['assign_doctor', f.doc1, f.execB]] as [string, ...unknown[]][])
      await expect(call(f.db, who, fn, ...args), fn).rejects.toThrow(/Not authorised/)
  }
})

test('executive feeds contain no patient, clinical or money fields', async () => {
  const { questions: _, ...feed } = await call(f.db, f.a, 'executive_home')
  const text = JSON.stringify([feed, await call(f.db, f.a, 'executive_doctors')])
  expect(text).not.toMatch(/patient|indication|tariff|amount|billed|collect|Test Patient|Headache/i)
  expect((await call(f.db, f.a, 'executive_home')).referrals_today).toBe(1)
  await expect(call(f.db, f.a, 'doctor_referrals', f.today, f.today)).rejects.toThrow(/Not authorised/)
})

test('a doctor sees only their own referrals', async () => {
  expect(await call(f.db, f.d1, 'doctor_referrals', f.today, f.today)).toHaveLength(1)
  expect(await call(f.db, f.d2, 'doctor_referrals', f.today, f.today)).toHaveLength(0)
  const mine = await call(f.db, f.d1, 'doctor_referrals', f.today, f.today)
  expect(mine[0].patient_phone).toBe('••••••0001')
  expect(JSON.stringify(mine)).not.toMatch(/billed|net|executive/)
})

test('unregistered, revoked and deactivated sessions lose access at once', async () => {
  await expect(call(f.db, { ...f.b, session_id: '00000000-0000-4000-8000-000000000000' }, 'executive_home')).rejects.toThrow(/Not authorised/)
  expect((await call(f.db, f.b, 'executive_home')).executive.name).toBe('Exec B')
  await call(f.db, 'service', 'srv_revoke_sessions', f.b.sub, f.admin.sub, 'password_reset')
  await expect(call(f.db, f.b, 'executive_home')).rejects.toThrow(/Not authorised/)
  await call(f.db, f.admin, 'set_account_active', f.d2.sub, false)
  await expect(call(f.db, f.d2, 'doctor_refer_context')).rejects.toThrow(/Not authorised/)
  expect(await call(f.db, 'service', 'srv_login_lookup', 'dr.two')).toBeNull()
  expect(await call(f.db, 'service', 'srv_login_lookup', 'DR.ONE')).toMatch(/@/)
  await expect(call(f.db, f.admin, 'set_account_active', f.admin.sub, false)).rejects.toThrow(/own account/)
})

test('usernames may look like an email address', async () => {
  const who = await account(f.db, 'admin', 'afzal@fieldconnect', null)
  expect((await call(f.db, who, 'me')).username).toBe('afzal@fieldconnect')
  expect(await call(f.db, 'service', 'srv_login_lookup', 'Afzal@FieldConnect')).toMatch(/@/)
  await expect(account(f.db, 'admin', 'has space', null)).rejects.toThrow(/profiles_username_check/)
})

test('phone numbers are 10 digits in every table', async () => {
  const { db, admin } = f, exec = (v: string) => as(db, admin, 'update executives set phone = $1 where id = $2 returning phone', [v, f.execA])
  for (const v of ['98765432101', '987654321', 'abc', '0000000000', '9876x43210']) await expect(exec(v), v).rejects.toThrow(/10-digit/)
  for (const v of ['9876543210', '+91 98765-43210', '09876543210']) expect((await exec(v))[0].phone, v).toBe('9876543210')
  expect((await exec(''))[0].phone).toBeNull()
  await expect(as(db, admin, `update centres set contact = '12345'`)).rejects.toThrow(/10-digit/)
  await expect(call(db, admin, 'save_doctor', { name: 'Dr P', clinic_name: 'C', phone: '98765432101' })).rejects.toThrow(/10-digit/)
  await expect(call(db, f.a, 'request_doctor', { name: 'Dr P', clinic_name: 'C', phone: '12' })).rejects.toThrow(/10-digit/)
  await expect(call(db, 'service', 'srv_portal_submit', f.token, f.payload({ patient_phone: '98765432101' }))).rejects.toThrow(/10-digit/)
})

test('rate limit blocks after the maximum', async () => {
  const hits = []
  for (let i = 0; i < 4; i++) hits.push(await call(f.db, 'service', 'srv_rate_limit', 'k', 3, 60))
  expect(hits).toEqual([true, true, true, false])
})

test('audit log records changes without patient details', async () => {
  const text = JSON.stringify(await as(f.db, f.admin, 'select * from audit_logs'))
  expect(text).toMatch(/account_created/)
  expect(text).not.toMatch(/Test Patient|Headache|9000000001/)
  await expect(as(f.db, f.admin, 'delete from audit_logs')).rejects.toThrow(/permission denied/)
})
