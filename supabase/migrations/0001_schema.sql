-- Thyrocare Field Connect: tables, constraints and indexes.
-- The "app" schema holds internals and is never exposed through the Data API.
create schema if not exists app;

create type public.account_role as enum ('admin', 'executive', 'doctor');
create type public.work_status as enum
  ('travelling', 'arrived', 'waiting', 'in_meeting', 'meeting_completed', 'on_break', 'day_completed');
create type public.visit_outcome as enum ('met_doctor', 'met_staff', 'unavailable', 'postponed', 'telephone');
create type public.referral_status as enum
  ('received', 'contacted', 'booked', 'arrived', 'completed', 'cancelled', 'lost');
create type public.referral_source as enum ('portal', 'doctor_login', 'admin');
create type public.payment_kind as enum ('payment', 'refund', 'adjustment');

create function app.ist_date(ts timestamptz) returns date
language sql immutable parallel safe as $$ select (ts at time zone 'Asia/Kolkata')::date $$;
create function app.today() returns date language sql stable as $$ select app.ist_date(now()) $$;

-- Great-circle distance in metres.
create function app.dist_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable parallel safe as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

-- ---------------------------------------------------------------- accounts
create table public.organisation (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  singleton boolean not null default true unique check (singleton)
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.account_role not null,
  username text not null check (username ~ '^[a-z0-9._-]{3,40}$'),
  full_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

-- Every login made through our server is registered here. A token whose session
-- is missing or revoked has no access, whatever its expiry says.
create table app.sessions (
  session_id uuid primary key,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index on app.sessions (user_id) where revoked_at is null;

create table app.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);

-- ---------------------------------------------------------------- settings
create table public.app_settings (
  id boolean primary key default true check (id),
  geofence_radius_m int not null default 100 check (geofence_radius_m between 20 and 2000),
  gps_interval_s int not null default 30 check (gps_interval_s between 10 and 600),
  gps_max_accuracy_m int not null default 75 check (gps_max_accuracy_m between 10 and 1000),
  stale_after_s int not null default 180 check (stale_after_s between 30 and 3600),
  return_road_factor numeric(3,2) not null default 1.30 check (return_road_factor between 1 and 3),
  location_retention_days int not null default 180 check (location_retention_days >= 7),
  patient_retention_days int check (patient_retention_days >= 30),
  working_days int[] not null default '{1,2,3,4,5,6}',  -- ISO: Monday = 1
  work_start time not null default '09:30',
  work_end time not null default '18:30',
  daily_visit_target int not null default 8 check (daily_visit_target >= 0),
  weekly_visit_target int not null default 48 check (weekly_visit_target >= 0),
  monthly_visit_target int not null default 200 check (monthly_visit_target >= 0),
  classification_days int not null default 90 check (classification_days between 7 and 730),
  updated_at timestamptz not null default now()
);

create table public.regions (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create unique index on public.regions (lower(name));

create table public.territories (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  name text not null
);
create unique index on public.territories (region_id, lower(name));

create table public.centres (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  address text,
  city text,
  region_id uuid references public.regions (id),
  territory_id uuid references public.territories (id),
  latitude float8 check (latitude between -90 and 90),
  longitude float8 check (longitude between -180 and 180),
  contact text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null))
);
create unique index on public.centres (lower(code));

-- Doctor groups (A, B, C ...) are defined by the Admin; none exist by default.
create table public.doctor_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  min_referrals int not null unique check (min_referrals >= 0),
  visits_per_month numeric(4,1) not null check (visits_per_month > 0)
);

