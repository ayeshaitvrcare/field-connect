import { beforeAll, expect, test } from 'vitest'
import { as, call } from './db'
import { fixture, type Fx } from './fixture'

let f: Fx, q: any[]
beforeAll(async () => { f = await fixture() }, 60000)
const point = (lat: number, minsAgo: number, accuracy = 10, lng = 73.86) =>
  ({ lat, lng, accuracy, at: new Date(Date.now() - minsAgo * 60000).toISOString() })
const home = () => call(f.db, f.a, 'executive_home')

test('a full working day', async () => {
  await expect(call(f.db, f.a, 'check_in', f.loc1, 18.53, 73.86, 10, null)).rejects.toThrow(/Start your day/)
  const s = await call(f.db, f.a, 'start_day', null, null, null)
  await expect(call(f.db, f.a, 'start_day', null, null, null)).rejects.toThrow(/already started/)
  await f.db.query(`update work_sessions set started_at = now() - interval '3 hours' where id = $1`, [s])

  // 18.51 -> 18.52 -> 18.53 is about 2 x 1112 m. The rest must be ignored.
  await call(f.db, f.a, 'record_locations', [point(18.51, 60), point(18.51005, 58), point(18.515, 57, 900),
    point(18.52, 50), point(19.9, 49), point(18.52, 50), point(18.53, 40)])
  let h = await home()
  expect(h.session.distance_m).toBeGreaterThan(2200)
  expect(h.session.distance_m).toBeLessThan(2250)
  expect(h.session.status).toBe('arrived')
  expect(h.session.visits).toBe(0) // arriving is not a visit
  const n = (await f.db.query<any>('select count(*)::int n from gps_points')).rows[0].n
  expect(n).toBe(3)

  await expect(call(f.db, f.a, 'check_in', f.loc2, 18.55, 73.86, 10, null)).rejects.toThrow(/not assigned/)
  await expect(call(f.db, f.a, 'check_in', f.loc1, 18.54, 73.86, 10, null)).rejects.toThrow(/REASON_REQUIRED/)
  await call(f.db, f.a, 'check_in', f.loc1, 18.53, 73.86, 10, null)
  h = await home(); q = h.questions
  expect(h.visit.gps_verified).toBe(true)
  expect(h.session.status).toBe('waiting')
  await expect(call(f.db, f.a, 'end_day', null, null, null)).rejects.toThrow(/current visit/)
  await expect(call(f.db, f.a, 'check_out', { outcome: 'met_doctor' })).rejects.toThrow(/Record the meeting/)
  await call(f.db, f.a, 'start_meeting')
  expect((await home()).session.status).toBe('in_meeting')
  await expect(call(f.db, f.a, 'check_out', { outcome: 'met_doctor' })).rejects.toThrow(/End the meeting/)
  await call(f.db, f.a, 'end_meeting')
  await expect(call(f.db, f.a, 'check_out', { outcome: 'met_doctor' })).rejects.toThrow(/Please answer/)
  await expect(call(f.db, f.a, 'check_out', { outcome: 'met_doctor', answers: { [q[0].id]: ['Made up'] } })).rejects.toThrow(/Invalid answer/)
  await call(f.db, f.a, 'check_out', { outcome: 'met_doctor', answers: { [q[0].id]: [q[0].options[0]] }, follow_up_date: f.today, next_action: 'Send brochure' })

  await call(f.db, f.a, 'log_phone_call', f.doc1, { answers: { [q[0].id]: [q[0].options[1]] } })
  await call(f.db, f.a, 'check_in', f.loc1, null, null, null, 'GPS not working')
  await call(f.db, f.a, 'check_out', { outcome: 'unavailable' })

  const sum = await call(f.db, f.a, 'end_day', 18.56, 73.86, 10)
  expect(sum).toMatchObject({ visits: 2, met: 1, unique_doctors: 1, unsuccessful: 1, calls: 1, follow_ups: 1, return_method: 'estimated', status: 'day_completed' })
  expect(sum.return_distance_m).toBeGreaterThan(5000)
  expect(sum.distance_m).toBeGreaterThan(5000) // includes the final leg, never the return
  await expect(call(f.db, f.a, 'record_locations', [point(18.6, 0)])).rejects.toThrow(/Start your day/)
})

test('the Admin sees the recorded activity', async () => {
  const [r] = await as(f.db, f.admin, 'select * from executive_performance($1, $1, $2)', [f.today, f.execA])
  expect(r).toMatchObject({ visits: 2, met: 1, calls: 1, unsuccessful: 1, unique_doctors: 1, on_duty: false, last_doctor: 'Dr One' })
  const [d] = await as(f.db, f.admin, 'select * from doctor_performance($1, $1, $2)', [f.today, f.execA])
  expect(d).toMatchObject({ visits: 2, met: 1, is_assigned: true })
  const v = await as(f.db, f.admin, 'select * from visit_directory where outcome = $1', ['met_doctor'])
  expect(v[0].answers[0].a).toEqual([q[0].options[0]])
  expect(await call(f.db, f.admin, 'work_days', f.today, f.today)).toHaveLength(1)
})

