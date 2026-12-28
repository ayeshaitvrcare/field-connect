// Fictional records for demonstrations. Never runs by itself.
//   npm run demo:add     adds 5 executives, 3 doctors and a month of activity
//   npm run demo:live    puts the demo team on duty today and keeps them moving until Ctrl+C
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
  for (const [i, patient] of PATIENTS.entries()) await referral(ids, i, patient, istAt(dayBefore(29 - Math.floor(i * 28 / (PATIENTS.length - 1))), int(10, 17), int(0, 59)))
  for (let n = 0; n < 3; n++) for (let e = 0; e < 3; e++) if (n !== 1 || e === 1) await db.query('insert into visit_plans (executive_id, doctor_id, plan_date, note) values ($1, $2, $3, $4)', [ids.executives[e], ids.doctors[e], istDate(Date.now() + n * DAY), n ? null : 'Discuss new investigation list'])
  await db.query(`insert into audit_logs (action, entity, detail) values ('demo_added', 'demo data', $1)`, [ids])
  await db.query('commit')

  const password = 'demo' + randomInt(100000, 999999), made = []
  for (const [role, list, link] of [['executive', EXECUTIVES, ids.executives], ['doctor', DOCTORS, ids.doctors]]) for (const [i, [name, user]] of list.entries()) {
    const username = `${user}@demo`, { data, error } = await auth.createUser({ email: `${randomUUID()}@accounts.fieldconnect.invalid`, password, email_confirm: true }); if (error) throw new Error(`Records added, but the login for ${name} failed: ${error.message}`)
    try { await db.query('select srv_create_profile($1, $2, $3, $4, $5, null)', [data.user.id, role, username, name, link[i]]) } catch (e) { await auth.deleteUser(data.user.id); throw e }
    made.push([role, name, username])
  }
  console.log('Demo data added.\n\nLogins (all use the same password):'); for (const m of made) console.log(`  ${m[0].padEnd(10)} ${m[1].padEnd(22)} ${m[2]}`); console.log(`\n  Password: ${password}\n\nRun npm run demo:live to put the team on duty now.`)
}

async function referral(ids, i, patient, at) {
  const d = i % 3, [indication, tests] = CASES[d][Math.floor(i / 3) % 3], age = (Date.now() - at) / DAY
  const r = (await one(`select app.create_referral($1, 'portal', $2, $3) r`, [ids.doctors[d], { submission_key: randomUUID(), patient_name: patient, patient_phone: phone(401 + i), indication, consent: true, items: tests.map((t) => ({ investigation_id: ids.investigations[t] })) }, at])).r
  const roll = rnd(), status = age < 1 ? 'received' : age < 3 ? pick(['received', 'contacted', 'booked']) : age < 6 ? pick(['contacted', 'booked', 'arrived', 'completed']) : roll < 0.75 ? 'completed' : roll < 0.84 ? 'arrived' : roll < 0.93 ? 'cancelled' : 'lost'
  const path = { received: [], contacted: ['contacted'], booked: ['contacted', 'booked'], arrived: ['contacted', 'booked', 'arrived'], completed: ['contacted', 'booked', 'arrived', 'completed'], cancelled: ['contacted', 'cancelled'], lost: ['contacted', 'lost'] }[status]
  const when = (n) => new Date(Math.min(Date.now() - 5 * MIN, +at + (n + 1) * 0.7 * DAY)); await db.query('update referral_status_history set at = $2 where referral_id = $1', [r.id, at])
  for (const [n, s] of path.entries()) await db.query('insert into referral_status_history (referral_id, status, at) values ($1, $2, $3)', [r.id, s, when(n)])
  const came = ['arrived', 'completed'].includes(status), done = status === 'completed'
  await db.query('update referrals set status = $2, arrived_at = $3, completed_at = $4 where id = $1', [r.id, status, came ? when(2) : null, done ? when(3) : null])
  if (done) for (const item of await all('select * from referral_items where referral_id = $1', [r.id])) {
    const discount = rnd() < 0.3 ? 300 : 0, bill = Number(item.tariff_amount) - discount, day = istDate(when(3)), how = rnd()
    await db.query('update referral_items set billed_amount = $2, discount = $3, completed_on = $4 where id = $1', [item.id, bill, discount, day])
    const pay = (kind, amount, note) => db.query('insert into payments (item_id, kind, amount, paid_on, note) values ($1, $2, $3, $4, $5)', [item.id, kind, amount, day, note])
    if (how < 0.75) await pay('payment', bill, null); else if (how < 0.9) await pay('payment', Math.round(bill / 200) * 100, 'Part payment'); else { await pay('payment', bill, null); await pay('refund', 500, 'Billing correction') }
  }
}

