import { beforeAll, expect, test } from 'vitest'
import { addDays } from '../src/lib/format'
import { freeSlot, mins, overlaps, reorder, suggest, type Config, type Doctor, type Options, type Visit } from '../src/planner/plan'
import { as, call } from './db'
import { fixture, type Fx } from './fixture'

let f: Fx, doc3: string, day: (n: number) => string
beforeAll(async () => {
  f = await fixture(); day = (n) => addDays(f.today, n)
  doc3 = await call(f.db, f.admin, 'save_doctor', { name: 'Dr Three', clinic_name: 'Three Clinic', latitude: 18.531, longitude: 73.861, centre_id: f.centre, executive_id: f.execA })
}, 60000)
const save = (who: any, p: object) => call(f.db, who, 'save_planned_visit', p)
const plan = async (who: any = f.a, exec: string | null = null) => call(f.db, who, 'visit_planner', exec, day(-3), day(10))
const move = (who: any, ...m: object[]) => call(f.db, who, 'move_planned_visits', JSON.stringify(m))

test('the Admin and the executive share one schedule', async () => {
  const a = await save(f.a, { doctor_id: f.doc1, date: day(1), time: '09:00', duration: 30, purpose: 'Share tariff', priority: 1, remarks: 'Bring list' })
  const b = await save(f.admin, { executive_id: f.execA, doctor_id: doc3, date: day(1), time: '10:00' })
  await save(f.admin, { executive_id: f.execA, category: 'camp', place_name: 'Sector 9 camp', area: 'Vashi', date: day(2), time: '15:00', duration: 120 })
  const mine = await plan(), theirs = await plan(f.admin, f.execA)
  expect(mine).toEqual(theirs)
  expect(mine.visits.map((v: any) => [v.name, v.time, v.by_admin, v.state])).toEqual([['Dr One', '09:00', false, 'scheduled'], ['Dr Three', '10:00', true, 'scheduled'], ['Sector 9 camp', '15:00', true, 'scheduled']])
  expect(mine.visits[0]).toMatchObject({ id: a.id, purpose: 'Share tariff', priority: 1, remarks: 'Bring list', duration: 30 })
  await save(f.admin, { id: b.id, doctor_id: doc3, date: day(1), time: '10:30', duration: 20 })
  expect((await plan()).visits[1]).toMatchObject({ time: '10:30', duration: 20, moved_from: null })
})

test('nobody can see or change another schedule', async () => {
  const id = (await plan()).visits[0].id
  for (const run of [() => plan(f.b, f.execA), () => call(f.db, f.b, 'planner_options', f.execA), () => call(f.db, f.b, 'doctor_brief', f.execA, f.doc1), () => move(f.b, { id, date: day(2), time: '09:00' }), () => call(f.db, f.b, 'remove_planned_visit', id),
    () => save(f.b, { id, doctor_id: f.doc1, date: day(2), time: '09:00' }), () => save(f.b, { executive_id: f.execA, doctor_id: f.doc1, date: day(4), time: '09:00' }), () => call(f.db, f.b, 'complete_place_visit', id), () => plan(f.d1), () => call(f.db, f.d1, 'planner_options', null)]) await expect(run()).rejects.toThrow(/Not authorised/)
  expect((await plan(f.b)).visits).toEqual([])
  await expect(save(f.b, { doctor_id: f.doc1, date: day(4), time: '09:00' })).rejects.toThrow(/not assigned/)
  expect(JSON.stringify([await plan(), await call(f.db, f.a, 'planner_options', null), await call(f.db, f.a, 'doctor_brief', null, f.doc1)])).not.toMatch(/patient|indication|tariff_|amount|billed|collect/i)
})

test('a taken time is refused and a free one offered', async () => {
  expect(await save(f.a, { category: 'other', place_name: 'Office', date: day(1), time: '09:15' })).toEqual({ clash: 'Dr One at 09:00 AM', free: '09:30' })
  const camp = (await plan()).visits[2]
  expect(await move(f.a, { id: camp.id, date: day(1), time: '09:00' })).toEqual({ clash: 'Dr One at 09:00 AM', free: '10:50' })
  expect((await plan()).visits[2].date).toBe(day(2))
  await expect(save(f.a, { doctor_id: f.doc1, date: day(1), time: '16:00' })).rejects.toThrow(/already planned/)
  await expect(save(f.a, { doctor_id: f.doc1, date: day(-1), time: '16:00' })).rejects.toThrow(/today or a later/)
  await expect(save(f.a, { category: 'camp', place_name: 'Late', date: day(3), time: '23:50' })).rejects.toThrow(/same_day/)
})

