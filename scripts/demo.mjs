// Fictional records for demonstrations. Never runs by itself.
//   npm run demo:add     adds 5 executives, 13 doctors and a month of activity
//   npm run demo:more    adds the last 10 of those doctors to demo data that has only the first 3
//   npm run demo:today   fills today with activity and keeps the team on duty until midnight. Nothing needs to stay running
//   npm run demo:live    puts the demo team on duty today and keeps them moving until Ctrl+C
//                        (npm run demo:live -- priya leaves Priya free, to sign in as her on a phone)
//   npm run demo:remove  removes exactly what was added, and anything attached to it
import { randomInt, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'
import { need } from './env.mjs'

const mode = process.argv[2], url = new URL(need('SUPABASE_DB_URL'))
const db = new pg.Client({ connectionString: url.href, ssl: url.hostname === 'localhost' ? false : { rejectUnauthorized: false } })
const auth = createClient(need('VITE_SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false } }).auth.admin
const all = async (s, a) => (await db.query(s, a)).rows, one = async (s, a) => (await all(s, a))[0]
const { routes } = JSON.parse(readFileSync(new URL('./demo-routes.json', import.meta.url)))

// A fixed sequence, so every run tells the same story.
let seed = 7
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = (a) => a[int(0, a.length - 1)]
const MIN = 60000, DAY = 86400000
const istDate = (t) => new Date(+t + 330 * MIN).toISOString().slice(0, 10), istAt = (d, h, m = 0) => new Date(Date.parse(d + 'T00:00:00Z') + (h * 60 + m - 330) * MIN)
const today = istDate(Date.now()), dayBefore = (n) => istDate(Date.now() - n * DAY)
const metres = (a, b) => { const r = Math.PI / 180, x = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)) }

// Phone numbers start with 5, which no Indian mobile uses, so nobody real can be called.
const EXECUTIVES = [['Rohan Patil', 'rohan', 'Vashi', 0, 'Sector 11, Koparkhairane'], ['Sneha Kulkarni', 'sneha', 'Nerul', 0, 'Sector 20, Nerul'], ['Amit Sawant', 'amit', 'Kharghar', 1, 'Sector 10, New Panvel'], ['Priya Naik', 'priya', 'Airoli', 0, 'Sector 8, Airoli'], ['Imran Qureshi', 'imran', 'Belapur', 1, 'Sector 15, CBD Belapur']]
const DOCTORS = [['Dr. Meera Joshi', 'meera', 'MBBS, DM', 'Neurology', 'Joshi Neuro Clinic', 'Sector 17, Vashi', 'Vashi', 0], ['Dr. Sanjay Deshmukh', 'sanjay', 'MBBS, MS', 'Orthopaedics', 'Deshmukh Bone and Joint Clinic', 'Sector 42, Seawoods', 'Nerul', 0], ['Dr. Anita Rane', 'anita', 'MBBS, DM', 'Oncology', 'Rane Cancer Care', 'Sector 12, Kharghar', 'Kharghar', 1]]
const TERRITORIES = ['Vashi', 'Nerul', 'Belapur', 'Kharghar', 'Airoli'], CENTRES = [['Vashi', [19.065, 73.001], 'Sector 30, Vashi'], ['Kharghar', [19.033, 73.064], 'Sector 7, Kharghar']]
const TESTS = [['MRI Brain', 'MRI', 6500], ['MRI Spine', 'MRI', 7000], ['MRI Knee', 'MRI', 5500], ['CT Brain', 'CT Scan', 2800], ['HRCT Chest', 'CT Scan', 4200], ['FDG PET-CT', 'PET-CT', 14500], ['Ultrasound Abdomen', 'Ultrasound', 1400]]
const CASES = [[['Recurring headache', [0]], ['Dizziness and imbalance', [0, 3]], ['Radiating neck pain', [1]]], [['Knee pain after a fall', [2]], ['Chronic lower back pain', [1]], ['Shoulder and spine stiffness', [1]]], [['Staging before treatment', [5]], ['Follow-up after treatment', [5, 4]], ['Abdominal swelling', [6]]]]
// Two for each executive, in the same order: name, qualification, speciality, clinic, address, territory, centre, referrals in the month, cases.
const MORE_TESTS = [['CT Coronary Angiography', 'CT Scan', 8500], ['CT Abdomen', 'CT Scan', 4800], ['Ultrasound Pelvis', 'Ultrasound', 1500], ['Mammography', 'Mammography', 2200], ['Digital X-Ray Chest', 'X-Ray', 450], ['Thyroid Profile', 'Blood Tests', 550]]
const MORE = [
  ['Dr. Rajesh Kulkarni', 'MBBS, MD, DM', 'Cardiology', 'Kulkarni Heart Clinic', 'Sector 2, Koparkhairane', 'Koparkhairane', 0, 11, [['Chest pain on exertion', [7]], ['Breathlessness', [4, 11]]]],
  ['Dr. Shalini Nair', 'MBBS, MS', 'Gynaecology', 'Nair Women\'s Clinic', 'Sector 5, Sanpada', 'Sanpada', 0, 10, [['Pelvic pain', [9]], ['Breast screening', [10]], ['Irregular cycles', [9, 12]]]],
  ['Dr. Farhan Siddiqui', 'MBBS, MD', 'General Medicine', 'Siddiqui Family Clinic', 'Sector 24, Juinagar', 'Juinagar', 0, 9, [['Tiredness and weight gain', [12]], ['Persistent cough', [11]], ['Stomach pain', [6]]]],
  ['Dr. Neha Agarwal', 'MBBS, MD', 'Endocrinology', 'Agarwal Diabetes and Thyroid Centre', 'Sector 6, Nerul', 'Nerul', 0, 8, [['Thyroid swelling', [12]], ['Thyroid review', [12]]]],
  ['Dr. Vivek Bhagat', 'MBBS, MD', 'Pulmonology', 'Bhagat Chest Clinic', 'Sector 18, Kamothe', 'Kamothe', 1, 8, [['Long-standing cough', [4]], ['Chest infection', [11]]]],
  ['Dr. Sunil Mhatre', 'MBBS, MS', 'Orthopaedics', 'Mhatre Orthopaedic Centre', 'Old Panvel', 'Panvel', 1, 7, [['Sports injury of the knee', [2]], ['Slipped disc', [1]]]],
  ['Dr. Kavya Reddy', 'MBBS, MD, DM', 'Gastroenterology', 'Reddy Digestive Care', 'Sector 9, Ghansoli', 'Ghansoli', 0, 6, [['Recurring acidity and pain', [6]], ['Abdominal mass', [8]]]],
  ['Dr. Arvind Menon', 'MBBS, MS', 'Urology', 'Menon Kidney and Stone Clinic', 'Sector 19, Airoli', 'Airoli', 0, 5, [['Suspected kidney stone', [6, 8]], ['Flank pain', [8]]]],
  ['Dr. Pallavi Sathe', 'MBBS, DNB', 'Paediatrics', 'Sathe Child Clinic', 'Sector 11, CBD Belapur', 'Belapur', 1, 4, [['Fever and cough', [11]], ['Stomach pain', [6]]]],
  ['Dr. Thomas Varghese', 'MBBS, MS', 'ENT', 'Varghese ENT Clinic', 'Sector 19, Ulwe', 'Ulwe', 1, 2, [['Hearing loss on one side', [0]]]]]
const FIRST = ['Aarti', 'Bharat', 'Chitra', 'Dilip', 'Ekta', 'Faisal', 'Gauri', 'Hemant', 'Irfan', 'Juhi', 'Kishor', 'Leena', 'Manoj', 'Namrata', 'Omkar', 'Pradnya', 'Rohit', 'Savita', 'Tushar', 'Vaishali'], LAST = ['Naik', 'Pillai', 'Patel', 'Shinde', 'Khan', 'Dsouza', 'Sharma']
const PATIENTS = ['Suresh Gaikwad', 'Kavita More', 'Anil Bhosale', 'Rekha Shetty', 'Vikas Jadhav', 'Sunita Pawar', 'Ganesh Mhatre', 'Lata Kadam', 'Prakash Nair', 'Shabana Ansari', 'Deepak Thakur', 'Nirmala Koli', 'Mahesh Gawde', 'Asha Salvi', 'Ramesh Iyer', 'Pooja Chavan', 'Yusuf Khan', 'Seema Dalvi', 'Nitin Kamble', 'Usha Menon', 'Santosh Parab', 'Geeta Rao', 'Arjun Shinde', 'Mary Fernandes', 'Harish Pillai', 'Varsha Tambe', 'Kiran Bhoir', 'Jyoti Sonawane', 'Dinesh Gupta', 'Farida Shaikh']
const NOTES = ['Interested in same-day reports.', 'Asked for the updated investigation list.', 'Prefers referrals through the link.', 'Requested faster appointment slots for patients.', 'Happy with the last reports. Will refer more patients.'], phone = (n) => String(5550000000 + n)

const record = async () => (await one(`select id, detail from audit_logs where action = 'demo_added' and not exists (select 1 from audit_logs r where r.action = 'demo_removed' and r.id > audit_logs.id) order by id desc limit 1`))?.detail
const insertPoints = (session, exec, pts) => db.query(`insert into gps_points (session_id, executive_id, recorded_at, latitude, longitude, accuracy_m) select $1, $2, * from unnest($3::timestamptz[], $4::float8[], $5::float8[], $6::real[])`, [session, exec, pts.map((p) => p.at), pts.map((p) => p.lat), pts.map((p) => p.lng), pts.map(() => int(6, 22))])
const length = (pts) => pts.slice(1).reduce((s, p, i) => s + metres([pts[i].lat, pts[i].lng], [p.lat, p.lng]), 0)
/** Walks a leg, one point per `step` seconds, and returns the arrival time. */
const walk = (leg, start, step, out) => { let t = +start; for (const [lat, lng] of leg) { out.push({ lat, lng, at: new Date(t) }); t += step * 1000 } return t }

async function add() {
  if (await record()) throw new Error('Demo data is already there. Run npm run demo:remove first to start again.')
  const ids = { regions: [], territories: [], centres: [], categories: [], investigations: [], executives: [], doctors: [], users: [] }
  // Reuses a region or category of the same name if you already have one, and then never removes it.
  const reuse = async (kind, table, name, extra = {}) => {
    const keys = Object.keys(extra), found = await one(`select id from ${table} where lower(name) = lower($1)${keys.map((k, i) => ` and ${k} = $${i + 2}`).join('')}`, [name, ...Object.values(extra)])
    if (found) return found.id
    const { id } = await one(`insert into ${table} (name${keys.map((k) => ', ' + k).join('')}) values ($1${keys.map((_, i) => `, $${i + 2}`).join('')}) returning id`, [name, ...Object.values(extra)])
    ids[kind].push(id); return id
  }
  await db.query('begin')
  const region = await reuse('regions', 'regions', 'Navi Mumbai'), territory = {}
  for (const t of TERRITORIES) territory[t] = await reuse('territories', 'territories', t, { region_id: region })
  for (const [i, [name, at, address]] of CENTRES.entries()) ids.centres.push((await one(`insert into centres (code, name, address, city, territory_id, latitude, longitude, contact) values ($1, $2, $3, 'Navi Mumbai', $4, $5, $6, $7) returning id`, [`DEMO-C${i + 1}`, `Thyrocare ${name} (Demo)`, address, territory[name], ...at, phone(301 + i)])).id)
  for (const [i, [name, category, price]] of TESTS.entries()) {
    const cat = await reuse('categories', 'investigation_categories', category), inv = (await one('insert into investigations (code, name, category_id) values ($1, $2, $3) returning id', [`DEMO-${i + 1}`, name, cat])).id
    ids.investigations.push(inv)
    // One price change ten days ago shows that earlier referrals keep the old tariff.
    for (const [c, centre] of ids.centres.entries()) for (const [ago, amount] of [[90, price + c * 200], ...(i === 0 ? [[10, price + c * 200 + 500]] : [])]) await db.query('insert into tariffs (investigation_id, centre_id, amount, effective_from) values ($1, $2, $3, $4)', [inv, centre, amount, dayBefore(ago)])
  }
  for (const [i, [name, , area, centre, address]] of EXECUTIVES.entries()) {
    const { id } = await one(`insert into executives (code, full_name, phone, centre_id, territory_id, daily_visit_target, weekly_visit_target, monthly_visit_target) values ($1, $2, $3, $4, $5, 1, 5, 20) returning id`, [`DEMO-E${i + 1}`, name, phone(101 + i), ids.centres[centre], territory[area]]); ids.executives.push(id)
    await db.query(`insert into executive_start_locations (executive_id, kind, label, address, latitude, longitude) values ($1, 'home', 'Home', $2, $3, $4)`, [id, address, ...routes[i].home])
  }
  const places = []
  for (const [i, [name, , qual, spec, clinic, address, area, centre]] of DOCTORS.entries()) {
    const { id } = await one(`insert into doctors (code, name, qualification, speciality, phone, territory_id, centre_id, visits_per_month, engagement_status) values ($1, $2, $3, $4, $5, $6, $7, 8, 'engaged') returning id`, [`DEMO-D${i + 1}`, name, qual, spec, phone(201 + i), territory[area], ids.centres[centre]]); ids.doctors.push(id)
    const [lat, lng] = routes[i].legs[0].at(-1); places.push({ lat, lng, id: (await one('insert into doctor_locations (doctor_id, clinic_name, address, latitude, longitude, is_primary) values ($1, $2, $3, $4, $5, true) returning id', [id, clinic, address, lat, lng])).id })
  }
  // Priya and Imran looked after two of the doctors until recently, so history shows a handover.
  const handover = [15, 12, 999], held = [[3, 0, 60, 15], [4, 1, 60, 12], [0, 0, 15, null], [1, 1, 12, null], [2, 2, 60, null]]
  for (const [e, d, from, to] of held) await db.query('insert into doctor_assignments (executive_id, doctor_id, priority, starts_at, ends_at) values ($1, $2, 1, $3, $4)', [ids.executives[e], ids.doctors[d], istAt(dayBefore(from), 0), to && istAt(dayBefore(to), 0)])
  const holder = (d, ago) => (d === 2 ? 2 : ago > handover[d] ? d + 3 : d), questions = await all('select * from questionnaire_questions where is_active order by sort')

  for (let ago = 30; ago >= 1; ago--) {
    const date = dayBefore(ago); if (new Date(date + 'T00:00:00Z').getUTCDay() === 0) continue
    for (let e = 0; e < 5; e++) {
      if (rnd() < 0.12) continue // a day off
      const pts = [], route = routes[e], start = istAt(date, 9, int(10, 50)), arrive = walk(route.legs[0], start, 20, pts), leave = arrive + int(30, 70) * MIN, mine = [0, 1, 2].find((d) => holder(d, ago) === e)
      const end = walk(route.legs[1], leave, 20, pts), done = Math.max(end, +istAt(date, 17, int(20, 59))), last = pts.at(-1)
      const s = (await one(`insert into work_sessions (executive_id, work_date, status, started_at, start_latitude, start_longitude, start_place, ended_at, end_latitude, end_longitude, distance_m, return_distance_m, return_method) values ($1, $2, 'day_completed', $3, $4, $5, 'Home', $6, $7, $8, $9, $10, 'estimated') returning id`, [ids.executives[e], date, start, ...route.home, new Date(done), last.lat, last.lng, length(pts), metres([last.lat, last.lng], route.home) * 1.3])).id
      await insertPoints(s, ids.executives[e], pts)
      if (mine === undefined) continue
      const calling = rnd() < 0.25, outcome = calling ? 'telephone' : rnd() < 0.72 ? 'met_doctor' : pick(['met_staff', 'unavailable', 'postponed']), met = outcome === 'met_doctor', t = calling ? leave : arrive + 2 * MIN, wait = int(4, 18) * MIN, talk = int(7, 20) * MIN, out = calling ? t : t + wait + (met ? talk + 2 * MIN : 0), here = places[mine]
      const v = (await one(`insert into visits (session_id, executive_id, doctor_id, location_id, arrived_at, checked_in_at, check_in_latitude, check_in_longitude, check_in_accuracy_m, check_in_distance_m, gps_verified, meeting_started_at, meeting_ended_at, checked_out_at, outcome, notes, next_action) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) returning id`, [s, ids.executives[e], ids.doctors[mine], calling ? null : here.id, calling ? null : new Date(arrive), new Date(t), ...(calling ? [null, null, null, null, false] : [here.lat, here.lng, 12, int(3, 40), true]), met ? new Date(t + wait) : null, met ? new Date(t + wait + talk) : null, new Date(out), outcome, met || calling ? pick(NOTES) : null, met ? 'Share monthly report summary' : null])).id
      if (['met_doctor', 'met_staff', 'telephone'].includes(outcome)) for (const q of questions) if (q.options.length) await db.query('insert into visit_answers values ($1, $2, $3, $4)', [v, q.id, q.label, q.kind === 'checkbox' ? q.options.filter(() => rnd() < 0.4).concat(q.options[0]).filter((x, i, a) => a.indexOf(x) === i) : [pick(q.options.slice(0, 2))]])
      if (met && rnd() < 0.4 || ago <= 2 && met) { const due = istDate(+istAt(date, 12) + int(2, 6) * DAY); await db.query('insert into follow_ups (visit_id, doctor_id, executive_id, due_date, note, completed_at) values ($1, $2, $3, $4, $5, $6)', [v, ids.doctors[mine], ids.executives[e], due, 'Share monthly report summary', due < today ? istAt(due, 13) : null]) }
    }
  }
  for (const [i, patient] of PATIENTS.entries()) await firstReferral(ids, i, patient, istAt(dayBefore(29 - Math.floor(i * 28 / (PATIENTS.length - 1))), int(10, 17), int(0, 59)))
  for (let n = 0; n < 3; n++) for (let e = 0; e < 3; e++) if (n !== 1 || e === 1) await db.query('insert into visit_plans (executive_id, doctor_id, plan_date, note) values ($1, $2, $3, $4)', [ids.executives[e], ids.doctors[e], istDate(Date.now() + n * DAY), n ? null : 'Discuss new investigation list'])
  await grow(ids)
  await db.query('commit')

  const password = 'demo' + randomInt(100000, 999999), made = []
  for (const [role, list, link] of [['executive', EXECUTIVES, ids.executives], ['doctor', DOCTORS, ids.doctors]]) for (const [i, [name, user]] of list.entries()) {
    const username = `${user}@demo`, { data, error } = await auth.createUser({ email: `${randomUUID()}@accounts.fieldconnect.invalid`, password, email_confirm: true }); if (error) throw new Error(`Records added, but the login for ${name} failed: ${error.message}`)
    try { await db.query('select srv_create_profile($1, $2, $3, $4, $5, null)', [data.user.id, role, username, name, link[i]]) } catch (e) { await auth.deleteUser(data.user.id); throw e }
    made.push([role, name, username])
  }
  console.log('Demo data added.\n\nLogins (all use the same password):'); for (const m of made) console.log(`  ${m[0].padEnd(10)} ${m[1].padEnd(22)} ${m[2]}`); console.log(`\n  Password: ${password}\n\nRun npm run demo:live to put the team on duty now.`)
}

/** The second group: 10 doctors. Each past day continues in the afternoon from the centre to one or both of the executive's new doctors. */
async function more() {
  const ids = await record(); if (!ids) throw new Error('Add the demo data first: npm run demo:add')
  if (ids.doctors.length > 3) throw new Error('The 10 extra doctors are already there.')
  console.log('Adding 10 doctors and their activity. This takes a minute or two.')
  await db.query('begin'); await grow(ids); await db.query('commit')
  console.log(`Added ${MORE.length} doctors, with visits, routes, referrals and payments. The demo logins and their password are unchanged.`)
}
async function grow(ids) {
  seed = 11
  const region = (await one('select t.region_id from territories t join executives e on e.territory_id = t.id where e.id = $1', [ids.executives[0]])).region_id, questions = await all('select * from questionnaire_questions where is_active order by sort'), places = []
  const reuse = async (kind, table, name, col, val) => { const f = await one(`select id from ${table} where lower(name) = lower($1)${col ? ` and ${col} = $2` : ''}`, col ? [name, val] : [name]); if (f) return f.id; const { id } = await one(`insert into ${table} (name${col ? ', ' + col : ''}) values ($1${col ? ', $2' : ''}) returning id`, col ? [name, val] : [name]); ids[kind].push(id); return id }
  for (const [i, [name, category, price]] of MORE_TESTS.entries()) {
    const inv = (await one('insert into investigations (code, name, category_id) values ($1, $2, $3) returning id', [`DEMO-${TESTS.length + i + 1}`, name, await reuse('categories', 'investigation_categories', category)])).id; ids.investigations.push(inv)
    for (const [c, centre] of ids.centres.entries()) await db.query('insert into tariffs (investigation_id, centre_id, amount, effective_from) values ($1, $2, $3, $4)', [inv, centre, price + c * 50, dayBefore(90)])
  }
  for (const [i, [name, qual, spec, clinic, address, area, centre, count]] of MORE.entries()) {
    const e = i >> 1, m = routes[e].more, [lat, lng] = (i % 2 ? m.ab : m.a).at(-1)
    const { id } = await one(`insert into doctors (code, name, qualification, speciality, phone, territory_id, centre_id, visits_per_month, engagement_status) values ($1, $2, $3, $4, $5, $6, $7, 8, $8) returning id`, [`DEMO-D${i + 4}`, name, qual, spec, phone(211 + i), await reuse('territories', 'territories', area, 'region_id', region), ids.centres[centre], count > 5 ? 'engaged' : count > 2 ? 'new' : 'needs_attention']); ids.doctors.push(id)
    places.push({ lat, lng, id: (await one('insert into doctor_locations (doctor_id, clinic_name, address, latitude, longitude, is_primary) values ($1, $2, $3, $4, $5, true) returning id', [id, clinic, address, lat, lng])).id })
    await db.query('insert into doctor_assignments (executive_id, doctor_id, priority, starts_at) values ($1, $2, $3, $4)', [ids.executives[e], id, count > 7 ? 1 : 2, istAt(dayBefore(60), 0)])
  }
  await db.query('update executives set daily_visit_target = 3, weekly_visit_target = 15, monthly_visit_target = 45, monthly_scan_target = 30 where id = any($1)', [ids.executives])

  for (let e = 0; e < 5; e++) for (const s of await all(`select w.id, w.work_date::text as date, w.ended_at, w.distance_m, g.recorded_at, g.latitude, g.longitude from work_sessions w cross join lateral (select * from gps_points where session_id = w.id order by recorded_at desc limit 1) g where w.executive_id = $1 and w.work_date < $2 and w.ended_at is not null order by w.work_date`, [ids.executives[e], today])) {
    const m = routes[e].more, roll = rnd(), stops = roll < 0.35 ? [[0, m.a]] : roll < 0.6 ? [[1, m.b]] : [[0, m.a], [1, m.ab]], pts = []; let t = +s.recorded_at + int(35, 70) * MIN
    for (const [n, leg] of stops) {
      const arrive = walk(leg, t, 20, pts), here = places[e * 2 + n], doctor = ids.doctors[3 + e * 2 + n], outcome = rnd() < 0.74 ? 'met_doctor' : pick(['met_staff', 'unavailable', 'postponed']), met = outcome === 'met_doctor', at = arrive + 2 * MIN, wait = int(4, 18) * MIN, talk = int(7, 20) * MIN, out = at + wait + (met ? talk + 2 * MIN : 0), next = met ? pick(['Share the updated tariff list', 'Share monthly report summary', 'Arrange a centre visit']) : null
      const v = (await one(`insert into visits (session_id, executive_id, doctor_id, location_id, arrived_at, checked_in_at, check_in_latitude, check_in_longitude, check_in_accuracy_m, check_in_distance_m, gps_verified, meeting_started_at, meeting_ended_at, checked_out_at, outcome, notes, next_action) values ($1, $2, $3, $4, $5, $6, $7, $8, 12, $9, true, $10, $11, $12, $13, $14, $15) returning id`, [s.id, ids.executives[e], doctor, here.id, new Date(arrive), new Date(at), here.lat, here.lng, int(3, 40), met ? new Date(at + wait) : null, met ? new Date(at + wait + talk) : null, new Date(out), outcome, met ? pick(NOTES) : null, next])).id
      if (met || outcome === 'met_staff') for (const q of questions) if (q.options.length) await db.query('insert into visit_answers values ($1, $2, $3, $4)', [v, q.id, q.label, q.kind === 'checkbox' ? [q.options[0], ...q.options.slice(1).filter(() => rnd() < 0.4)] : [pick(q.options.slice(0, 2))]])
      const due = istDate(+istAt(s.date, 12) + int(2, 6) * DAY); if (met && (due >= today ? rnd() < 0.7 : rnd() < 0.3)) await db.query('insert into follow_ups (visit_id, doctor_id, executive_id, due_date, note, completed_at) values ($1, $2, $3, $4, $5, $6)', [v, doctor, ids.executives[e], due, next, due < today ? istAt(due, 15) : null])
      t = out + 3 * MIN
    }
    const last = pts.at(-1); await insertPoints(s.id, ids.executives[e], pts)
    await db.query('update work_sessions set distance_m = $2, end_latitude = $3, end_longitude = $4, return_distance_m = $5, ended_at = greatest(ended_at, $6) where id = $1', [s.id, Number(s.distance_m) + length([{ lat: s.latitude, lng: s.longitude }, ...pts]), last.lat, last.lng, metres([last.lat, last.lng], routes[e].home) * 1.3, new Date(t + 10 * MIN)])
  }
  let n = 0; for (const [i, d] of MORE.entries()) for (let k = 0; k < d[7]; k++, n++) {
    const [indication, tests] = d[8][k % d[8].length], ago = 1 + Math.floor(28 * rnd() ** 1.3) // a little busier recently
    await referral(ids, ids.doctors[3 + i], indication, tests, 501 + n, `${FIRST[(n * 7 + i) % FIRST.length]} ${LAST[n % LAST.length]}`, istAt(dayBefore(ago), int(10, 17), int(0, 59)))
  }
  await db.query(`insert into audit_logs (action, entity, detail) values ('demo_added', 'demo data', $1)`, [ids])
}

const firstReferral = (ids, i, patient, at) => { const d = i % 3, [indication, tests] = CASES[d][Math.floor(i / 3) % 3]; return referral(ids, ids.doctors[d], indication, tests, 401 + i, patient, at) }
async function referral(ids, doctor, indication, tests, contact, patient, at) {
  const age = (Date.now() - at) / DAY
  const r = (await one(`select app.create_referral($1, 'portal', $2, $3) r`, [doctor, { submission_key: randomUUID(), patient_name: patient, patient_phone: phone(contact), indication, consent: true, items: tests.map((t) => ({ investigation_id: ids.investigations[t] })) }, at])).r
  const roll = rnd(), status = age < 1 ? 'received' : age < 3 ? pick(['received', 'contacted', 'booked']) : age < 6 ? pick(['contacted', 'booked', 'arrived', 'completed']) : roll < 0.75 ? 'completed' : roll < 0.84 ? 'arrived' : roll < 0.93 ? 'cancelled' : 'lost'
  const path = { received: [], contacted: ['contacted'], booked: ['contacted', 'booked'], arrived: ['contacted', 'booked', 'arrived'], completed: ['contacted', 'booked', 'arrived', 'completed'], cancelled: ['contacted', 'cancelled'], lost: ['contacted', 'lost'] }[status]
  const when = (n) => new Date(Math.min(Date.now() - 5 * MIN, +at + (n + 1) * 0.7 * DAY)); await db.query('update referral_status_history set at = $2 where referral_id = $1', [r.id, at])
  for (const [n, s] of path.entries()) await db.query('insert into referral_status_history (referral_id, status, at) values ($1, $2, $3)', [r.id, s, when(n)])
  const came = ['arrived', 'completed'].includes(status), done = status === 'completed'
  await db.query('update referrals set status = $2, arrived_at = $3, completed_at = $4 where id = $1', [r.id, status, came ? when(2) : null, done ? when(3) : null])
  if (done) for (const item of await all('select * from referral_items where referral_id = $1', [r.id])) {
    const small = Number(item.tariff_amount) < 1000, discount = rnd() < 0.3 && !small ? 300 : 0, bill = Number(item.tariff_amount) - discount, day = istDate(when(3)), how = rnd()
    await db.query('update referral_items set billed_amount = $2, discount = $3, completed_on = $4 where id = $1', [item.id, bill, discount, day])
    const pay = (kind, amount, note) => db.query('insert into payments (item_id, kind, amount, paid_on, note) values ($1, $2, $3, $4, $5)', [item.id, kind, amount, day, note])
    if (how < 0.75 || small) await pay('payment', bill, null); else if (how < 0.9) await pay('payment', Math.round(bill / 200) * 100, 'Part payment'); else { await pay('payment', bill, null); await pay('refund', 500, 'Billing correction') }
  }
}

// Demo positions are dated to the end of the day, so nobody turns to "Location unavailable" while nothing is running.
const hold = (ids) => db.query(`update executive_latest_location l set recorded_at = $2 from work_sessions w where w.id = l.session_id and w.ended_at is null and w.work_date = app.today() and l.executive_id = any($1)`, [ids.executives, istAt(today, 23, 59)])
/** Closes earlier demo days at 6:30 pm instead of at the held time. */
async function closeOld(ids) {
  await db.query(`update executive_latest_location l set recorded_at = (w.work_date + time '18:30') at time zone 'Asia/Kolkata' from work_sessions w where w.id = l.session_id and w.work_date < app.today() and l.executive_id = any($1) and l.recorded_at > (w.work_date + time '18:30') at time zone 'Asia/Kolkata'`, [ids.executives])
  for (const e of ids.executives) await db.query('select app.close_stale_sessions($1)', [e])
  await db.query(`update work_sessions set ended_at = greatest(started_at, (work_date + time '18:30') at time zone 'Asia/Kolkata') where executive_id = any($1) and auto_closed and work_date < app.today() and ended_at > (work_date + time '23:50') at time zone 'Asia/Kolkata'`, [ids.executives])
}

/** Times for today's planned visits, and a plan for the next six days where the executive has none. */
async function planAhead(ids) {
  if (!(await one(`select 1 from information_schema.columns where table_name = 'visit_plans' and column_name = 'plan_time'`))) return
  const TIMES = ['09:30', '10:30', '11:30', '14:00', '15:00', '16:00', '17:00'], WHY = ['Routine follow-up', 'Share tariff', 'Collect feedback', 'Follow-up on commitment']
  for (const [e, exec] of ids.executives.entries()) {
    const used = new Set((await all(`select to_char(plan_time, 'HH24:MI') t from visit_plans where executive_id = $1 and plan_date = $2 and plan_time is not null`, [exec, today])).map((x) => x.t)), free = TIMES.filter((t) => !used.has(t))
    for (const [i, p] of (await all('select id from visit_plans where executive_id = $1 and plan_date = $2 and plan_time is null order by sort', [exec, today])).entries()) if (free[i]) await db.query('update visit_plans set plan_time = $2, purpose = coalesce(purpose, $3) where id = $1', [p.id, free[i], WHY[(e + i) % 4]])
    const mine = await all('select doctor_id id from doctor_assignments a join doctors d on d.id = a.doctor_id where a.executive_id = $1 and a.ends_at is null order by d.code', [exec])
    // Plans without a time, left by an earlier version of the demo.
    await db.query('delete from visit_plans where executive_id = $1 and doctor_id = any($2) and plan_date > $3 and plan_time is null', [exec, ids.doctors, today])
    for (let n = 1; n <= 6; n++) {
      const day = istDate(Date.now() + n * DAY); if (!mine.length || new Date(day + 'T00:00:00Z').getUTCDay() === 0 || await one('select 1 from visit_plans where executive_id = $1 and plan_date = $2 and plan_time is not null', [exec, day])) continue
      for (let i = 0; i < Math.min(mine.length, n % 2 ? 2 : 1); i++) await db.query(`insert into visit_plans (executive_id, doctor_id, plan_date, plan_time, purpose, priority) values ($1, $2, $3, $4, $5, $6) on conflict (executive_id, doctor_id, plan_date) do update set plan_time = excluded.plan_time, purpose = excluded.purpose`, [exec, mine[(n + i) % mine.length].id, day, TIMES[(i * 3 + e + n) % 7], WHY[(n + i) % 4], i ? 2 : 1])
    }
  }
}

async function present() {
  const ids = await record(); if (!ids) throw new Error('Add the demo data first: npm run demo:add')
  if (ids.doctors.length < 13) throw new Error('Add the other doctors first: npm run demo:more')
  seed = 23 + Number(today.slice(-2)); await closeOld(ids); await db.query('begin')
  const now = Date.now(), dawn = +istAt(today, 0, 1), questions = await all('select * from questionnaire_questions where is_active order by sort')
  // Demo data added before scan targets existed. Targets you change yourself are kept.
  await db.query('update executives set daily_visit_target = 3, weekly_visit_target = 15, monthly_scan_target = 30 where id = any($1) and monthly_scan_target is null', [ids.executives])
  // Running it again replaces the day in progress.
  await db.query('delete from visits where session_id in (select id from work_sessions where executive_id = any($1) and ended_at is null)', [ids.executives]); await db.query('delete from work_sessions where executive_id = any($1) and ended_at is null', [ids.executives])
  // Each day: legs of the route, the doctor at the end of each (null is the centre), and what the executive is doing now.
  const plan = (e) => { const { legs: [a, b], more: m } = routes[e], mine = e < 3 ? e : null; return [[a, mine], [b, null], [m.a, 3 + e * 2], [m.ab, 4 + e * 2]] }
  const NOW = ['in_meeting', 'travelling', 'waiting', 'in_meeting', 'travelling']
  for (let e = 0; e < 5; e++) {
    const exec = ids.executives[e], pts = [], visits = [], stops = plan(e), status = NOW[e]; let t = 0
    for (const [n, [leg, d]] of stops.entries()) {
      const last = n === stops.length - 1, part = last && status === 'travelling' ? leg.slice(0, Math.ceil(leg.length * 0.6)) : leg
      for (const [lat, lng] of part) { pts.push({ lat, lng, at: t }); t += 20000 }
      if (last && status === 'travelling') break
      if (d === null) { t += int(12, 20) * MIN; continue }
      const v = { d, arrived: t, start: t + int(5, 12) * MIN }; visits.push(v)
      if (last) { t = status === 'waiting' ? t + 6 * MIN : v.start + 8 * MIN; if (status === 'waiting') v.start = null; v.open = true; break }
      v.end = v.start + int(10, 18) * MIN; v.out = v.end + 2 * MIN; t = v.out + 3 * MIN
    }
    const scale = Math.min(1, (now - dawn) / t), at = (x) => new Date(now - (t - x) * scale)
    for (const p of pts) p.at = at(p.at)
    const last = pts.at(-1), s = (await one(`insert into work_sessions (executive_id, status, started_at, start_latitude, start_longitude, start_place, distance_m) values ($1, $2, $3, $4, $5, 'Home', $6) returning id`, [exec, status, at(0), ...routes[e].home, length(pts)])).id
    await insertPoints(s, exec, pts)
    await db.query(`insert into executive_latest_location values ($1, $2, $3, $4, 9, now()) on conflict (executive_id) do update set session_id = excluded.session_id, latitude = excluded.latitude, longitude = excluded.longitude, accuracy_m = 9, recorded_at = now()`, [exec, s, last.lat, last.lng])
    for (const v of visits) {
      const outcome = v.open ? null : e === 2 && v.d === 7 ? 'met_staff' : 'met_doctor', talk = outcome !== 'met_staff'
      const { id } = await one(`insert into visits (session_id, executive_id, doctor_id, location_id, arrived_at, checked_in_at, check_in_latitude, check_in_longitude, check_in_accuracy_m, check_in_distance_m, gps_verified, meeting_started_at, meeting_ended_at, checked_out_at, outcome, notes) select $1, $2, $3, l.id, $4, $4, l.latitude, l.longitude, 9, 12, true, $5, $6, $7, $8, $9 from doctor_locations l where l.doctor_id = $3 and l.is_primary returning id`,
        [s, exec, ids.doctors[v.d], at(v.arrived), v.start && talk ? at(v.start) : null, v.end && talk ? at(v.end) : null, v.open ? null : at(v.out), outcome, v.open ? null : pick(NOTES)])
      if (!v.open) for (const q of questions) if (q.options.length) await db.query('insert into visit_answers values ($1, $2, $3, $4)', [id, q.id, q.label, q.kind === 'checkbox' ? [q.options[0], ...q.options.slice(1).filter(() => rnd() < 0.4)] : [pick(q.options.slice(0, 2))]])
      if (outcome === 'met_doctor') await db.query('update follow_ups set completed_at = $4 where executive_id = $1 and doctor_id = $2 and visit_id <> $3 and completed_at is null and due_date <= app.today()', [exec, ids.doctors[v.d], id, at(v.out)])
    }
    for (const [i, d] of stops.flatMap(([, d]) => (d === null ? [] : [d])).entries()) await db.query('insert into visit_plans (executive_id, doctor_id, plan_date, sort) values ($1, $2, $3, $4) on conflict do nothing', [exec, ids.doctors[d], today, i])
  }
  await hold(ids)

  const had = (await one('select count(*)::int n from referrals where doctor_id = any($1) and app.ist_date(referred_at) = app.today()', [ids.doctors])).n
  for (let n = had; n < 18; n++) { const i = (n * 3) % MORE.length, [indication, tests] = MORE[i][8][n % MORE[i][8].length]; await referral(ids, ids.doctors[3 + i], indication, tests, 701 + n, `${FIRST[(n * 3 + 5) % FIRST.length]} ${LAST[(n * 2 + 1) % LAST.length]}`, new Date(Math.max(dawn, now - (n - had + 1) * 13 * MIN))) }
  // Some earlier patients have their investigation today, which gives today's completions and collections.
  const done = (await one('select count(distinct r.id)::int n from referrals r join referral_items i on i.referral_id = r.id where r.doctor_id = any($1) and i.completed_on = app.today()', [ids.doctors])).n
  const waiting = await all(`select id, status, arrived_at from referrals where doctor_id = any($1) and status in ('arrived', 'booked', 'contacted', 'received') and app.ist_date(referred_at) < app.today() order by array_position(array['arrived', 'booked', 'contacted', 'received'], status::text), referred_at limit $2`, [ids.doctors, Math.max(0, 9 - done)])
  for (const [n, r] of waiting.entries()) {
    const path = ['contacted', 'booked', 'arrived', 'completed'], when = new Date(Math.max(dawn, now - (n + 1) * 11 * MIN)); for (const x of path.slice(path.indexOf(r.status) + 1)) await db.query('insert into referral_status_history (referral_id, status, at) values ($1, $2, $3)', [r.id, x, when])
    await db.query(`update referrals set status = 'completed', arrived_at = coalesce(arrived_at, $2), completed_at = $2 where id = $1`, [r.id, when])
    for (const item of await all('select id, tariff_amount from referral_items where referral_id = $1 and is_current', [r.id])) { await db.query('update referral_items set billed_amount = tariff_amount, discount = 0, completed_on = $2 where id = $1', [item.id, today]); await db.query(`insert into payments (item_id, kind, amount, paid_on) values ($1, 'payment', $2, $3)`, [item.id, item.tariff_amount, today]) }
  }
  await planAhead(ids)
  await db.query('commit')
  console.log('Today is filled in, and the team stays on duty until midnight. Run it again on another day, or to bring the times up to date.')
}

async function live() {
  const ids = await record(); if (!ids) throw new Error('Add the demo data first: npm run demo:add')
  const free = process.argv.slice(3).map((x) => x.toLowerCase().replace('@demo', '')), wrong = free.find((x) => !EXECUTIVES.some((e) => e[1] === x)); if (wrong) throw new Error(`There is no demo executive called "${wrong}". Use ${EXECUTIVES.map((e) => e[1]).join(', ')}.`)
  await closeOld(ids)
  // After demo:today, continue from where everyone is, with the current visits a few minutes old.
  await db.query(`update visits v set checked_in_at = now() - interval '9 minutes', arrived_at = now() - interval '9 minutes', meeting_started_at = case when meeting_started_at is not null then now() - interval '4 minutes' end from executive_latest_location l where l.session_id = v.session_id and v.checked_out_at is null and l.executive_id = any($1) and l.recorded_at > now() + interval '2 minutes'`, [ids.executives])
  await db.query(`update executive_latest_location set recorded_at = now() - interval '5 seconds' where executive_id = any($1) and recorded_at > now() + interval '2 minutes'`, [ids.executives])
  const now = Date.now(), team = []
  const visit = async (exec, d, s, times, outcome) => (await one(`insert into visits (session_id, executive_id, doctor_id, location_id, arrived_at, checked_in_at, check_in_latitude, check_in_longitude, check_in_accuracy_m, check_in_distance_m, gps_verified, meeting_started_at, meeting_ended_at, checked_out_at, outcome, notes) select $1, $2, $3, l.id, $4, $4, l.latitude, l.longitude, 9, 12, true, $5, $6, $7, $8, $9 from doctor_locations l where l.doctor_id = $3 and l.is_primary returning id`, [s, exec, d, ...times, outcome, outcome ? pick(NOTES) : null])).id
  for (let e = 0; e < 5; e++) {
    if (free.includes(EXECUTIVES[e][1])) continue
    const exec = ids.executives[e], leg = routes[e].legs, tour = routes[e].more; await db.query('select app.close_stale_sessions($1)', [exec])
    const mine = await all(`select d.id, l.latitude lat, l.longitude lng from doctor_assignments a join doctors d on d.id = a.doctor_id join doctor_locations l on l.doctor_id = d.id and l.is_primary and l.latitude is not null where a.executive_id = $1 and a.ends_at is null`, [exec])
    // Today's plan is complete whichever day the demonstration is held.
    for (const [i, d] of mine.entries()) await db.query(`insert into visit_plans (executive_id, doctor_id, plan_date, sort) values ($1, $2, $3, $4) on conflict do nothing`, [exec, d.id, today, i])
    let s = await one('select * from work_sessions where executive_id = $1 and ended_at is null', [exec])
    // After a long pause, today's unfinished demo day starts again, so no meeting appears to last for hours.
    if (s && !(await one(`select 1 from executive_latest_location where session_id = $1 and recorded_at > now() - interval '15 minutes'`, [s.id]))) {
      await db.query('delete from visits where session_id = $1', [s.id]); await db.query('delete from work_sessions where id = $1', [s.id]); s = undefined
    }
    if (!s) {
      // Rohan is in a meeting, Sneha is on her way to a doctor, Amit has finished a visit, Priya is on a break, Imran is travelling.
      const part = [leg[0], leg[0].slice(0, -14), leg[0], leg[0].slice(0, 60), [...leg[0], ...leg[1].slice(0, 12)]][e], stay = [14, 0, 55, 20, 0][e] * MIN, pts = [], from = Math.max(+istAt(today, 0, 1), now - stay - part.length * 20000 - 20000)
      walk(part, from, Math.max(1, Math.min(20, (now - stay - from) / 1000 / part.length)), pts); const at = +pts.at(-1).at, lim = (t) => new Date(Math.min(now, t))
      s = await one(`insert into work_sessions (executive_id, status, started_at, start_latitude, start_longitude, start_place, distance_m) values ($1, $2, $3, $4, $5, 'Home', $6) returning *`, [exec, ['in_meeting', 'travelling', 'meeting_completed', 'on_break', 'travelling'][e], new Date(from), ...routes[e].home, length(pts)]); await insertPoints(s.id, exec, pts)
      if (e === 0) await visit(exec, ids.doctors[0], s.id, [lim(at + MIN), lim(at + 7 * MIN), null, null], null)
      if (e === 2) await visit(exec, ids.doctors[2], s.id, [lim(at + MIN), lim(at + 12 * MIN), lim(at + 29 * MIN), lim(at + 31 * MIN)], 'met_doctor')
      const p = pts.at(-1); await db.query(`insert into executive_latest_location values ($1, $2, $3, $4, 9, now()) on conflict (executive_id) do update set session_id = excluded.session_id, latitude = excluded.latitude, longitude = excluded.longitude, accuracy_m = 9, recorded_at = now()`, [exec, s.id, p.lat, p.lng])
    }
    const l = await one('select latitude, longitude from executive_latest_location where executive_id = $1', [exec]), path = [...leg[0], ...leg[1], ...tour.a, ...tour.ab], pos = path.reduce((b, p, i) => (metres(p, [l.latitude, l.longitude]) < metres(path[b], [l.latitude, l.longitude]) ? i : b), 0)
    team.push({ e, exec, id: s.id, path, pos, step: 1, at: [l.latitude, l.longitude], mine, began: Date.now() })
  }
  if (!(await one(`select 1 from referrals where doctor_id = any($1) and app.ist_date(referred_at) = app.today() limit 1`, [ids.doctors]))) {
    const ago = (n) => new Date(Math.max(+istAt(today, 0, 1), now - n * 17 * MIN))
    for (const [i, n] of ['Rahul Mane', 'Smita Gharat', 'Joseph Dsouza'].entries()) await firstReferral(ids, 90 + i, n, ago(i + 1))
    for (const [n, [i, name]] of [[0, 'Bhavna Lele'], [1, 'Reena Kapoor'], [4, 'Salim Mulla'], [6, 'Pravin Desai']].entries()) if (ids.doctors[3 + i]) await referral(ids, ids.doctors[3 + i], ...MORE[i][8][0], 601 + n, name, ago(n + 4))
  }
  console.log(`The demo team is on duty${free.length ? `, except ${free.join(', ')}` : ''}. Open Live Tracking. Press Ctrl+C to stop.`); let stop = false; process.on('SIGINT', () => { stop = true })
  const until = process.env.DEMO_SECONDS ? Date.now() + process.env.DEMO_SECONDS * 1000 : Infinity, tick = Number(process.env.DEMO_TICK ?? 10000), pace = tick / 10000
  const status = (m, to) => db.query('select app.set_status($1, $2)', [m.id, to])
  const act = async (m) => {
    const s = await one('select * from work_sessions where id = $1 and ended_at is null', [m.id]); if (!s) return // ended from the app
    const open = await one('select *, (extract(epoch from now() - coalesce(meeting_started_at, checked_in_at)) * 1000)::float8 as age from visits where session_id = $1 and checked_out_at is null', [m.id]), here = Date.now() - m.began
    if (open && !open.meeting_started_at) { if (open.age > 40000 * pace) { await db.query('update visits set meeting_started_at = now() where id = $1', [open.id]); await status(m, 'in_meeting') } }
    else if (open) {
      if (Math.min(open.age, here) > (120 + m.e * 15) * 1000 * pace) {
        await db.query(`update visits set meeting_ended_at = coalesce(meeting_ended_at, now()), checked_out_at = now(), outcome = 'met_doctor', notes = $2 where id = $1`, [open.id, pick(NOTES)])
        await db.query('update follow_ups set completed_at = now() where executive_id = $1 and doctor_id = $2 and visit_id <> $3 and completed_at is null and due_date <= app.today()', [m.exec, open.doctor_id, open.id]); await status(m, 'meeting_completed')
      }
    } else if (s.status === 'on_break') { if (here > 90000 * pace) await status(m, 'travelling') }
    else {
      const seen = (await all('select doctor_id from visits where session_id = $1', [m.id])).map((v) => v.doctor_id), near = s.status === 'arrived' && m.mine.find((d) => !seen.includes(d.id) && metres([d.lat, d.lng], m.at) < 200)
      if (near) { await visit(m.exec, near.id, m.id, [new Date(), null, null, null], null); m.at = [near.lat, near.lng]; await status(m, 'waiting') }
      else if (s.status !== 'meeting_completed' || here > 30000 * pace) { if (!m.path[m.pos + m.step]) m.step = -m.step; m.pos += m.step; m.at = m.path[m.pos] }
    }
    // The same function a real phone uses, so filtering and geofencing behave as they do in the field.
    await db.query('select app.ingest_points(s, $2) from work_sessions s where s.id = $1 and s.ended_at is null', [m.id, JSON.stringify([{ lat: m.at[0], lng: m.at[1], accuracy: 9, at: new Date() }])])
  }
  while (!stop && Date.now() < until) { const t = Date.now(); for (const m of team) await act(m); await new Promise((r) => setTimeout(r, Math.max(0, tick - (Date.now() - t)))) }
  await hold(ids); console.log('\nStopped. The team stays where it is, on duty, until midnight.')
}

async function remove() {
  const ids = await record(); if (!ids) throw new Error('There is no demo data to remove.')
  const users = (await all('select user_id from executives where id = any($1) and user_id is not null union select user_id from doctors where id = any($2) and user_id is not null', [ids.executives, ids.doctors])).map((r) => r.user_id)
  await db.query('begin')
  const E = ids.executives, D = ids.doctors, R = 'select id from referrals where doctor_id = any($1)', del = (s, a) => db.query('delete from ' + s, [a])
  await db.query(`delete from booking_import_rows where referral_id in (${R})`, [D]); await del(`payments where item_id in (select id from referral_items where referral_id in (${R}))`, D); await del('referrals where doctor_id = any($1)', D)
  await db.query('delete from visits where executive_id = any($1) or doctor_id = any($2)', [E, D]); await del('work_sessions where executive_id = any($1)', E)
  for (const t of ['visit_plans', 'doctor_assignments']) await db.query(`delete from ${t} where executive_id = any($1) or doctor_id = any($2)`, [E, D])
  await db.query('delete from doctor_requests where executive_id = any($1) or doctor_id = any($2)', [E, D])
  await del('doctors where id = any($1)', D); await del('executives where id = any($1)', E); await del('tariffs where investigation_id = any($1)', ids.investigations); await del('investigations where id = any($1)', ids.investigations); await del('tariffs where centre_id = any($1)', ids.centres); await del('centres where id = any($1)', ids.centres)
  // Regions and categories you have since used for real records are kept.
  for (const [t, list] of [['investigation_categories', ids.categories], ['territories', ids.territories], ['regions', ids.regions]]) for (const id of list) { await db.query('savepoint s'); await del(`${t} where id = $1`, id).catch(async (e) => { if (e.code !== '23503') throw e; await db.query('rollback to s') }) }
  await del('auth.users where id = any($1::uuid[])', users)
  await db.query(`insert into audit_logs (action, entity) values ('demo_removed', 'demo data')`)
  await db.query('commit')
  console.log('Demo data removed. Your own records were not touched.')
}

try {
  await db.connect(); const run = { add, more, today: present, live, remove }[mode]; if (!run) throw new Error('Use demo:add, demo:more, demo:today, demo:live or demo:remove')
  await run()
} catch (e) {
  await db.query('rollback').catch(() => {})
  console.error(e.code === '23503' ? `Nothing was removed: one of your own records still uses demo data (${e.table}). Change that record first.` : e.message); process.exitCode = 1
} finally { await db.end().catch(() => {}) }
