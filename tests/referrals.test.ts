import { beforeAll, expect, test } from 'vitest'
import { as, call } from './db'
import { fixture, type Fx } from './fixture'

let f: Fx
beforeAll(async () => { f = await fixture() }, 60000)
const submit = (over = {}) => call(f.db, 'service', 'srv_portal_submit', f.token, f.payload(over))
const items = (id: string) => as(f.db, f.admin, 'select * from referral_items where referral_id = $1 and is_current order by tariff_amount desc', [id])
const byRef = async (ref: string) => (await as(f.db, f.admin, 'select * from referral_directory where reference = $1', [ref]))[0]
const biz = (by: string) => as(f.db, f.admin, 'select * from business_performance($1, $2, $2)', [by, f.today])

test('portal resolves everything from the token', async () => {
  const c = await call(f.db, 'service', 'srv_portal_context', f.token)
  expect(c).toMatchObject({ doctor_name: 'Dr One', centre_name: 'Test Centre One' })
  expect(c.investigations.map((i: any) => [i.name, i.tariff])).toEqual([['MRI Brain', 6000], ['MRI Knee', 5000]])
  expect(await call(f.db, 'service', 'srv_portal_context', 'nope')).toBeNull()
  await expect(call(f.db, 'service', 'srv_portal_submit', 'nope', f.payload())).rejects.toThrow(/not valid/)
})

test('attribution and tariff survive reassignment and price changes', async () => {
  const p = f.payload({ tariff: 1, executive_id: f.execB })
  const { reference } = await call(f.db, 'service', 'srv_portal_submit', f.token, p)
  expect((await call(f.db, 'service', 'srv_portal_submit', f.token, p)).reference).toBe(reference) // double tap
  let r = await byRef(reference)
  expect(r).toMatchObject({ executive_name: 'Exec A', centre_name: 'Test Centre One', tariff: '6000.00', status: 'received' })
  await as(f.db, f.admin, 'insert into tariffs (investigation_id, centre_id, amount) values ($1, $2, 6500)', [f.brain, f.centre])
  await call(f.db, f.admin, 'assign_doctor', f.doc1, f.execB)
  expect(await byRef(reference)).toMatchObject({ executive_name: 'Exec A', tariff: '6000.00' })
  expect(await byRef((await submit()).reference)).toMatchObject({ executive_name: 'Exec B', tariff: '6500.00' })
  await expect(f.db.query('update referrals set executive_id = $1 where id = $2', [f.execB, r.id])).rejects.toThrow(/attribution/)
  await expect(as(f.db, f.admin, 'update tariffs set amount = 1')).rejects.toThrow(/permission denied/)
  await call(f.db, f.admin, 'assign_doctor', f.doc1, f.execA)
})

test('input is validated on the server', async () => {
  await expect(submit({ patient_name: ' ' })).rejects.toThrow(/name/)
  await expect(submit({ consent: false })).rejects.toThrow(/authorisation/)
  await expect(submit({ items: [] })).rejects.toThrow(/at least one/)
  await expect(submit({ items: [{ investigation_id: f.brain }, { investigation_id: f.brain }] })).rejects.toThrow(/twice/)
  const m = await byRef((await submit({ items: [{ manual_name: 'Rare scan' }] })).reference)
  expect(m.review_reason).toMatch(/not in catalogue/)
  await submit({ patient_name: 'Same Person' })
  expect((await byRef((await submit({ patient_name: 'same  person' })).reference)).review_reason).toMatch(/duplicate/)
})

