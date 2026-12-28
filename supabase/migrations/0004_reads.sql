-- Read models: scoped feeds for executives and doctors, analytics for Admins.
-- Dates: referrals count by referral date, completions and billing by completion
-- date, collections by payment date.

create function app.near_home(p_exec uuid, p_lat float8, p_lng float8) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (select 1 from executive_start_locations where executive_id = p_exec and kind = 'home'
    and app.dist_m(latitude, longitude, p_lat, p_lng) < 200)
$$;

-- ================================================================ executive module
create function public.executive_home() returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive(); s uuid; t date := app.today();
begin
  perform app.close_stale_sessions(e);
  select id into s from work_sessions where executive_id = e and work_date = t order by (ended_at is null) desc, started_at desc limit 1;
  return (select jsonb_build_object(
    'executive', jsonb_build_object('id', x.id, 'code', x.code, 'name', x.full_name, 'phone', x.phone, 'centre', c.name,
      'region', r.name, 'territory', tt.name,
      'work_start', coalesce(x.work_start, cfg.work_start), 'work_end', coalesce(x.work_end, cfg.work_end),
      'daily_target', coalesce(x.daily_visit_target, cfg.daily_visit_target),
      'monthly_target', coalesce(x.monthly_visit_target, cfg.monthly_visit_target),
      'home', (select jsonb_build_object('address', address, 'latitude', latitude, 'longitude', longitude)
               from executive_start_locations where executive_id = e and kind = 'home')),
    'session', app.session_summary(s),
    'today', (select jsonb_build_object(
        'visits', count(*) filter (where outcome <> 'telephone'), 'met', count(*) filter (where outcome = 'met_doctor'),
        'distance_m', (select coalesce(sum(distance_m), 0) from work_sessions where executive_id = e and work_date = t))
      from visits where executive_id = e and app.ist_date(checked_in_at) = t),
    'month_visits', (select count(*) from visits where executive_id = e and outcome <> 'telephone'
        and app.ist_date(checked_in_at) >= date_trunc('month', t)::date),
    'referrals_today', (select count(*) from referrals where executive_id = e and app.ist_date(referred_at) = t),
    'referrals_month', (select count(*) from referrals where executive_id = e and app.ist_date(referred_at) >= date_trunc('month', t)::date),
    'visit', (select to_jsonb(v) - 'executive_id' || jsonb_build_object('doctor_name', d.name, 'clinic_name', l.clinic_name)
        from visits v join doctors d on d.id = v.doctor_id left join doctor_locations l on l.id = v.location_id
        where v.executive_id = e and v.checked_out_at is null),
    'plan', public.executive_plan(t),
    'follow_ups', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'doctor', d.name, 'doctor_id', d.id,
          'due_date', f.due_date, 'note', f.note) order by f.due_date), '[]')
        from follow_ups f join doctors d on d.id = f.doctor_id where f.executive_id = e and f.completed_at is null),
    'gps', jsonb_build_object('interval_s', cfg.gps_interval_s, 'radius_m', cfg.geofence_radius_m,
        'max_accuracy_m', cfg.gps_max_accuracy_m, 'stale_after_s', cfg.stale_after_s),
    'last_fix_at', (select recorded_at from executive_latest_location where session_id = s),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'label', q.label, 'kind', q.kind,
          'options', q.options, 'required', q.is_required) order by q.sort), '[]') from questionnaire_questions q where q.is_active))
  from executives x cross join app_settings cfg left join centres c on c.id = x.centre_id
    left join regions r on r.id = x.region_id left join territories tt on tt.id = x.territory_id where x.id = e);
end $$;

create function public.executive_plan(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'doctor_id', d.id, 'doctor', d.name, 'speciality', d.speciality,
      'clinic', l.clinic_name, 'address', l.address, 'latitude', l.latitude, 'longitude', l.longitude, 'note', p.note,
      'priority', a.priority,
      'done', exists (select 1 from visits v where v.executive_id = e and v.doctor_id = d.id
        and v.outcome <> 'telephone' and app.ist_date(v.checked_in_at) = p.plan_date))
      order by p.sort, a.priority, d.name), '[]')
    from visit_plans p join doctors d on d.id = p.doctor_id and d.is_active
    join doctor_assignments a on a.doctor_id = d.id and a.executive_id = e and a.ends_at is null
    left join doctor_locations l on l.doctor_id = d.id and l.is_primary
    where p.executive_id = e and p.plan_date = p_date);