-- ---------------------------------------------------------------- people
create sequence app.executive_code_seq;
create table public.executives (
  id uuid primary key default gen_random_uuid(),
  code text not null default 'EXE-' || lpad(nextval('app.executive_code_seq')::text, 4, '0'),
  user_id uuid unique references public.profiles (user_id) on delete set null,
  full_name text not null,
  phone text,
  centre_id uuid references public.centres (id),
  region_id uuid references public.regions (id),
  territory_id uuid references public.territories (id),
  work_start time,
  work_end time,
  working_days int[],
  daily_visit_target int check (daily_visit_target >= 0),
  weekly_visit_target int check (weekly_visit_target >= 0),
  monthly_visit_target int check (monthly_visit_target >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index on public.executives (lower(code));

-- The assigned centre is an authorised start location implicitly.
create table public.executive_start_locations (
  id uuid primary key default gen_random_uuid(),
  executive_id uuid not null references public.executives (id) on delete cascade,
  kind text not null check (kind in ('home', 'other')),
  label text not null,
  address text,
  latitude float8 not null check (latitude between -90 and 90),
  longitude float8 not null check (longitude between -180 and 180)
);
create unique index on public.executive_start_locations (executive_id) where kind = 'home';
create index on public.executive_start_locations (executive_id);

create sequence app.doctor_code_seq;
create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  code text not null default 'DOC-' || lpad(nextval('app.doctor_code_seq')::text, 5, '0'),
  user_id uuid unique references public.profiles (user_id) on delete set null,
  name text not null,
  qualification text,
  speciality text,
  phone text,
  region_id uuid references public.regions (id),
  territory_id uuid references public.territories (id),
  centre_id uuid references public.centres (id),
  visits_per_month numeric(4,1) check (visits_per_month > 0),
  engagement_status text not null default 'new'
    check (engagement_status in ('new', 'engaged', 'needs_attention', 'dormant')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index on public.doctors (lower(code));
create index on public.doctors (centre_id);

create table public.doctor_locations (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id) on delete cascade,
  clinic_name text not null,
  address text,
  latitude float8 check (latitude between -90 and 90),
  longitude float8 check (longitude between -180 and 180),
  is_primary boolean not null default false,
  is_active boolean not null default true,
  check ((latitude is null) = (longitude is null))
);
create unique index on public.doctor_locations (doctor_id) where is_primary;
create index on public.doctor_locations (doctor_id);

-- Assignment history. At most one open row per doctor: the current executive.
create table public.doctor_assignments (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id),
  executive_id uuid not null references public.executives (id),
  priority int not null default 2 check (priority between 1 and 3),  -- 1 = high
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  check (ends_at is null or ends_at >= starts_at)
);
create unique index on public.doctor_assignments (doctor_id) where ends_at is null;
create index on public.doctor_assignments (executive_id) where ends_at is null;
create index on public.doctor_assignments (doctor_id, starts_at);

create table public.doctor_requests (
  id uuid primary key default gen_random_uuid(),
  executive_id uuid not null references public.executives (id),
  name text not null,
  qualification text,
  speciality text,
  phone text,
  clinic_name text not null,
  address text,
  latitude float8 check (latitude between -90 and 90),
  longitude float8 check (longitude between -180 and 180),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text,
  doctor_id uuid references public.doctors (id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index on public.doctor_requests (status);

create table public.doctor_referral_links (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id) on delete cascade,
  -- Two v4 UUIDs: 244 bits from Postgres's cryptographic random source.
  token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index on public.doctor_referral_links (doctor_id) where revoked_at is null;

-- ---------------------------------------------------------------- catalogue
create table public.investigation_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create unique index on public.investigation_categories (lower(name));

create table public.investigation_subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.investigation_categories (id) on delete cascade,
  name text not null,
  unique (id, category_id)
);
create unique index on public.investigation_subcategories (category_id, lower(name));

create table public.investigations (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  category_id uuid not null references public.investigation_categories (id),
  subcategory_id uuid,
  is_active boolean not null default true,
  foreign key (subcategory_id, category_id)
    references public.investigation_subcategories (id, category_id)
);
create unique index on public.investigations (lower(code));

-- Append-only price list. The entry in force on a date is the latest active one
-- with effective_from on or before it. is_active = false voids a mistaken entry.
create table public.tariffs (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations (id),
  centre_id uuid not null references public.centres (id),
  amount numeric(12,2) not null check (amount >= 0),
  effective_from date not null default app.today(),
  is_available boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default clock_timestamp()
);
create index on public.tariffs (centre_id, investigation_id, effective_from desc, created_at desc);

-- ---------------------------------------------------------------- field work
create table public.work_sessions (
  id uuid primary key default gen_random_uuid(),
  executive_id uuid not null references public.executives (id),
  work_date date not null default app.today(),
  status public.work_status not null default 'travelling',
  started_at timestamptz not null default now(),
  start_latitude float8,
  start_longitude float8,
  start_place text not null default 'Not verified',
  arrived_at timestamptz,          -- pending geofence arrival, consumed by check-in
  ended_at timestamptz,
  end_latitude float8,
  end_longitude float8,
  auto_closed boolean not null default false,
  distance_m float8 not null default 0,
  return_distance_m float8,
  return_method text check (return_method in ('estimated', 'road_route'))
);
create unique index one_open_session on public.work_sessions (executive_id) where ended_at is null;
create index on public.work_sessions (executive_id, work_date);
create index on public.work_sessions (work_date);

create table public.gps_points (
  session_id uuid not null references public.work_sessions (id) on delete cascade,
  recorded_at timestamptz not null,
  executive_id uuid not null references public.executives (id),
  latitude float8 not null,
  longitude float8 not null,
  accuracy_m real not null,
  primary key (session_id, recorded_at)
);
create index on public.gps_points using brin (recorded_at);

create table public.executive_latest_location (
  executive_id uuid primary key references public.executives (id) on delete cascade,
  session_id uuid not null references public.work_sessions (id) on delete cascade,
  latitude float8 not null,
  longitude float8 not null,
  accuracy_m real not null,
  recorded_at timestamptz not null
);

create table public.executive_status_history (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.work_sessions (id) on delete cascade,
  status public.work_status not null,
  at timestamptz not null default now()
);
create index on public.executive_status_history (session_id, at);

create table public.visit_plans (
  id uuid primary key default gen_random_uuid(),
  executive_id uuid not null references public.executives (id),
  doctor_id uuid not null references public.doctors (id),
  plan_date date not null,
  sort int not null default 0,
  note text,
  unique (executive_id, doctor_id, plan_date)
);
create index on public.visit_plans (executive_id, plan_date);

-- A telephone discussion is stored here with outcome 'telephone' and is never
-- counted as a physical visit. outcome stays null while a visit is open, or if
-- it was closed automatically without being completed.
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.work_sessions (id),
  executive_id uuid not null references public.executives (id),
  doctor_id uuid not null references public.doctors (id),
  location_id uuid references public.doctor_locations (id),
  arrived_at timestamptz,
  checked_in_at timestamptz not null default now(),
  check_in_latitude float8,
  check_in_longitude float8,
  check_in_accuracy_m real,
  check_in_distance_m float8,
  gps_verified boolean not null default false,
  manual_reason text,
  meeting_started_at timestamptz,
  meeting_ended_at timestamptz,
  checked_out_at timestamptz,
  outcome public.visit_outcome,
  notes text,
  next_action text,
  auto_closed boolean not null default false
);
create unique index one_open_visit on public.visits (executive_id) where checked_out_at is null;
create index on public.visits (executive_id, checked_in_at);
create index on public.visits (doctor_id, checked_in_at);
create index on public.visits (session_id);

create table public.questionnaire_questions (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  kind text not null check (kind in ('checkbox', 'dropdown', 'text')),
  options text[] not null default '{}',
  is_required boolean not null default false,
  is_active boolean not null default true,
  sort int not null default 0
);

-- The label is copied so past answers survive later edits to the question.
create table public.visit_answers (
  visit_id uuid not null references public.visits (id) on delete cascade,
  question_id uuid not null references public.questionnaire_questions (id),
  question_label text not null,
  answer text[] not null,
  primary key (visit_id, question_id)
);

create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits (id) on delete cascade,
  doctor_id uuid not null references public.doctors (id),
  executive_id uuid not null references public.executives (id),
  due_date date not null,
  note text,
  completed_at timestamptz
);
create index on public.follow_ups (executive_id, due_date) where completed_at is null;