test('billing, payments and refunds follow the rules and reconcile', async () => {
  const r = await byRef((await submit({ items: [{ investigation_id: f.brain }, { investigation_id: f.knee }] })).reference)
  const [brain, knee] = await items(r.id)
  await call(f.db, f.admin, 'set_billing', brain.id, 6000, 500)
  await call(f.db, f.admin, 'complete_item', brain.id, f.today)
  expect((await byRef(r.reference)).status).toBe('arrived')
  expect((await byRef(r.reference)).net_collected).toBe('0') // completed is not paid
  await call(f.db, f.admin, 'record_payment', brain.id, 'payment', 2000, f.today, null)
  await call(f.db, f.admin, 'record_payment', brain.id, 'payment', 4000, f.today, null)
  await expect(call(f.db, f.admin, 'record_payment', brain.id, 'payment', 1, f.today, null)).rejects.toThrow(/exceeds the billed/)
  await call(f.db, f.admin, 'record_payment', brain.id, 'refund', 1000, f.today, null)
  await expect(call(f.db, f.admin, 'record_payment', brain.id, 'refund', 9000, f.today, null)).rejects.toThrow(/net amount/)
  await call(f.db, f.admin, 'complete_item', knee.id, f.today)
  expect((await byRef(r.reference)).status).toBe('completed')

  const r2 = await byRef((await call(f.db, f.d2, 'doctor_submit_referral', f.payload())).reference)
  const [i2] = await items(r2.id)
  await call(f.db, f.admin, 'record_payment', i2.id, 'payment', 700, f.today, null)
  const [total] = await biz('total')
  expect(total).toMatchObject({ net_collections: '5700.00', collected: '6700.00', refunds: '1000.00', investigations_completed: 2, patients_completed: 1 })
  for (const by of ['executive', 'doctor', 'investigation', 'centre']) {
    const rows = await biz(by)
    for (const k of ['net_collections', 'tariff_value', 'pipeline_value', 'billed', 'investigations', 'investigations_completed'])
      expect(rows.reduce((s, x) => s + Number(x[k]), 0), `${by} ${k}`).toBe(Number(total[k]))
    if (by !== 'investigation') expect(rows.reduce((s, x) => s + x.referrals, 0), by).toBe(total.referrals)
  }
  const ex = await as(f.db, f.admin, 'select sum(net_collections) n, sum(referrals)::int r from executive_performance($1, $1)', [f.today])
  expect(Number(ex[0].n)).toBe(5700)
  expect(ex[0].r).toBe(total.referrals)
  const dp = await as(f.db, f.admin, 'select sum(net_collections) n from doctor_performance($1, $1)', [f.today])
  expect(Number(dp[0].n)).toBe(5700)
  const count = (await f.db.query<any>('select count(*)::int n from referrals')).rows[0].n
  expect(total.referrals).toBe(count) // two investigations still count as one patient
})

test('changing investigation or centre keeps the original', async () => {
  const r = await byRef((await submit({ items: [{ investigation_id: f.knee }] })).reference)
  const [k] = await items(r.id)
  await call(f.db, f.admin, 'record_payment', k.id, 'payment', 100, f.today, null)
  await call(f.db, f.admin, 'change_item_investigation', k.id, f.brain)
  await call(f.db, f.admin, 'change_referral_centre', r.id, f.centre2)
  const n = await byRef(r.reference)
  expect(n).toMatchObject({ investigations: 'MRI Brain', tariff: '7000.00', centre_name: 'Test Centre Two', original_centre_name: 'Test Centre One', net_collected: '100.00' })
  expect((await as(f.db, f.admin, 'select * from referral_items where referral_id = $1', [r.id])).length).toBe(3)
})

test('manual entry uses the tariff in force on its date', async () => {
  const { id } = await call(f.db, f.admin, 'admin_create_referral', f.doc1, '2025-01-10', f.payload())
  expect((await items(id))[0].tariff_amount).toBe('6000.00')
  await expect(call(f.db, f.admin, 'admin_create_referral', f.doc1, '2099-01-01', f.payload())).rejects.toThrow(/future/)
})