async function live() {
  const ids = await record(); if (!ids) throw new Error('Add the demo data first: npm run demo:add')
  const now = Date.now(), team = []
  const visit = (e, d, s, times, outcome) => one(`insert into visits (session_id, executive_id, doctor_id, location_id, arrived_at, checked_in_at, check_in_latitude, check_in_longitude, check_in_accuracy_m, check_in_distance_m, gps_verified, meeting_started_at, meeting_ended_at, checked_out_at, outcome, notes) select $1, $2, $3, l.id, $4, $4, l.latitude, l.longitude, 9, 12, true, $5, $6, $7, $8, $9 from doctor_locations l where l.doctor_id = $3 and l.is_primary returning id`, [s, ids.executives[e], ids.doctors[d], ...times, outcome, outcome ? pick(NOTES) : null])
  for (let e = 0; e < 5; e++) {
    const exec = ids.executives[e], leg = routes[e].legs; await db.query('select app.close_stale_sessions($1)', [exec])
    let s = await one('select * from work_sessions where executive_id = $1 and ended_at is null', [exec]), pos
    // After a long pause, today's unfinished demo day starts again, so no meeting appears to last for hours.
    if (s && !(await one(`select 1 from executive_latest_location where session_id = $1 and recorded_at > now() - interval '15 minutes'`, [s.id]))) {
      await db.query('delete from visits where session_id = $1', [s.id]); await db.query('delete from work_sessions where id = $1', [s.id]); s = undefined
    }
    if (!s) {
      // Rohan is in a meeting, Sneha is on her way to a doctor, Amit has finished a visit, Priya is on a break, Imran is travelling.
      const part = [leg[0], leg[0].slice(0, -14), leg[0], leg[0].slice(0, 60), [...leg[0], ...leg[1].slice(0, 12)]][e], stay = [14, 0, 55, 20, 0][e] * MIN, pts = [], from = Math.max(+istAt(today, 0, 1), now - stay - part.length * 20000 - 20000)
      walk(part, from, Math.max(1, Math.min(20, (now - stay - from) / 1000 / part.length)), pts); const at = +pts.at(-1).at, lim = (t) => new Date(Math.min(now, t))
      s = await one(`insert into work_sessions (executive_id, status, started_at, start_latitude, start_longitude, start_place, distance_m) values ($1, $2, $3, $4, $5, 'Home', $6) returning *`, [exec, ['in_meeting', 'travelling', 'meeting_completed', 'on_break', 'travelling'][e], new Date(from), ...routes[e].home, length(pts)]); await insertPoints(s.id, exec, pts)
      if (e === 0) await visit(0, 0, s.id, [lim(at + MIN), lim(at + 7 * MIN), null, null], null)
      if (e === 2) await visit(2, 2, s.id, [lim(at + MIN), lim(at + 12 * MIN), lim(at + 29 * MIN), lim(at + 31 * MIN)], 'met_doctor')
      const p = pts.at(-1); await db.query(`insert into executive_latest_location values ($1, $2, $3, $4, 9, now()) on conflict (executive_id) do update set session_id = excluded.session_id, latitude = excluded.latitude, longitude = excluded.longitude, accuracy_m = 9, recorded_at = now()`, [exec, s.id, p.lat, p.lng])
    }
    const l = await one('select latitude, longitude from executive_latest_location where executive_id = $1', [exec]), path = [...leg[0], ...leg[1]]; pos = path.reduce((b, p, i) => (metres(p, [l.latitude, l.longitude]) < metres(path[b], [l.latitude, l.longitude]) ? i : b), 0)
    team.push({ e, exec, id: s.id, path, pos, step: 1, at: [l.latitude, l.longitude] })
  }
  if (!(await one(`select 1 from referrals where doctor_id = any($1) and app.ist_date(referred_at) = app.today() limit 1`, [ids.doctors]))) for (const [i, n] of ['Rahul Mane', 'Smita Gharat', 'Joseph Dsouza'].entries()) await referral(ids, 90 + i, n, new Date(Math.max(+istAt(today, 0, 1), now - (i + 1) * 25 * MIN)))
  console.log('The demo team is on duty. Open Live Tracking. Press Ctrl+C to stop.'); let stop = false, sneha = (await one(`select extract(epoch from checked_in_at) * 1000 t from visits where session_id = $1 and checked_out_at is null`, [team[1].id]))?.t ?? null; process.on('SIGINT', () => { stop = true })
  const until = process.env.DEMO_SECONDS ? Date.now() + process.env.DEMO_SECONDS * 1000 : Infinity
  while (!stop && Date.now() < until) {
    for (const m of team) {
      const s = await one('select * from work_sessions where id = $1 and ended_at is null', [m.id]); if (!s) continue // ended from the app
      const roaming = m.e === 1 || m.e === 4
      if (roaming && s.status === 'travelling') { if (!m.path[m.pos + m.step]) m.step = -m.step; m.pos += m.step; m.at = m.path[m.pos] }
      if (m.e === 1 && s.status === 'arrived' && !(await one('select 1 from visits where session_id = $1', [m.id]))) { sneha = Date.now(); await visit(1, 1, m.id, [new Date(), null, null, null], null); await db.query(`select app.set_status($1, 'waiting')`, [m.id]) }
      else if (m.e === 1 && s.status === 'arrived') { m.pos += m.step; m.at = m.path[m.pos] ?? m.at }
      if (sneha && m.e === 1 && s.status === 'waiting' && Date.now() - sneha > 30000) { await db.query('update visits set meeting_started_at = now() where session_id = $1 and checked_out_at is null', [m.id]); await db.query(`select app.set_status($1, 'in_meeting')`, [m.id]) }
      if (sneha && m.e === 1 && s.status === 'in_meeting' && Date.now() - sneha > 150000) { await db.query(`update visits set meeting_ended_at = now(), checked_out_at = now(), outcome = 'met_doctor', notes = $2 where session_id = $1 and checked_out_at is null`, [m.id, NOTES[4]]); await db.query(`select app.set_status($1, 'travelling')`, [m.id]); m.pos += 2 }
      // The same function a real phone uses, so filtering and geofencing behave as they do in the field.
      await db.query('select app.ingest_points(s, $2) from work_sessions s where s.id = $1 and s.ended_at is null', [m.id, JSON.stringify([{ lat: m.at[0], lng: m.at[1], accuracy: 9, at: new Date() }])])
    }
    await new Promise((r) => setTimeout(r, Number(process.env.DEMO_TICK ?? 10000)))
  }
  console.log('\nStopped. Their status will change to "Location unavailable" in a few minutes, and the day closes by itself tomorrow.')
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
  await db.connect(); const run = { add, live, remove }[mode]; if (!run) throw new Error('Use demo:add, demo:live or demo:remove')
  await run()
} catch (e) {
  await db.query('rollback').catch(() => {})
  console.error(e.code === '23503' ? `Nothing was removed: one of your own records still uses demo data (${e.table}). Change that record first.` : e.message); process.exitCode = 1
} finally { await db.end().catch(() => {}) }