end $$;

create function public.executive_doctors() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'qualification', d.qualification,
      'speciality', d.speciality, 'phone', d.phone, 'priority', a.priority,
      'locations', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'clinic', l.clinic_name, 'address', l.address,
          'latitude', l.latitude, 'longitude', l.longitude) order by l.is_primary desc, l.clinic_name), '[]')
          from doctor_locations l where l.doctor_id = d.id and l.is_active),
      'link_token', k.token,
      'last_visit', (select max(checked_in_at) from visits v where v.doctor_id = d.id and v.executive_id = e and v.outcome <> 'telephone'),
      'visits', (select count(*) from visits v where v.doctor_id = d.id and v.executive_id = e and v.outcome <> 'telephone'),
      'referrals', (select count(*) from referrals r where r.doctor_id = d.id and r.executive_id = e)) order by d.name), '[]')
    from doctor_assignments a join doctors d on d.id = a.doctor_id and d.is_active
    left join doctor_referral_links k on k.doctor_id = d.id and k.revoked_at is null and d.centre_id is not null
    where a.executive_id = e and a.ends_at is null);
end $$;

create function app.visit_json(v visits) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', v.id, 'doctor_id', v.doctor_id, 'doctor', d.name, 'clinic', l.clinic_name,
    'arrived_at', v.arrived_at, 'checked_in_at', v.checked_in_at, 'meeting_started_at', v.meeting_started_at,
    'meeting_ended_at', v.meeting_ended_at, 'checked_out_at', v.checked_out_at, 'outcome', v.outcome,
    'gps_verified', v.gps_verified, 'manual_reason', v.manual_reason, 'notes', v.notes, 'next_action', v.next_action,
    'auto_closed', v.auto_closed, 'follow_up_date', (select due_date from follow_ups where visit_id = v.id limit 1),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object('q', question_label, 'a', answer)), '[]') from visit_answers where visit_id = v.id))
  from doctors d left join doctor_locations l on l.id = v.location_id where d.id = v.doctor_id
$$;