test('booking import matches on references, never on name alone', async () => {
  const r = await byRef((await submit({ patient_name: 'Booking Person', patient_phone: '9111111111' })).reference)
  const before = (await biz('total'))[0].referrals
  const rows = [{ booking_reference: 'B1', referral_reference: r.reference, patient_name: 'Booking Person', status: 'arrived' },
    { booking_reference: 'B2', patient_name: 'Booking Person' }, { booking_reference: 'B3', patient_phone: '+91 91111 11111' }, { patient_name: 'x' }]
  const states = (x: any[]) => x.map((y) => y.state)
  expect(states(await call(f.db, f.admin, 'import_bookings', 'b.csv', rows, false))).toEqual(['matched', 'review', 'review', 'error'])
  expect((await byRef(r.reference)).booking_reference).toBeNull()
  await call(f.db, f.admin, 'import_bookings', 'b.csv', rows, true)
  expect(await byRef(r.reference)).toMatchObject({ booking_reference: 'B1', status: 'arrived' })
  await call(f.db, f.admin, 'import_bookings', 'b.csv', rows.slice(0, 1), true) // same file again
  expect((await biz('total'))[0].referrals).toBe(before)
})

test('doctor and tariff imports preview exactly and commit valid rows', async () => {
  const docs = [{ name: 'Dr Import', clinic_name: 'Import Clinic', centre_code: 'c1', executive_code: 'EXE-0001', region: 'West' },
    { name: 'Dr One', clinic_name: 'Dr One Clinic' }, { name: 'Dr Bad', clinic_name: 'x', centre_code: 'zz' }]
  const count = async () => (await f.db.query<any>('select count(*)::int n from doctors')).rows[0].n
  const n = await count()
  const pre = await call(f.db, f.admin, 'import_doctors', docs, false)
  expect(pre.map((x: any) => x.state)).toEqual(['ok', 'error', 'error'])
  expect(await count()).toBe(n)
  expect(await call(f.db, f.admin, 'import_doctors', docs, true)).toEqual(pre)
  expect(await count()).toBe(n + 1)
  const t = [{ investigation_code: 'CTB', investigation_name: 'CT Brain', category: 'CT', centre_code: 'C1', tariff: '2500' },
    { investigation_code: 'MB', investigation_name: 'MRI Brain', category: 'MRI', centre_code: 'C2', tariff: 7000 },
    { investigation_code: 'MB', investigation_name: 'MRI Brain', category: 'MRI', centre_code: 'C2', tariff: 'abc' }]
  expect((await call(f.db, f.admin, 'import_tariffs', t, true)).map((x: any) => x.state)).toEqual(['ok', 'unchanged', 'error'])
})

test('revoked links stop working and are replaced only on request', async () => {
  await call(f.db, f.admin, 'replace_referral_link', f.doc1, false)
  await expect(submit()).rejects.toThrow(/not valid/)
  await f.db.query(`update doctors set speciality = 'Neurology' where id = $1`, [f.doc1])
  expect((await as(f.db, f.admin, 'select link_token from doctor_directory where id = $1', [f.doc1]))[0].link_token).toBeNull()
  await call(f.db, f.admin, 'replace_referral_link', f.doc1, true)
  expect((await as(f.db, f.admin, 'select link_token from doctor_directory where id = $1', [f.doc1]))[0].link_token).not.toBe(f.token)
})

test('the dashboard trend agrees with the reports', async () => {
  const trend = (centre: string | null) => as(f.db, f.admin, 'select * from dashboard_trend($1, $1, $2)', [f.today, centre])
  const [t] = await trend(null), [total] = await biz('total'), people = await as(f.db, f.admin, 'select * from executive_performance($1, $1)', [f.today])
  expect(total.referrals).toBeGreaterThan(0)
  expect(t).toMatchObject({ referrals: total.referrals, investigations_completed: total.investigations_completed, net_collections: total.net_collections })
  expect(t.visits).toBe(people.reduce((s, p) => s + p.visits, 0))
  for (const centre of new Set(people.map((p) => p.centre_id).filter(Boolean))) {
    const [c] = await trend(centre), mine = people.filter((p) => p.centre_id === centre)
    expect(c.referrals).toBe(mine.reduce((s, p) => s + p.referrals, 0))
    expect(Number(c.net_collections)).toBe(mine.reduce((s, p) => s + Number(p.net_collections), 0))
  }
})

