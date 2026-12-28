# Setup

You need Node.js 22 or newer. Nothing here requires a paid plan for development.

## 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and choose **New project**. Use the free plan and the **Mumbai (ap-south-1)** region.
2. Set a strong database password and keep it safe.
3. In **Authentication > Sign In / Providers**, turn **off** "Allow new users to sign up", and leave the **Email** provider **on**. No emails are sent; the app creates every account itself.

## 2. Fill in `.env.local`

```bash
cp .env.example .env.local
```

| Value | Where to find it |
|---|---|
| `VITE_SUPABASE_URL` | Project Settings > Data API (or the **Connect** button) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Project Settings > API Keys, starts with `sb_publishable_` |
| `SUPABASE_SECRET_KEY` | Project Settings > API Keys, starts with `sb_secret_`. Keep private |
| `SUPABASE_DB_URL` | **Connect** > **Session pooler**. Replace the password placeholder with your database password |
| `CRON_SECRET` | Any long random text, for example from `openssl rand -hex 32` |

If the database password contains symbols such as `@`, `#` or `/`, they must be URL-encoded. A password of letters and numbers avoids this.

`.env.local` is ignored by Git. Never send it to anyone or paste it into a chat.

## 3. Create the tables

```bash
npm install
npm run db:migrate
```

It shows the target and asks before changing anything. It refuses to run on a project that already has other tables.

## 4. Create your Admin account

```bash
npm run admin:create
```

You choose the username and password; the password is not shown or stored. The command works only once. If you are ever locked out, use `npm run admin:recover`.

## 5. Run it

```bash
npm run dev
```

Open the address shown. Enter data in this order: regions, centres, investigations and tariffs (or import them), executives, doctors.

GPS works on `localhost` and on HTTPS sites only, so test the executive module on a phone after deploying.

## 6. GitHub

Create a **private** repository and push the `main` branch:

```bash
git add -A && git commit -m "Thyrocare Field Connect"
gh repo create thyrocare-field-connect --private --source=. --push
```

## 7. Vercel

1. Import the repository at [vercel.com/new](https://vercel.com/new). The settings are detected from `vercel.json`.
2. Add these environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`. Do **not** add `SUPABASE_DB_URL`.
3. Deploy, then open `/api/health`. It should show `{"status":"ok"}`.

Vercel's free plan is for non-commercial use, so real operation needs a paid plan. Supabase pauses free projects that are inactive and does not back them up; review both before launch.

## Before using real patient data

- Complete your privacy review, and set the retention periods in Settings > Privacy and accounts.
- Run through the workflows with fictional records on real phones.
- Turn on database backups.

## Later updates

Pull the new code, run `npm install`, `npm run db:migrate`, then push. Vercel deploys automatically.
