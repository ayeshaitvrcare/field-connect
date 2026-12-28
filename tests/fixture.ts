// A small fictional organisation, created through the same paths the app uses.
import { randomUUID } from 'node:crypto'
import { account, as, call, createDb } from './db'

export async function fixture() {
  const db = await createDb()
  const admin = await account(db, 'admin', 'owner', null)
  const one = async (sql: string, p: unknown[] = []) => (await as(db, admin, sql, p))[0]?.id as string
  const region = await one(`insert into regions (name) values ('West') returning id`)
  const territory = await one(`insert into territories (region_id, name) values ($1, 'Pune') returning id`, [region])
  const centre = await one(`insert into centres (code, name, territory_id, latitude, longitude) values ('C1', 'Test Centre One', $1, 18.52, 73.85) returning id`, [territory])
  const centre2 = await one(`insert into centres (code, name) values ('C2', 'Test Centre Two') returning id`)
  const cat = await one(`insert into investigation_categories (name) values ('MRI') returning id`)
  const brain = await one(`insert into investigations (code, name, category_id) values ('MB', 'MRI Brain', $1) returning id`, [cat])
  const knee = await one(`insert into investigations (code, name, category_id) values ('MK', 'MRI Knee', $1) returning id`, [cat])
  for (const [inv, c, amt] of [[brain, centre, 6000], [knee, centre, 5000], [brain, centre2, 7000]])
    await as(db, admin, `insert into tariffs (investigation_id, centre_id, amount, effective_from) values ($1, $2, $3, '2024-01-01')`, [inv, c, amt])
  const execA = await one(`insert into executives (full_name, centre_id) values ('Exec A', $1) returning id`, [centre])
  const execB = await one(`insert into executives (full_name, centre_id) values ('Exec B', $1) returning id`, [centre])
  await as(db, admin, `insert into executive_start_locations (executive_id, kind, label, latitude, longitude) values ($1, 'home', 'Home', 18.60, 73.90)`, [execA])
  const doc = (name: string, lat: number, exec: string) => call(db, admin, 'save_doctor',
    { name, clinic_name: name + ' Clinic', latitude: lat, longitude: 73.86, centre_id: centre, executive_id: exec })
  const doc1 = await doc('Dr One', 18.53, execA), doc2 = await doc('Dr Two', 18.55, execB)
  const a = await account(db, 'executive', 'exec.a', execA), b = await account(db, 'executive', 'exec.b', execB)
  const d1 = await account(db, 'doctor', 'dr.one', doc1), d2 = await account(db, 'doctor', 'dr.two', doc2)
  const token = (await as(db, admin, 'select token from doctor_referral_links where doctor_id = $1', [doc1]))[0].token as string
  const loc1 = (await as(db, admin, 'select id from doctor_locations where doctor_id = $1', [doc1]))[0].id as string
  const loc2 = (await as(db, admin, 'select id from doctor_locations where doctor_id = $1', [doc2]))[0].id as string
  const payload = (over = {}) => ({ submission_key: randomUUID(), patient_name: 'Test Patient ' + randomUUID().slice(0, 6),
    patient_phone: '9000000001', indication: 'Headache', consent: true, items: [{ investigation_id: brain }], ...over })
  const today = (await db.query<any>('select app.today()::text d')).rows[0].d as string
  return { db, admin, a, b, d1, d2, region, centre, centre2, cat, brain, knee, execA, execB, doc1, doc2, loc1, loc2, token, payload, today }
}
export type Fx = Awaited<ReturnType<typeof fixture>>
