# Database

One PostgreSQL database, managed by the numbered files in `supabase/migrations/`. Never edit a file that has been applied; add a new one.

| File | Contents |
|---|---|
| `0001_schema.sql` | Types, tables, constraints, indexes |
| `0002_security.sql` | Identity checks, audit triggers, immutability rules, row level security |
| `0003_operations.sql` | Everything that changes data under business rules |
| `0004_reads.sql` | Executive and doctor feeds, admin views, analytics, monitoring |
| `0005_defaults.sql` | Organisation, settings, default questionnaire |
| `0006_grants.sql` | The complete list of what each role may use |
| `0007_username_at_sign.sql` | Allows `@` in usernames |
| `0008_phones_and_login_role.sql` | 10-digit phone rule on every table; account type check at sign-in |
| `0009_follow_up_needs_meeting.sql` | A follow-up is completed only by meeting the doctor again |
| `0010_dashboard_trend.sql` | Daily figures for the dashboard |
| `0011_scan_target.sql` | Monthly scan target; progress towards targets |
| `0012_visit_planner.sql` | Visit planner: times, purpose, priority and places on `visit_plans`, and its functions |
| `0013_my_referrals.sql` | An executive's own patients and revenue, by referral date |

## Tables

- **Accounts:** `organisation`, `profiles`, `app.sessions`, `app.rate_limits`, `audit_logs`
- **Setup:** `app_settings`, `regions`, `territories`, `centres`, `doctor_groups`, `questionnaire_questions`
- **People:** `executives`, `executive_start_locations`, `doctors`, `doctor_locations`, `doctor_assignments`, `doctor_requests`, `doctor_referral_links`
- **Catalogue:** `investigation_categories`, `investigation_subcategories`, `investigations`, `tariffs`
- **Field work:** `work_sessions`, `gps_points`, `executive_latest_location`, `executive_status_history`, `visit_plans`, `visits`, `visit_answers`, `follow_ups`
- **Referrals:** `referrals`, `referral_items`, `referral_status_history`, `payments`, `booking_imports`, `booking_import_rows`

## Rules the database enforces

- A referral's doctor, executive, centre and date never change after it is created. Neither do an item's tariff and investigation.
- Changing an investigation or centre adds a replacement item and keeps the original. Payments move to the replacement.
- Tariffs are added, never edited. A mistaken entry can only be deactivated.
- A doctor has at most one current executive. Past assignments are kept.
- An executive has at most one open work session and one open visit.
- Planned visits of one executive never overlap. Completed visits cannot be moved or removed. An executive can use only their own schedule.
- Every phone number is exactly 10 digits; a +91 or leading 0 is removed.
- Payments are voided with a reason, never deleted. Refunds cannot exceed what was collected.
- Repeating a submission returns the original referral. The same doctor and patient name within 24 hours is flagged for review.

## What the numbers mean

| Metric | Definition | Dated by |
|---|---|---|
| Doctor visit | A completed physical visit, including unsuccessful attempts. Telephone calls are separate | Check-in |
| Doctor met | A visit with the outcome "Doctor met personally" | Check-in |
| Patients referred | Distinct referrals, however many investigations each has | Referral |
| Tariff value | Sum of current items' standard tariff snapshots | Referral |
| Open pipeline | Tariff value of items not completed, in referrals not cancelled or lost | Referral |
| Investigations completed | Items with a completion date | Completion |
| Final billed | Billed amounts of completed items | Completion |
| Net collections | Payments, less refunds and adjustments, excluding voided entries | Payment |

Totals by executive, doctor, investigation and centre come from the same query and always agree. Patients with several investigations appear in several investigation rows, so that view's total is counted separately. Centre figures use the final centre; the original is kept on the referral.

Dates are Indian Standard Time throughout.

## Retention

A daily job deletes GPS history after the configured period and, if set, removes patient names, numbers and clinical text while keeping the figures. Both are permanent.