-- ---------------------------------------------------------------- referrals
create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  source public.referral_source not null,
  submission_key uuid not null unique,
  -- Frozen attribution, protected by a trigger.
  doctor_id uuid not null references public.doctors (id),
  executive_id uuid references public.executives (id),
  centre_id uuid not null references public.centres (id),
  region_id uuid references public.regions (id),
  territory_id uuid references public.territories (id),
  referred_at timestamptz not null default now(),
  -- Patient information.
  patient_name text not null,
  patient_phone text,
  indication text not null,
  instructions text,
  consent boolean not null,
  anonymised_at timestamptz,
  -- Workflow.
  status public.referral_status not null default 'received',
  arrived_at timestamptz,
  completed_at timestamptz,
  review_reason text,
  booking_reference text,
  booking_date date,
  created_by uuid references public.profiles (user_id) on delete set null
);
create unique index on public.referrals (lower(booking_reference)) where booking_reference is not null;
create index on public.referrals (referred_at desc);
create index on public.referrals (doctor_id, referred_at);
create index on public.referrals (executive_id, referred_at);

-- Changing an investigation or centre supersedes the item (is_current = false)
-- and adds a replacement, so the original selection and tariff are retained.
create table public.referral_items (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references public.referrals (id) on delete cascade,
  investigation_id uuid references public.investigations (id),
  investigation_name text not null,
  centre_id uuid not null references public.centres (id),
  tariff_id uuid references public.tariffs (id),
  tariff_amount numeric(12,2),
  billed_amount numeric(12,2) check (billed_amount >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  completed_on date,
  is_current boolean not null default true,
  replaces_item_id uuid references public.referral_items (id),
  created_at timestamptz not null default now()
);
create index on public.referral_items (referral_id);
create index on public.referral_items (completed_on) where is_current;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.referral_items (id),
  kind public.payment_kind not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null default app.today(),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id) on delete set null,
  voided_at timestamptz,
  void_reason text
);
create index on public.payments (item_id);
create index on public.payments (paid_on) where voided_at is null;

create table public.referral_status_history (
  id bigint generated always as identity primary key,
  referral_id uuid not null references public.referrals (id) on delete cascade,
  status public.referral_status not null,
  note text,
  at timestamptz not null default now(),
  changed_by uuid references public.profiles (user_id) on delete set null
);
create index on public.referral_status_history (referral_id, at);

create table public.booking_imports (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id) on delete set null
);

create table public.booking_import_rows (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.booking_imports (id) on delete cascade,
  row_no int not null,
  data jsonb not null,
  state text not null check (state in ('matched', 'review', 'resolved', 'ignored')),
  reason text,
  referral_id uuid references public.referrals (id)
);
create index on public.booking_import_rows (state);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb
);
create index on public.audit_logs (at desc);