test('moving, swapping and undoing', async () => {
  const [one, three] = (await plan()).visits
  await move(f.a, { id: one.id, date: day(3), time: '09:00' })
  expect((await plan()).visits.at(-1)).toMatchObject({ id: one.id, date: day(3), time: '09:00', state: 'rescheduled', moved_from: day(1) })
  await move(f.a, { id: one.id, date: day(1), time: '09:00' })
  expect((await plan()).visits[0]).toMatchObject({ id: one.id, state: 'scheduled', moved_from: null })
  await move(f.a, { id: one.id, date: day(1), time: '10:30' }, { id: three.id, date: day(1), time: '09:00' })
  expect((await plan()).visits.slice(0, 2).map((v: any) => v.name)).toEqual(['Dr Three', 'Dr One'])
  await expect(move(f.a, { id: one.id, date: day(1), time: '09:10' }, { id: three.id, date: day(1), time: '09:00' })).rejects.toThrow(/overlap/)
  expect((await plan()).visits[1].time).toBe('10:30') // nothing was saved
})

test('visit states follow the recorded work', async () => {
  const at = async (id: string) => (await plan()).visits.find((v: any) => v.id === id)
  await call(f.db, f.a, 'start_day', null, null, null)
  const { id } = await save(f.a, { doctor_id: f.doc1, date: day(0), time: '09:00' })
  expect((await at(id)).state).toBe('en_route')
  await call(f.db, f.a, 'check_in', f.loc1, null, null, null, 'No GPS')
  expect((await at(id)).state).toBe('in_progress')
  await expect(move(f.a, { id, date: day(5), time: '09:00' })).rejects.toThrow(/in progress/)
  await call(f.db, f.a, 'start_meeting'); await call(f.db, f.a, 'end_meeting')
  const q = (await call(f.db, f.a, 'executive_home')).questions
  await call(f.db, f.a, 'check_out', { outcome: 'met_doctor', notes: 'Wants PET-CT rates', answers: { [q[0].id]: [q[0].options[0]] }, follow_up_date: day(2), next_action: 'Share revised tariff' })
  expect(await at(id)).toMatchObject({ state: 'completed', outcome: 'met_doctor' })
  expect((await call(f.db, f.a, 'executive_home')).plan[0]).toMatchObject({ done: true, time: '09:00' })
  for (const who of [f.a, f.admin]) { await expect(move(who, { id, date: day(5), time: '09:00' })).rejects.toThrow(/completed/); await expect(call(f.db, who, 'remove_planned_visit', id)).rejects.toThrow(/completed/) }
  expect(await call(f.db, f.a, 'doctor_brief', null, f.doc1)).toMatchObject({ last: { notes: 'Wants PET-CT rates' }, commitments: [{ note: 'Share revised tariff', due_date: day(2), closed_on: null }] })
  expect((await plan()).visits.find((v: any) => v.name === 'Dr One' && v.date > day(0))).toMatchObject({ last_visit: f.today, pending: 'Share revised tariff' })

  // A place is marked as done on its day. A missed visit stays until it is rescheduled.
  const camp = (await plan()).visits.find((v: any) => v.category === 'camp')
  await expect(call(f.db, f.a, 'complete_place_visit', camp.id)).rejects.toThrow(/planned for today/)
  await f.db.query('update visit_plans set plan_date = plan_date - 3 where id = $1', [camp.id])
  expect(await at(camp.id)).toMatchObject({ state: 'missed' }); expect((await plan()).missed_since).toEqual({ count: 1, from: day(-1) })
  await expect(call(f.db, f.a, 'remove_planned_visit', camp.id)).rejects.toThrow(/Reschedule/)
  await move(f.a, { id: camp.id, date: day(4), time: '15:00' }); await move(f.a, { id: camp.id, date: day(-1), time: '15:00' }) // undo
  expect((await at(camp.id)).state).toBe('missed')
  await move(f.a, { id: camp.id, date: day(0), time: '15:00' }); await call(f.db, f.a, 'complete_place_visit', camp.id)
  expect((await at(camp.id)).state).toBe('completed')
})

test('accepted suggestions are saved together or not at all', async () => {
  const v = (doctor_id: string, d: number, time: string) => ({ category: 'doctor', doctor_id, date: day(d), time, duration: 30 }), n = (await plan()).visits.length
  await expect(call(f.db, f.a, 'save_planned_visits', null, JSON.stringify([v(f.doc1, 6, '11:00'), v(doc3, 6, '11:10')]))).rejects.toThrow(/already taken/)
  expect((await plan()).visits).toHaveLength(n)
  expect(await call(f.db, f.a, 'save_planned_visits', null, JSON.stringify([v(f.doc1, 6, '11:00'), v(doc3, 6, '12:00')]))).toBe(2)
})

test('the earlier version of the app can still read and add plans', async () => {
  await as(f.db, f.admin, 'insert into visit_plans (executive_id, doctor_id, plan_date, note, sort) values ($1, $2, $3, null, 1)', [f.execB, f.doc2, day(0)])
  expect((await call(f.db, f.b, 'executive_plan', day(0)))[0]).toMatchObject({ doctor: 'Dr Two', done: false, time: null })
  expect((await plan(f.b)).visits[0]).toMatchObject({ time: null, state: 'scheduled' })
})