create function public.executive_history(p_from date, p_to date, p_doctor uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive();
begin
  return jsonb_build_object(
    'days', (select coalesce(jsonb_agg(app.session_summary(id) order by started_at desc), '[]') from work_sessions
      where executive_id = e and work_date between p_from and p_to),
    'visits', (select coalesce(jsonb_agg(app.visit_json(v) order by v.checked_in_at desc), '[]') from visits v
      where v.executive_id = e and app.ist_date(v.checked_in_at) between p_from and p_to
        and (p_doctor is null or v.doctor_id = p_doctor)));
end $$;

-- ================================================================ doctor module
create function public.doctor_refer_context() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin return app.referral_context(app.require_doctor()); end $$;

create function public.doctor_submit_referral(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin return app.create_referral(app.require_doctor(), 'doctor_login', p, now()) - 'id'; end $$;

create function public.doctor_dashboard(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare d uuid := app.require_doctor();
begin
  return (select jsonb_build_object(
      'doctor', (select name from doctors where id = d),
      'centre', (select c.name from centres c join doctors x on x.centre_id = c.id where x.id = d),
      'link_token', (select token from doctor_referral_links where doctor_id = d and revoked_at is null),
      'referred', count(*), 'arrived', count(*) filter (where r.arrived_at is not null),
      'pending', count(*) filter (where r.status in ('received', 'contacted', 'booked', 'arrived')),
      'completed', coalesce(sum(i.done), 0), 'value', coalesce(sum(i.value), 0),
      'investigations', (select coalesce(jsonb_agg(jsonb_build_object('name', n, 'count', c) order by c desc, n), '[]') from (
          select i2.investigation_name n, count(*) c from referral_items i2 join referrals r2 on r2.id = i2.referral_id
          where r2.doctor_id = d and i2.is_current and app.ist_date(r2.referred_at) between p_from and p_to group by 1) q))
    from referrals r cross join lateral (select count(*) filter (where completed_on is not null) done, sum(tariff_amount) value
      from referral_items where referral_id = r.id and is_current) i
    where r.doctor_id = d and app.ist_date(r.referred_at) between p_from and p_to);
end $$;

create function public.doctor_referrals(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare d uuid := app.require_doctor();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('reference', r.reference, 'patient_name', r.patient_name,
      'patient_phone', case when r.patient_phone is not null then '••••••' || right(r.patient_phone, 4) end,
      'referred_at', r.referred_at, 'status', r.status, 'centre', (select name from centres where id = coalesce(i.centre, r.centre_id)),
      'investigations', i.names, 'tariff', i.value) order by r.referred_at desc), '[]')
    from (select * from referrals where doctor_id = d and app.ist_date(referred_at) between p_from and p_to
          order by referred_at desc limit 500) r
    cross join lateral (select array_agg(investigation_name order by created_at, investigation_name) names,
      sum(tariff_amount) value, (array_agg(centre_id))[1] centre
      from referral_items where referral_id = r.id and is_current) i);
end $$;

-- ================================================================ admin views (respect RLS)
create view public.doctor_directory with (security_invoker = true) as
select d.*, l.id as location_id, l.clinic_name, l.address, l.latitude, l.longitude, c.name as centre_name,
  a.executive_id, a.priority, e.full_name as executive_name, k.token as link_token,
  p.username, p.is_active as login_active, rg.name as region_name, t.name as territory_name
from doctors d
left join doctor_locations l on l.doctor_id = d.id and l.is_primary
left join centres c on c.id = d.centre_id
left join doctor_assignments a on a.doctor_id = d.id and a.ends_at is null
left join executives e on e.id = a.executive_id
left join doctor_referral_links k on k.doctor_id = d.id and k.revoked_at is null
left join profiles p on p.user_id = d.user_id
left join regions rg on rg.id = d.region_id
left join territories t on t.id = d.territory_id;

create view public.referral_directory with (security_invoker = true) as
select r.*, app.ist_date(r.referred_at) as referred_on, d.name as doctor_name, e.full_name as executive_name,
  oc.name as original_centre_name, i.final_centre_id, fc.name as centre_name, i.investigations, i.investigation_ids,
  i.tariff, i.billed, coalesce(m.net, 0) as net_collected
from referrals r
join doctors d on d.id = r.doctor_id
left join executives e on e.id = r.executive_id
join centres oc on oc.id = r.centre_id
left join lateral (
  select string_agg(investigation_name, ', ' order by created_at, investigation_name) as investigations,
    array_agg(investigation_id) filter (where investigation_id is not null) as investigation_ids,
    sum(tariff_amount) as tariff, sum(billed_amount) as billed, (array_agg(centre_id))[1] as final_centre_id
  from referral_items where referral_id = r.id and is_current) i on true
left join centres fc on fc.id = i.final_centre_id
left join lateral (
  select sum(case when p.kind = 'payment' then p.amount else -p.amount end) as net
  from payments p join referral_items x on x.id = p.item_id
  where x.referral_id = r.id and p.voided_at is null) m on true;

create view public.visit_directory with (security_invoker = true) as
select v.*, app.ist_date(v.checked_in_at) as visit_date, d.name as doctor_name, l.clinic_name, e.full_name as executive_name,
  round(extract(epoch from v.meeting_ended_at - v.meeting_started_at) / 60, 1) as meeting_minutes,
  round(extract(epoch from coalesce(v.meeting_started_at, v.checked_out_at) - v.checked_in_at) / 60, 1) as waiting_minutes,
  f.due_date as follow_up_date, f.completed_at as follow_up_done_at,
  (select jsonb_agg(jsonb_build_object('q', question_label, 'a', answer)) from visit_answers where visit_id = v.id) as answers
from visits v
join doctors d on d.id = v.doctor_id
join executives e on e.id = v.executive_id
left join doctor_locations l on l.id = v.location_id
left join lateral (select due_date, completed_at from follow_ups where visit_id = v.id limit 1) f on true;

-- ================================================================ analytics
create function app.scheduled_days(p_exec uuid, p_from date, p_to date) returns int
language sql stable set search_path = public, app, pg_temp as $$
  select count(*)::int from executives e cross join app_settings c
    cross join generate_series(p_from::timestamp, p_to::timestamp, '1 day') g
  where e.id = p_exec and extract(isodow from g)::int = any (coalesce(e.working_days, c.working_days))
$$;

create function public.executive_performance(p_from date, p_to date, p_executive uuid default null)
returns table (executive_id uuid, code text, name text, centre_id uuid, centre_name text, is_active boolean,
  on_duty boolean, status work_status, last_doctor text, latitude float8, longitude float8, near_home boolean,
  last_seen timestamptz, location_stale boolean, working_days int, scheduled_days int, visits int, met int,
  unique_doctors int, unsuccessful int, calls int, meeting_minutes numeric, visit_target int, assigned_doctors int,
  doctors_not_visited int, distance_m float8, return_distance_m float8, referrals int, investigations_completed int,
  tariff_value numeric, net_collections numeric)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
begin
  perform app.require_admin();
  return query
  with v as (select executive_id, doctor_id, outcome, meeting_started_at, meeting_ended_at from visits
      where checked_in_at >= p_from::timestamp at time zone 'Asia/Kolkata'
        and checked_in_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata' and outcome is not null),
  va as (select executive_id, count(*) filter (where outcome <> 'telephone')::int visits,
      count(*) filter (where outcome = 'met_doctor')::int met,
      count(distinct doctor_id) filter (where outcome <> 'telephone')::int uniq,
      count(*) filter (where outcome in ('unavailable', 'postponed'))::int unsuccessful,
      count(*) filter (where outcome = 'telephone')::int calls,
      round(coalesce(sum(extract(epoch from meeting_ended_at - meeting_started_at)), 0) / 60, 1) mins from v group by 1),
  w as (select executive_id, count(distinct work_date)::int days, sum(distance_m) dist, sum(return_distance_m) ret
      from work_sessions where work_date between p_from and p_to group by 1),
  a as (select a.executive_id, count(*)::int n, count(*) filter (where not exists
        (select 1 from v where v.executive_id = a.executive_id and v.doctor_id = a.doctor_id and v.outcome <> 'telephone'))::int missed
      from doctor_assignments a join doctors d on d.id = a.doctor_id and d.is_active where a.ends_at is null group by 1),
  r as (select r.executive_id, count(distinct r.id)::int n, sum(i.tariff_amount) tariff from referrals r
      join referral_items i on i.referral_id = r.id and i.is_current
      where app.ist_date(r.referred_at) between p_from and p_to group by 1),
  c as (select r.executive_id, count(*)::int n from referral_items i join referrals r on r.id = i.referral_id
      where i.is_current and i.completed_on between p_from and p_to group by 1),
  m as (select r.executive_id, sum(case when p.kind = 'payment' then p.amount else -p.amount end) net
      from payments p join referral_items i on i.id = p.item_id join referrals r on r.id = i.referral_id
      where p.voided_at is null and p.paid_on between p_from and p_to group by 1)
  select e.id, e.code, e.full_name, e.centre_id, ce.name, e.is_active, s.id is not null, s.status,
    (select d.name from visits lv join doctors d on d.id = lv.doctor_id where lv.executive_id = e.id
      and lv.outcome is distinct from 'telephone' order by lv.checked_in_at desc limit 1),
    case when not h.near then l.latitude end, case when not h.near then l.longitude end, h.near, l.recorded_at,
    s.id is not null and (l.session_id is distinct from s.id or l.recorded_at < now() - make_interval(secs => cfg.stale_after_s)),
    coalesce(w.days, 0), app.scheduled_days(e.id, p_from, p_to),
    coalesce(va.visits, 0), coalesce(va.met, 0), coalesce(va.uniq, 0), coalesce(va.unsuccessful, 0), coalesce(va.calls, 0),
    coalesce(va.mins, 0),
    app.scheduled_days(e.id, p_from, p_to) * coalesce(e.daily_visit_target, cfg.daily_visit_target),
    coalesce(a.n, 0), coalesce(a.missed, 0), coalesce(w.dist, 0), coalesce(w.ret, 0),
    coalesce(r.n, 0), coalesce(c.n, 0), coalesce(r.tariff, 0), coalesce(m.net, 0)
  from executives e cross join app_settings cfg
  left join centres ce on ce.id = e.centre_id
  left join work_sessions s on s.executive_id = e.id and s.ended_at is null and s.work_date = app.today()
  left join executive_latest_location l on l.executive_id = e.id
  cross join lateral (select app.near_home(e.id, l.latitude, l.longitude) near) h
  left join va on va.executive_id = e.id left join w on w.executive_id = e.id left join a on a.executive_id = e.id
  left join r on r.executive_id = e.id left join c on c.executive_id = e.id left join m on m.executive_id = e.id
  where p_executive is null or e.id = p_executive
  order by e.is_active desc, e.full_name;
end $$;

create function public.executive_targets(p_executive uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  return (select jsonb_build_object(
      'day', jsonb_build_object('target', coalesce(e.daily_visit_target, c.daily_visit_target), 'done', x.d),
      'week', jsonb_build_object('target', coalesce(e.weekly_visit_target, c.weekly_visit_target), 'done', x.w),
      'month', jsonb_build_object('target', coalesce(e.monthly_visit_target, c.monthly_visit_target), 'done', x.m))
    from executives e cross join app_settings c cross join lateral (
      select count(*) filter (where app.ist_date(checked_in_at) = app.today()) d,
        count(*) filter (where app.ist_date(checked_in_at) >= date_trunc('week', app.today())::date) w,
        count(*) filter (where app.ist_date(checked_in_at) >= date_trunc('month', app.today())::date) m
      from visits where executive_id = e.id and outcome <> 'telephone' and checked_in_at > now() - interval '40 days') x
    where e.id = p_executive);
end $$;

-- With p_executive, visits and referrals are those credited to that executive.
create function public.doctor_performance(p_from date, p_to date, p_executive uuid default null)
returns table (doctor_id uuid, code text, name text, speciality text, clinic_name text, is_active boolean,
  executive_id uuid, executive_name text, is_assigned boolean, group_name text, visits int, met int, last_visit date,
  visits_per_month numeric, recommended_per_month numeric, overdue boolean, referrals int, patients_completed int,
  investigations_completed int, tariff_value numeric, billed numeric, net_collections numeric, last_referral date)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
begin
  perform app.require_admin();
  return query
  with v as (select doctor_id, count(*) filter (where app.ist_date(checked_in_at) between p_from and p_to)::int n,
      count(*) filter (where outcome = 'met_doctor' and app.ist_date(checked_in_at) between p_from and p_to)::int met,
      app.ist_date(max(checked_in_at)) last
      from visits where outcome <> 'telephone' and (p_executive is null or executive_id = p_executive) group by 1),
  r as (select r.doctor_id, count(distinct r.id) filter (where app.ist_date(r.referred_at) between p_from and p_to)::int n,
      sum(i.tariff_amount) filter (where app.ist_date(r.referred_at) between p_from and p_to) tariff,
      app.ist_date(max(r.referred_at)) last,
      count(distinct r.id) filter (where i.completed_on between p_from and p_to)::int pc,
      count(*) filter (where i.completed_on between p_from and p_to)::int ic,
      sum(i.billed_amount) filter (where i.completed_on between p_from and p_to) billed
      from referrals r join referral_items i on i.referral_id = r.id and i.is_current
      where p_executive is null or r.executive_id = p_executive group by 1),
  g as (select r.doctor_id, count(*)::int n from referrals r cross join app_settings c
      where app.ist_date(r.referred_at) > app.today() - c.classification_days group by 1),
  m as (select r.doctor_id, sum(case when p.kind = 'payment' then p.amount else -p.amount end) net
      from payments p join referral_items i on i.id = p.item_id join referrals r on r.id = i.referral_id
      where p.voided_at is null and p.paid_on between p_from and p_to and (p_executive is null or r.executive_id = p_executive) group by 1)
  select d.id, d.code, d.name, d.speciality, l.clinic_name, d.is_active, e.id, e.full_name,
    e.id is not null and (p_executive is null or e.id = p_executive), dg.name,
    coalesce(v.n, 0), coalesce(v.met, 0), v.last,
    round(coalesce(v.n, 0) / greatest((p_to - p_from + 1) / 30.4, 1), 1),
    coalesce(d.visits_per_month, dg.visits_per_month),
    d.is_active and coalesce(d.visits_per_month, dg.visits_per_month) is not null
      and app.today() - coalesce(v.last, app.ist_date(coalesce(a.starts_at, d.created_at))) > 30.4 / coalesce(d.visits_per_month, dg.visits_per_month),
    coalesce(r.n, 0), coalesce(r.pc, 0), coalesce(r.ic, 0), coalesce(r.tariff, 0), coalesce(r.billed, 0), coalesce(m.net, 0), r.last
  from doctors d
  left join doctor_locations l on l.doctor_id = d.id and l.is_primary
  left join doctor_assignments a on a.doctor_id = d.id and a.ends_at is null
  left join executives e on e.id = a.executive_id
  left join v on v.doctor_id = d.id left join r on r.doctor_id = d.id left join g on g.doctor_id = d.id left join m on m.doctor_id = d.id
  left join lateral (select name, visits_per_month from doctor_groups where min_referrals <= coalesce(g.n, 0)
    order by min_referrals desc limit 1) dg on true
  where p_executive is null or e.id = p_executive or v.n > 0 or r.n > 0 or r.ic > 0 or m.net <> 0
  order by coalesce(r.n, 0) desc, d.name;
end $$;

-- One set of records grouped four ways. 'total' gives the distinct-patient total,
-- because a patient with two investigations appears in two investigation rows.
create function public.business_performance(p_by text, p_from date, p_to date, p_executive uuid default null,
  p_doctor uuid default null, p_investigation uuid default null, p_centre uuid default null)
returns table (id text, name text, referrals int, arrived int, referrals_completed int, investigations int, tariff_value numeric,
  pipeline_value numeric, patients_completed int, investigations_completed int, billed numeric, collected numeric,
  refunds numeric, adjustments numeric, net_collections numeric)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
begin
  perform app.require_admin();
  if p_by not in ('total', 'executive', 'doctor', 'investigation', 'centre') then raise exception 'Unknown grouping'; end if;
  return query
  with i as (
    select i.*, r.referred_at, r.status, r.arrived_at,
      case p_by when 'total' then 'total' when 'executive' then coalesce(r.executive_id::text, 'none')
        when 'doctor' then r.doctor_id::text when 'centre' then i.centre_id::text
        else coalesce(i.investigation_id::text, 'none') end as k
    from referral_items i join referrals r on r.id = i.referral_id
    where i.is_current and (p_executive is null or r.executive_id = p_executive) and (p_doctor is null or r.doctor_id = p_doctor)
      and (p_investigation is null or i.investigation_id = p_investigation) and (p_centre is null or i.centre_id = p_centre)),
  a as (select k, count(distinct referral_id)::int n, count(distinct referral_id) filter (where arrived_at is not null)::int arr,
      count(distinct referral_id) filter (where status = 'completed')::int done, count(*)::int items, sum(tariff_amount) tariff,
      sum(tariff_amount) filter (where completed_on is null and status in ('received', 'contacted', 'booked', 'arrived')) pipe
      from i where app.ist_date(referred_at) between p_from and p_to group by 1),
  b as (select k, count(distinct referral_id)::int pts, count(*)::int items, sum(billed_amount) billed
      from i where completed_on between p_from and p_to group by 1),
  c as (select i.k, sum(p.amount) filter (where p.kind = 'payment') paid, sum(p.amount) filter (where p.kind = 'refund') refund,
      sum(p.amount) filter (where p.kind = 'adjustment') adj
      from payments p join i on i.id = p.item_id where p.voided_at is null and p.paid_on between p_from and p_to group by 1),
  keys as (select k from a union select k from b union select k from c)
  select keys.k,
    case when keys.k = 'total' then 'Total'
      when keys.k = 'none' then case p_by when 'executive' then 'Unassigned' else 'Not in catalogue' end
      when p_by = 'executive' then (select full_name from executives x where x.id::text = keys.k)
      when p_by = 'doctor' then (select x.name from doctors x where x.id::text = keys.k)
      when p_by = 'centre' then (select x.name from centres x where x.id::text = keys.k)
      else (select x.name from investigations x where x.id::text = keys.k) end,
    coalesce(a.n, 0), coalesce(a.arr, 0), coalesce(a.done, 0), coalesce(a.items, 0), coalesce(a.tariff, 0), coalesce(a.pipe, 0),
    coalesce(b.pts, 0), coalesce(b.items, 0), coalesce(b.billed, 0),
    coalesce(c.paid, 0), coalesce(c.refund, 0), coalesce(c.adj, 0), coalesce(c.paid, 0) - coalesce(c.refund, 0) - coalesce(c.adj, 0)
  from keys left join a on a.k = keys.k left join b on b.k = keys.k left join c on c.k = keys.k
  order by 15 desc, 3 desc, 2;
end $$;

create function public.daily_trend(p_from date, p_to date, p_executive uuid default null)
returns table (day date, visits int, met int, referrals int, net_collections numeric)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  return query
  select g::date,
    (select count(*)::int from visits v where app.ist_date(v.checked_in_at) = g::date and v.outcome <> 'telephone' and (p_executive is null or v.executive_id = p_executive)),
    (select count(*)::int from visits v where app.ist_date(v.checked_in_at) = g::date and v.outcome = 'met_doctor' and (p_executive is null or v.executive_id = p_executive)),
    (select count(*)::int from referrals r where app.ist_date(r.referred_at) = g::date and (p_executive is null or r.executive_id = p_executive)),
    (select coalesce(sum(case when p.kind = 'payment' then p.amount else -p.amount end), 0) from payments p
      join referral_items i on i.id = p.item_id join referrals r on r.id = i.referral_id
      where p.voided_at is null and p.paid_on = g::date and (p_executive is null or r.executive_id = p_executive))
  from generate_series(p_from::timestamp, least(p_to, p_from + 366)::timestamp, '1 day') g;
end $$;
create index on public.visits (app.ist_date(checked_in_at));
create index on public.referrals (app.ist_date(referred_at));

create function public.work_days(p_from date, p_to date, p_executive uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(app.session_summary(s.id) || jsonb_build_object('executive', e.full_name, 'executive_id', e.id)
      order by s.started_at desc), '[]')
    from work_sessions s join executives e on e.id = s.executive_id
    where s.work_date between p_from and p_to and (p_executive is null or s.executive_id = p_executive));
end $$;

-- ================================================================ monitoring
-- Only people on duty today. A position within 200 m of the executive's home is withheld.
create function public.live_executives() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('session_id', s.id, 'executive_id', e.id, 'name', e.full_name,
      'centre_id', e.centre_id, 'centre', c.name, 'status', s.status, 'started_at', s.started_at,
      'location_unavailable', l.recorded_at is null or l.recorded_at < now() - make_interval(secs => cfg.stale_after_s),
      'near_home', h.near, 'latitude', case when not h.near then l.latitude end, 'longitude', case when not h.near then l.longitude end,
      'accuracy_m', l.accuracy_m, 'updated_at', l.recorded_at, 'doctor', v.doctor, 'clinic', v.clinic,
      'meeting_started_at', v.meeting_started_at, 'meeting_ended_at', v.meeting_ended_at, 'visit_open', v.id is not null and v.checked_out_at is null,
      'visits', (select count(*) from visits x where x.session_id = s.id and x.outcome <> 'telephone'),
      'distance_m', s.distance_m) order by e.full_name), '[]')
    from work_sessions s join executives e on e.id = s.executive_id and e.is_active cross join app_settings cfg
    left join centres c on c.id = e.centre_id
    left join executive_latest_location l on l.session_id = s.id
    cross join lateral (select app.near_home(e.id, l.latitude, l.longitude) near) h
    left join lateral (select x.id, d.name doctor, dl.clinic_name clinic, x.meeting_started_at, x.meeting_ended_at, x.checked_out_at
      from visits x join doctors d on d.id = x.doctor_id left join doctor_locations dl on dl.id = x.location_id
      where x.session_id = s.id and x.outcome is distinct from 'telephone' order by x.checked_in_at desc limit 1) v on true
    where s.ended_at is null and s.work_date = app.today());
end $$;

create function public.session_route(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare h executive_start_locations;
begin
  perform app.require_admin();
  select * into h from executive_start_locations where kind = 'home'
    and executive_id = (select executive_id from work_sessions where id = p_session);
  return jsonb_build_object(
    'summary', app.session_summary(p_session),
    'points', (select coalesce(jsonb_agg(jsonb_build_array(latitude, longitude, recorded_at) order by recorded_at), '[]') from gps_points
      where session_id = p_session and (h.id is null or app.dist_m(h.latitude, h.longitude, latitude, longitude) >= 200)),
    'visits', (select coalesce(jsonb_agg(app.visit_json(v) || jsonb_build_object('latitude', coalesce(l.latitude, v.check_in_latitude),
        'longitude', coalesce(l.longitude, v.check_in_longitude)) order by v.checked_in_at), '[]')
      from visits v left join doctor_locations l on l.id = v.location_id where v.session_id = p_session and v.outcome is distinct from 'telephone'));
end $$;