test('targets: doctors met and scans, the same for the executive and the Admin', async () => {
  await as(f.db, f.admin, 'update executives set daily_visit_target = 15, monthly_scan_target = 100 where id = $1', [f.execA])
  const before = await call(f.db, f.a, 'my_targets')
  await f.db.query(`insert into visits (executive_id, doctor_id, checked_in_at, checked_out_at, outcome) select $1, $2, now(), now(), o::visit_outcome from unnest(array['met_doctor', 'met_doctor', 'met_staff', 'unavailable', 'telephone']) o`, [f.execA, f.doc1])
  const mine = await call(f.db, f.a, 'my_targets'), [p] = await as(f.db, f.admin, 'select * from executive_performance($1, $1, $2)', [f.today, f.execA])
  expect(mine.day).toEqual({ target: 15, done: before.day.done + 2 })
  expect(mine.scans.target).toBe(100)
  expect(mine.scans.done).toBe(p.investigations_completed)
  expect(mine.scans.done).toBeGreaterThan(0)
  expect(await call(f.db, f.admin, 'executive_targets', f.execA)).toEqual(mine)
  expect((await call(f.db, f.b, 'my_targets')).day.target).toBe(8) // the organisation default
  for (const who of [f.d1, f.admin]) await expect(call(f.db, who, 'my_targets')).rejects.toThrow()
  await expect(call(f.db, f.a, 'executive_targets', f.execB)).rejects.toThrow()
})

test('an executive sees their own patients and revenue, and nobody else can', async () => {
  await call(f.db, f.admin, 'replace_referral_link', f.doc1, true)
  f.token = (await as(f.db, f.admin, 'select token from doctor_referral_links where doctor_id = $1 and revoked_at is null', [f.doc1]))[0].token
  const before = await call(f.db, f.a, 'my_referrals', f.today, f.today), { reference } = await submit({ patient_name: 'Asha Rao', items: [{ investigation_id: f.brain }, { investigation_id: f.knee }] })
  const mine = () => call(f.db, f.a, 'my_referrals', f.today, f.today).then((l: any[]) => l.find((r) => r.patient === 'Asha Rao')), r = await byRef(reference)
  expect(await mine()).toMatchObject({ doctor: 'Dr One', investigations: 'MRI Brain, MRI Knee', status: 'received', revenue: 0, expected: Number(r.tariff) })
  for (const i of await items(r.id)) { await call(f.db, f.admin, 'complete_item', i.id, f.today); await call(f.db, f.admin, 'set_billing', i.id, 5000, 0); await call(f.db, f.admin, 'record_payment', i.id, 'payment', 5000, f.today, null) }
  await call(f.db, f.admin, 'record_payment', (await items(r.id))[0].id, 'refund', 1000, f.today, null)
  expect(await mine()).toMatchObject({ status: 'completed', revenue: 9000, expected: 0 }); expect(Number((await byRef(reference)).net_collected)).toBe(9000)
  const list = await call(f.db, f.a, 'my_referrals', f.today, f.today); expect(list).toHaveLength(before.length + 1)
  expect(JSON.stringify(list)).not.toMatch(/phone|9000000001|indication|Headache|instructions/)
  expect((await call(f.db, f.b, 'my_referrals', f.today, f.today)).some((x: any) => x.patient === 'Asha Rao')).toBe(false)
  for (const who of [f.d1, f.admin]) await expect(call(f.db, who, 'my_referrals', f.today, f.today)).rejects.toThrow(/Not authorised/)
  await expect(call(f.db, f.a, 'my_referrals', '2020-01-01', f.today)).rejects.toThrow(/one year/)
})