test('live map hides home and off-duty people', async () => {
  expect(await call(f.db, f.admin, 'live_executives')).toEqual([])
  const s = await call(f.db, f.a, 'start_day', 18.6001, 73.9, 10)
  const [l] = await call(f.db, f.admin, 'live_executives')
  expect(l).toMatchObject({ near_home: true, latitude: null, longitude: null, location_unavailable: false })
  expect((await call(f.db, f.admin, 'session_route', s)).points).toEqual([])
  expect((await call(f.db, f.a, 'executive_home')).session.start_place).toBe('Home')
  await f.db.query(`update executive_latest_location set recorded_at = now() - interval '1 hour'`)
  expect((await call(f.db, f.admin, 'live_executives'))[0].location_unavailable).toBe(true)
})

test('a forgotten day is closed at its last activity', async () => {
  await f.db.query(`update work_sessions set work_date = work_date - 1, started_at = now() - interval '30 hours' where ended_at is null`)
  await f.db.query(`update executive_latest_location set recorded_at = now() - interval '25 hours'`)
  await call(f.db, f.a, 'executive_home')
  const [s] = (await f.db.query<any>('select *, extract(epoch from now() - ended_at) / 3600 h from work_sessions where auto_closed')).rows
  expect(Math.round(Number(s.h))).toBe(25)
})

test('new doctor requests need approval', async () => {
  await call(f.db, f.a, 'request_doctor', { name: 'Dr New', clinic_name: 'New Clinic', latitude: 18.5, longitude: 73.8 })
  const [r] = await as(f.db, f.admin, `select id from doctor_requests where status = 'pending'`)
  expect(await call(f.db, f.a, 'executive_doctors')).toHaveLength(1)
  await call(f.db, f.admin, 'review_doctor_request', r.id, true, f.centre, null)
  const list = await call(f.db, f.a, 'executive_doctors')
  expect(list.map((d: any) => d.name)).toEqual(['Dr New', 'Dr One'])
  expect(list[0].link_token).toHaveLength(64)
})

test('retention removes old locations only', async () => {
  await f.db.query(`update gps_points set recorded_at = recorded_at - interval '200 days' where latitude < 18.515`)
  const r = await call(f.db, 'service', 'srv_apply_retention')
  expect(r.gps_points_deleted).toBe(1)
  expect(r.patients_anonymised).toBe(0)
})

test('a follow-up is done only after meeting the doctor again', async () => {
  const open = async () => (await home()).follow_ups
  const yes = { answers: { [q[0].id]: [q[0].options[0]] } }
  const visit = async (outcome: string, extra = {}) => {
    await call(f.db, f.a, 'check_in', f.loc1, null, null, null, 'No GPS')
    if (outcome === 'met_doctor') { await call(f.db, f.a, 'start_meeting'); await call(f.db, f.a, 'end_meeting') }
    await call(f.db, f.a, 'check_out', { outcome, ...(outcome === 'unavailable' ? {} : yes), ...extra })
  }
  await call(f.db, f.a, 'start_day', null, null, null)
  await f.db.query('delete from follow_ups')
  await visit('met_doctor', { follow_up_date: f.today })
  const [first] = await open()
  const tryDone = () => call(f.db, f.a, 'complete_follow_up', first.id)
  await expect(tryDone()).rejects.toThrow(/have not met/) // the visit that set it does not count
  await visit('unavailable'); await expect(tryDone()).rejects.toThrow(/have not met/)
  await visit('met_staff'); await expect(tryDone()).rejects.toThrow(/have not met/)
  await call(f.db, f.a, 'log_phone_call', f.doc1, yes); await expect(tryDone()).rejects.toThrow(/have not met/)
  expect(await open()).toHaveLength(1)

  // Meeting the doctor completes what is due, but not a later follow-up.
  await f.db.query(`insert into follow_ups (visit_id, doctor_id, executive_id, due_date) select visit_id, doctor_id, executive_id, due_date + 9 from follow_ups`)
  await visit('met_doctor', { follow_up_date: f.today })
  const left = await open()
  expect(left).toHaveLength(2)
  expect(left.map((x: any) => x.id)).not.toContain(first.id)
  await call(f.db, f.a, 'complete_follow_up', left[1].id) // met early, so it may be closed by hand
  expect(await open()).toHaveLength(1)
})