// ---------------------------------------------------------------- pure planning rules
const V = (id: string, time: string | null, duration = 30, state = 'scheduled') => ({ id, time, duration, state, date: '2030-01-07' }) as Visit
test('reordering a day keeps its start times', () => {
  const d = [V('a', '09:00'), V('b', '10:00'), V('c', '14:00')], t = (m: any) => Object.fromEntries(m.map((x: any) => [x.id, x.time]))
  expect(t(reorder(d, 'c', 'a', 540))).toEqual({ c: '09:00', a: '10:00', b: '14:00' })
  expect(t(reorder(d, 'a', null, 540))).toEqual({ b: '09:00', c: '10:00', a: '14:00' })
  expect(reorder(d, 'a', 'b', 540)).toEqual([])
  expect(t(reorder([V('a', '09:00', 30), V('b', '09:30', 90)], 'b', 'a', 540))).toEqual({ b: '09:00', a: '10:30' })
  expect(t(reorder([V('x', '09:00', 30, 'completed'), V('a', '09:30'), V('b', '10:00', 60)], 'b', 'a', 540))).toEqual({ b: '09:30', a: '10:30' })
  expect(freeSlot([V('a', '09:00', 60)], 540, 30, 540, 1080)).toBe(600)
})

const D = (id: string, p: Partial<Doctor> = {}): Doctor => ({ id, name: id, speciality: null, phone: null, clinic: null, address: null, area: 'Vashi', latitude: 19.07, longitude: 73, priority: 2, group: 'B', visits_per_month: 4, assigned_on: '2029-01-01', last_visit: '2029-12-01', follow_up_due: null, declining: false, ...p })
const C: Config = { from: '2030-01-04', days: 7, start: '09:30', end: '18:30', lunch: '13:00', lunchMin: 45, max: 4, minutes: 30, buffer: 20, area: '', noSunday: true, skip: ['2030-01-08'] }, now = { day: '2030-01-04', mins: 480 }, week = [1, 2, 3, 4, 5, 6]
const O = (doctors: Doctor[], booked: any[] = []): Options => ({ areas: [], places: [], booked, doctors })
test('suggestions respect the settings and what is already planned', () => {
  const doctors = Array.from({ length: 14 }, (_, i) => D('d' + String(i).padStart(2, '0'))), booked = [{ id: 'p', doctor_id: 'd00', date: '2030-01-04', time: '10:00', duration: 60, latitude: 19.07, longitude: 73, area: 'Vashi' }], r = suggest(C, O(doctors, booked), week, 0, now)
  expect(r.length).toBeGreaterThan(8)
  expect(r.some((x) => x.date === '2030-01-06' || x.date === '2030-01-08' || x.doctor.id === 'd00' && x.date < '2030-01-08')).toBe(false)
  for (const d of new Set(r.map((x) => x.date))) {
    const day = r.filter((x) => x.date === d), all = [...day, ...booked.filter((b) => b.date === d)]; expect(all.length).toBeLessThanOrEqual(4)
    for (const x of day) { expect(overlaps(mins(x.time), 30, [...all.filter((y) => y !== x), { time: '13:00', duration: 45 }])).toBe(false); expect(mins(x.time)).toBeGreaterThanOrEqual(570); expect(mins(x.time) + 30).toBeLessThanOrEqual(1110) }
  }
  expect(suggest(C, O(doctors, booked), week, 1, now)).not.toEqual(r)
})
test('suggestions put the most pressing doctors first and keep a day in one area', () => {
  const far = { latitude: 19.35, longitude: 73.2, area: 'Far' }, r = suggest({ ...C, max: 3 }, O([D('fine', { last_visit: '2030-01-03' }), D('late', { last_visit: '2029-12-20' }), D('promise', { last_visit: '2030-01-02', follow_up_due: '2030-01-03' }), D('new', { last_visit: null }), D('far1', { ...far, last_visit: null }), D('fall', { last_visit: '2029-12-27', declining: true })]), week, 0, now)
  const first = r.filter((x) => x.date === '2030-01-04').map((x) => x.doctor.id)
  expect(first).toContain('promise'); expect(first).not.toContain('far1'); expect(first).not.toContain('fine')
  expect(r.find((x) => x.doctor.id === 'promise')).toMatchObject({ purpose: 'Follow-up on commitment', reasons: ['Pending commitment'] })
  expect(r.map((x) => x.doctor.id)).toEqual(expect.arrayContaining(['far1', 'new', 'fall', 'late']))
  expect(suggest({ ...C, area: 'Far' }, O([D('a'), D('b', far)]), week, 0, now).every((x) => x.doctor.id === 'b')).toBe(true)
})
