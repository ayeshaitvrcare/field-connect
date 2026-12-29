# Architecture

```
Browser (React PWA) ── signed-in reads and actions ──> Supabase (PostgREST + Postgres, RLS)
        └───────────── /api/* ──> server/app.ts on Vercel ── secret key ──> Supabase
```

Most requests go directly from the browser to Supabase, where the database decides what is allowed. The server handles only what the browser cannot be trusted with: signing in, creating accounts, resetting passwords, public referrals, and the daily retention job.

## Layout

| Path | Contents |
|---|---|
| `supabase/migrations/` | Schema, security, business rules and analytics, in SQL |
| `server/app.ts` | The API. `api/index.ts` exposes it on Vercel; `vite.config.ts` serves it locally |
| `src/admin`, `src/executive`, `src/doctor`, `src/referral` | One folder per module |
| `src/planner` | The visit planner used by both Admin and executives. `plan.ts` holds the reordering and suggestion rules |
| `src/ui`, `src/lib` | Shared components; data access, formatting, files, sign-in |
| `tests/` | Runs the real migrations on an in-process Postgres |

## Access control

- **Admins** read tables through row level security. They edit master data directly; referrals, payments, visits and assignments change only through functions that enforce the rules.
- **Executives and doctors have no table access.** They call narrow functions that derive their identity from the session. Executives see patient names, investigations and revenue only for referrals credited to them, through `my_referrals`, by the owner's decision of 29 December 2026. It returns no phone numbers or clinical notes, and no other executive function returns patient or financial fields.
- **The public** can reach nothing in the database. The referral page goes through the server, which applies rate limits.

`0006_grants.sql` revokes everything and then lists what is allowed. **A migration that adds a function must revoke it from `public` and `anon` and grant it deliberately**, because Postgres opens new functions to everyone. A test fails if this is missed.

## Sign-in and sessions

Usernames map to a random internal address that is never shown. The server checks the password with Supabase Auth and records the session in `app.sessions`. The person chooses Admin, Executive or Doctor, and the server refuses an account of another type. Sessions stay signed in on that device until sign-out, deactivation or a password reset. Every database call checks that record, so a password reset, a deactivation or a sign-out takes effect immediately, not when the token expires. A token obtained by signing in to Supabase directly has no access, so the login rate limit cannot be bypassed.

## Location

- Points are collected only while a work session is open, buffered on the phone, and sent in batches.
- The database drops inaccurate, duplicate, out-of-order and implausible readings, and ignores movement while standing still.
- Positions within 200 m of home are withheld from the live map, dashboard and routes.
- A day left open is closed at its last recorded activity.

## Offline and caching

The service worker stores only the app's own static files. API responses and patient data are never cached. The one thing kept on a phone is the executive's own unsent GPS points.
