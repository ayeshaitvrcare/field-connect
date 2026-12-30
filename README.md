# Thyrocare Field Connect

Field force management and doctor referral tracking for a diagnostic company. One responsive web app with three signed-in modules (Admin, Executive, Doctor) and a public referral page for each doctor.

- **Start here:** [SETUP.md](SETUP.md) covers Supabase, the first Admin, running locally, GitHub and Vercel.
- [ARCHITECTURE.md](ARCHITECTURE.md): how it fits together and how access is controlled.
- [DATABASE.md](DATABASE.md): tables, business rules and metric definitions.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Run locally, including the API |
| `npm test` | Database, security and API tests. Needs no cloud database |
| `npm run build` | Type check, production build, and a check that no secret reached the browser |
| `npm run db:migrate` | Apply pending migrations to your Supabase project |
| `npm run admin:create` | Create the first Admin (once) |
| `npm run admin:recover` | Reset an Admin password when nobody can sign in |
| `npm run demo:add` | Add a fictional Navi Mumbai team for demonstrations |
| `npm run demo:more` | Add 10 more doctors to demo data created before they existed |
| `npm run demo:today` | Fill today with demo activity. The team stays on duty until midnight |
| `npm run demo:live` | Put the demo team on duty and keep them moving until Ctrl+C |
| `npm run demo:remove` | Remove the demo data. Do this before real use |

## Status

- [x] Schema, row level security, audit log
- [x] Sign in, account management, session revocation
- [x] Settings: centres, regions, investigations and tariffs, targets, questionnaire, GPS, privacy
- [x] Executives and doctors: profiles, assignment, visit plans, imports, referral links and QR codes
- [x] Executive module: work day, GPS, geofencing, visits, calls, follow-ups
- [x] Visit planner for Admin and executives, with drag and drop, a doctor list and suggested visits
- [x] Dashboard, live tracking, executive profiles, route history
- [x] Public referral page and doctor module
- [x] Referral management, billing, payments, booking import
- [x] Reports with CSV and Excel export
- [ ] Connected to the live Supabase project
- [ ] Deployed to Vercel and checked on real phones
- [ ] Privacy review before real patient data is entered, including that executives see the names, tests and revenue of patients credited to them

## Known limitations

- **Tracking stops when the phone is locked or the page is in the background.** Browsers do not allow otherwise. The app keeps the screen awake where it can, and shows "Location unavailable" rather than an old position as live.
- **Recorded distance is GPS-derived**, not road distance, and is lower than the true distance if there are gaps.
- **The return trip is an estimate**: a straight line with a road allowance, unless `ROUTING_BASE_URL` is set.
- **Map tiles come from OpenStreetMap's free public service**, which suits a small team. Heavy use needs a commercial provider.
- **There are no push notifications.** Arrival prompts and new referrals appear inside the open app.
- **Voice typing** uses the speech service of the browser (Google in Chrome, Apple in Safari), in Indian English. Speech, including anything said about a patient, is processed by that company, so cover it in the privacy review. The button is hidden in browsers without this service.
- **GPS can be faked** by a determined user, as with any browser app.
- **Each doctor link shows that centre's standard tariffs** to anyone who has the link, including the executive who shares it.
