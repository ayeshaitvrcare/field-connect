-- Visit planner, shared by the Admin (any executive) and executives (their own schedule only).
-- Extends visit_plans. A visit without a doctor is a named place: a hospital, society, company or camp.
alter table public.visit_plans
  alter column doctor_id drop not null,
  add column category text not null default 'doctor'
    check (category in ('doctor', 'hospital', 'society', 'corporate', 'camp', 'other')),
  add column place_name text,
  add column area text,
  add column plan_time time,          -- null only for plans made before the planner existed
  add column duration_min int not null default 30 check (duration_min between 5 and 480),
  add column purpose text,
  add column priority int not null default 2 check (priority between 1 and 3),
  add column moved_from date,         -- the first planned day, once moved to another day
  add column completed_at timestamptz, -- places only; a doctor visit is completed by its check-in record
  add column created_by uuid references public.profiles (user_id) on delete set null,
  add constraint visit_plans_who check ((category = 'doctor') = (doctor_id is not null) and (doctor_id is not null or place_name is not null)),
  add constraint visit_plans_same_day check (plan_time is null or extract(epoch from plan_time) / 60 + duration_min <= 1440);

-- The executive whose schedule may be used by the caller.
create function app.planner_for(p_executive uuid) returns uuid
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid;
begin
  if app.is_admin() then
    select id into e from executives where id = p_executive;
    if e is null then raise exception 'Choose an executive'; end if;
    return e;
  end if;
  e := app.require_executive();
  if p_executive is not null and p_executive <> e then raise exception 'Not authorised' using errcode = '42501'; end if;
  return e;
end $$;

create function app.minute(t time) returns int language sql immutable as $$ select (extract(epoch from t) / 60)::int $$;

create function app.plan_state(p visit_plans) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
    when p.completed_at is not null then 'completed'
    when exists (select 1 from visits where executive_id = p.executive_id and doctor_id = p.doctor_id
      and checked_out_at is null and app.ist_date(checked_in_at) = p.plan_date) then 'in_progress'
    when exists (select 1 from visits where executive_id = p.executive_id and doctor_id = p.doctor_id
      and outcome <> 'telephone' and app.ist_date(checked_in_at) = p.plan_date) then 'completed'
    when p.plan_date < app.today() then 'missed'
    when p.moved_from is not null then 'rescheduled' else 'scheduled' end
$$;

create function app.plan_label(p visit_plans) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce((select name from doctors where id = p.doctor_id), p.place_name)
$$;

-- The visit that overlaps this time, if any.
create function app.plan_clash(p_exec uuid, p_date date, p_from int, p_minutes int, p_ignore uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.plan_label(p) || ' at ' || to_char(p.plan_time, 'HH12:MI AM') from visit_plans p
  where p.executive_id = p_exec and p.plan_date = p_date and p.plan_time is not null and p.id is distinct from p_ignore
    and app.minute(p.plan_time) < p_from + p_minutes and p_from < app.minute(p.plan_time) + p.duration_min
  order by p.plan_time limit 1
$$;

-- The nearest free time from the one wanted: later the same day first, otherwise earlier.
create function app.free_slot(p_exec uuid, p_date date, p_from int, p_minutes int, p_ignore uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  with h as (select app.minute(coalesce(e.work_start, c.work_start)) s, app.minute(coalesce(e.work_end, c.work_end)) f,
      case when p_date = app.today() then app.minute((now() at time zone 'Asia/Kolkata')::time) else 0 end n
    from executives e cross join app_settings c where e.id = p_exec),
  t as (select p_from x union select s from h union select app.minute(plan_time) + duration_min from visit_plans
    where executive_id = p_exec and plan_date = p_date and plan_time is not null and id is distinct from p_ignore)
  select to_char(time '00:00' + make_interval(mins => x), 'HH24:MI') from t, h
  where x >= s and x + p_minutes <= f and x >= n and app.plan_clash(p_exec, p_date, x, p_minutes, p_ignore) is null
  order by x < p_from, abs(x - p_from) limit 1
$$;

create function public.visit_planner(p_executive uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.planner_for(p_executive); t date := app.today(); nxt uuid;
begin
  if p_to - p_from not between 0 and 61 then raise exception 'Choose a shorter period'; end if;
  -- While the executive is travelling, the next pending visit of today is the one they are on the way to.
  if exists (select 1 from work_sessions where executive_id = e and work_date = t and ended_at is null and status in ('travelling', 'arrived')) then
    select p.id into nxt from visit_plans p where executive_id = e and plan_date = t and app.plan_state(p) in ('scheduled', 'rescheduled')
      order by plan_time nulls last, sort limit 1;
  end if;
  return (select jsonb_build_object('id', x.id, 'name', x.full_name,
      'work_start', to_char(coalesce(x.work_start, c.work_start), 'HH24:MI'), 'work_end', to_char(coalesce(x.work_end, c.work_end), 'HH24:MI'),
      'working_days', coalesce(x.working_days, c.working_days), 'daily_target', coalesce(x.daily_visit_target, c.daily_visit_target),
      'missed_since', (select jsonb_build_object('from', min(p.plan_date), 'count', count(*)) from visit_plans p
        where p.executive_id = e and p.plan_date between t - 14 and t - 1 and app.plan_state(p) = 'missed'),
      'visits', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'category', p.category, 'doctor_id', p.doctor_id,
          'name', app.plan_label(p), 'speciality', d.speciality, 'phone', d.phone, 'clinic', l.clinic_name, 'address', l.address,
          'area', coalesce(p.area, tt.name), 'region', case when p.area is null then r.name end, 'latitude', l.latitude, 'longitude', l.longitude,
          'date', p.plan_date, 'time', to_char(p.plan_time, 'HH24:MI'), 'duration', p.duration_min, 'purpose', p.purpose,
          'priority', p.priority, 'remarks', p.note, 'moved_from', p.moved_from, 'by_admin', coalesce(pr.role = 'admin', false),
          'state', case when p.id = nxt then 'en_route' else app.plan_state(p) end,
          'outcome', (select v.outcome from visits v where v.executive_id = e and v.doctor_id = p.doctor_id and v.outcome <> 'telephone'
            and app.ist_date(v.checked_in_at) = p.plan_date order by v.outcome = 'met_doctor' desc, v.checked_in_at desc limit 1),
          'last_visit', (select app.ist_date(max(v.checked_in_at)) from visits v where v.executive_id = e and v.doctor_id = p.doctor_id
            and v.outcome <> 'telephone' and app.ist_date(v.checked_in_at) < p.plan_date),
          'pending', (select coalesce(f.note, 'Follow up') from follow_ups f where f.executive_id = e and f.doctor_id = p.doctor_id
            and f.completed_at is null order by f.due_date limit 1))
          order by p.plan_date, p.plan_time nulls last, p.sort), '[]')
        from visit_plans p left join doctors d on d.id = p.doctor_id left join doctor_locations l on l.doctor_id = d.id and l.is_primary
        left join territories tt on tt.id = d.territory_id left join regions r on r.id = d.region_id left join profiles pr on pr.user_id = p.created_by
        where p.executive_id = e and p.plan_date between p_from and p_to and (p.plan_date < t or p.doctor_id is null or d.is_active)))
    from executives x cross join app_settings c where x.id = e);
end $$;

-- Everything the visit form and the suggestions choose from.
create function public.planner_options(p_executive uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.planner_for(p_executive); t date := app.today();
begin
  return jsonb_build_object(
    'areas', (select coalesce(jsonb_agg(distinct name), '[]') from territories),
    'places', (select coalesce(jsonb_agg(distinct jsonb_build_object('category', category, 'name', place_name, 'area', area)), '[]')
      from visit_plans where executive_id = e and doctor_id is null),
    'booked', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'doctor_id', p.doctor_id, 'date', p.plan_date, 'time', to_char(p.plan_time, 'HH24:MI'),
        'duration', p.duration_min, 'latitude', l.latitude, 'longitude', l.longitude, 'area', coalesce(p.area, tt.name))), '[]')
      from visit_plans p left join doctors d on d.id = p.doctor_id left join territories tt on tt.id = d.territory_id
      left join doctor_locations l on l.doctor_id = p.doctor_id and l.is_primary where p.executive_id = e and p.plan_date >= t),
    'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'speciality', d.speciality, 'phone', d.phone,
        'clinic', l.clinic_name, 'address', l.address, 'area', tt.name, 'latitude', l.latitude, 'longitude', l.longitude,
        'priority', a.priority, 'group', dg.name, 'visits_per_month', coalesce(d.visits_per_month, dg.visits_per_month),
        'assigned_on', app.ist_date(a.starts_at), 'last_visit', v.last,
        'follow_up_due', (select min(due_date) from follow_ups f where f.executive_id = e and f.doctor_id = d.id and f.completed_at is null),
        'declining', r.before >= 2 and r.recent < r.before * 0.7) order by d.name), '[]')
      from doctor_assignments a join doctors d on d.id = a.doctor_id and d.is_active cross join app_settings c
      left join doctor_locations l on l.doctor_id = d.id and l.is_primary left join territories tt on tt.id = d.territory_id
      left join lateral (select app.ist_date(max(checked_in_at)) last from visits where executive_id = e and doctor_id = d.id and outcome <> 'telephone') v on true
      left join lateral (select count(*) filter (where app.ist_date(referred_at) > t - c.classification_days) n,
          count(*) filter (where app.ist_date(referred_at) > t - 30) recent,
          count(*) filter (where app.ist_date(referred_at) between t - 59 and t - 30) before
        from referrals where doctor_id = d.id) r on true
      left join lateral (select name, visits_per_month from doctor_groups where min_referrals <= r.n order by min_referrals desc limit 1) dg on true
      where a.executive_id = e and a.ends_at is null));
end $$;

-- What was said and promised before, for the executive about to meet the doctor.
create function public.doctor_brief(p_executive uuid, p_doctor uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.planner_for(p_executive);
begin
  return jsonb_build_object(
    'last', (select app.visit_json(v) from visits v where v.executive_id = e and v.doctor_id = p_doctor
      and v.outcome in ('met_doctor', 'met_staff', 'telephone') order by v.checked_in_at desc limit 1),
    'commitments', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'note', coalesce(f.note, 'Follow up'), 'due_date', f.due_date,
        'closed_on', app.ist_date(f.completed_at)) order by f.completed_at desc nulls first, f.due_date), '[]')
      from (select * from follow_ups where executive_id = e and doctor_id = p_doctor order by completed_at desc nulls first, due_date limit 6) f));
end $$;

create function app.require_open_plan(p_id uuid) returns visit_plans
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare p visit_plans;
begin
  select * into p from visit_plans where id = p_id;
  if not found then raise exception 'This visit is no longer in the plan'; end if;
  perform app.planner_for(p.executive_id);
  -- One change at a time for each schedule, so two people cannot book the same slot.
  perform 1 from executives where id = p.executive_id for update;
  select * into p from visit_plans where id = p_id for update;
  if not found then raise exception 'This visit is no longer in the plan'; end if;
  if app.plan_state(p) = 'completed' then raise exception 'A completed visit cannot be changed'; end if;
  if app.plan_state(p) = 'in_progress' then raise exception 'This visit is in progress'; end if;
  return p;
end $$;

-- Adds or updates one visit. When the time is taken nothing is saved: the clash and a free time are returned.
create function public.save_planned_visit(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  e uuid; o visit_plans; n visit_plans; clash text;
begin
  if p ->> 'id' is not null then o := app.require_open_plan((p ->> 'id')::uuid); e := o.executive_id;
  else
    e := app.planner_for((p ->> 'executive_id')::uuid);
    perform 1 from executives where id = e for update;
    if not exists (select 1 from executives where id = e and is_active) then raise exception 'Choose an active executive'; end if;
  end if;
  n := o; n.category := coalesce(p ->> 'category', 'doctor'); n.plan_date := (p ->> 'date')::date; n.plan_time := (p ->> 'time')::time;
  n.duration_min := coalesce((p ->> 'duration')::int, 30); n.priority := coalesce((p ->> 'priority')::int, 2);
  n.purpose := nullif(left(trim(p ->> 'purpose'), 100), ''); n.note := nullif(left(trim(p ->> 'remarks'), 500), '');
  n.doctor_id := case when n.category = 'doctor' then (p ->> 'doctor_id')::uuid end;
  n.place_name := case when n.category <> 'doctor' then nullif(left(trim(p ->> 'place_name'), 120), '') end;
  n.area := case when n.category <> 'doctor' then nullif(left(trim(p ->> 'area'), 80), '') end;
  if n.plan_date is null or n.plan_time is null then raise exception 'Choose the date and time'; end if;
  if n.plan_date < app.today() then raise exception 'Choose today or a later date'; end if;
  if n.category = 'doctor' then
    if n.doctor_id is null then raise exception 'Choose a doctor'; end if;
    if not exists (select 1 from doctor_assignments a join doctors d on d.id = a.doctor_id and d.is_active
        where a.doctor_id = n.doctor_id and a.executive_id = e and a.ends_at is null) then
      raise exception 'This doctor is not assigned to this executive';
    end if;
    if exists (select 1 from visit_plans where executive_id = e and doctor_id = n.doctor_id and plan_date = n.plan_date and id is distinct from o.id) then
      raise exception '% is already planned on this day', (select name from doctors where id = n.doctor_id);
    end if;
  elsif n.place_name is null then raise exception 'Enter the name of the place'; end if;
  clash := app.plan_clash(e, n.plan_date, app.minute(n.plan_time), n.duration_min, o.id);
  if clash is not null then
    return jsonb_build_object('clash', clash, 'free', app.free_slot(e, n.plan_date, app.minute(n.plan_time), n.duration_min, o.id));
  end if;
  if o.id is null then
    insert into visit_plans (executive_id, doctor_id, plan_date, note, category, place_name, area, plan_time, duration_min, purpose, priority, created_by)
    values (e, n.doctor_id, n.plan_date, n.note, n.category, n.place_name, n.area, n.plan_time, n.duration_min, n.purpose, n.priority, auth.uid())
    returning id into n.id;
  else
    update visit_plans set doctor_id = n.doctor_id, plan_date = n.plan_date, note = n.note, category = n.category, place_name = n.place_name,
      area = n.area, plan_time = n.plan_time, duration_min = n.duration_min, purpose = n.purpose, priority = n.priority,
      moved_from = case when n.plan_date <> coalesce(o.moved_from, o.plan_date) then coalesce(o.moved_from, o.plan_date) end where id = o.id;
  end if;
  return jsonb_build_object('id', n.id);
end $$;

-- Moves one or more visits of one schedule together: a drag, a new order for a day, or an undo.
-- p_moves is [{"id", "date", "time"}]. A single move onto a taken time returns the clash and a free time.
create function public.move_planned_visits(p_moves jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare m record; o visit_plans; e uuid; clash text; n int := jsonb_array_length(p_moves);
begin
  if n not between 1 and 50 then raise exception 'Nothing to move'; end if;
  for m in select (x ->> 'id')::uuid id, (x ->> 'date')::date d, (x ->> 'time')::time t from jsonb_array_elements(p_moves) x order by 1 loop
    o := app.require_open_plan(m.id);
    if e is not null and e <> o.executive_id then raise exception 'These visits belong to different executives'; end if;
    e := o.executive_id;
    -- A past day is allowed only to put a missed visit back where it was (undo).
    if m.d is null or (m.d < app.today() and m.d is distinct from o.moved_from) then raise exception 'Choose today or a later date'; end if;
    if exists (select 1 from visit_plans where executive_id = e and doctor_id = o.doctor_id and plan_date = m.d and id <> o.id) then
      raise exception '% is already planned on this day', app.plan_label(o);
    end if;
    if n = 1 and m.t is not null then
      clash := app.plan_clash(e, m.d, app.minute(m.t), o.duration_min, o.id);
      if clash is not null then return jsonb_build_object('clash', clash, 'free', app.free_slot(e, m.d, app.minute(m.t), o.duration_min, o.id)); end if;
    end if;
    update visit_plans set plan_date = m.d, plan_time = m.t,
      moved_from = case when m.d <> coalesce(o.moved_from, o.plan_date) then coalesce(o.moved_from, o.plan_date) end where id = o.id;
  end loop;
  if n > 1 then
    for o in select p.* from visit_plans p join jsonb_array_elements(p_moves) x on (x ->> 'id')::uuid = p.id where p.plan_time is not null loop
      clash := app.plan_clash(e, o.plan_date, app.minute(o.plan_time), o.duration_min, o.id);
      if clash is not null then raise exception 'These visits would overlap with %', clash; end if;
    end loop;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.remove_planned_visit(p_id uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare p visit_plans := app.require_open_plan(p_id);
begin
  if app.plan_state(p) = 'missed' and not app.is_admin() then raise exception 'A missed visit cannot be removed. Reschedule it instead.'; end if;
  delete from visit_plans where id = p.id;
end $$;

-- Saves accepted suggestions together. If the plan has changed meanwhile, none are saved.
create function public.save_planned_visits(p_executive uuid, p_visits jsonb) returns int
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.planner_for(p_executive); x jsonb; r jsonb; n int := 0;
begin
  if jsonb_array_length(p_visits) not between 1 and 300 then raise exception 'There are no visits to save'; end if;
  for x in select * from jsonb_array_elements(p_visits) loop
    r := public.save_planned_visit(x - 'id' || jsonb_build_object('executive_id', e));
    if r ? 'clash' then raise exception 'A suggested time is already taken by %. Regenerate the suggestions and try again.', r ->> 'clash'; end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- A place has no clinic location to check in at, so the executive marks the visit as done on the day.
create function public.complete_place_visit(p_id uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive(); p visit_plans := app.require_open_plan(p_id);
begin
  if p.doctor_id is not null then raise exception 'Check in at the clinic to record this visit'; end if;
  if p.plan_date <> app.today() then raise exception 'Only a visit planned for today can be marked as done'; end if;
  update visit_plans set completed_at = now() where id = p.id;
end $$;

-- Home shows today's plan in time order, including places.
create or replace function public.executive_plan(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'doctor_id', d.id, 'doctor', app.plan_label(p), 'speciality', d.speciality,
      'clinic', coalesce(l.clinic_name, p.area), 'address', l.address, 'latitude', l.latitude, 'longitude', l.longitude, 'note', coalesce(p.note, p.purpose),
      'time', to_char(p.plan_time, 'HH24:MI'), 'priority', least(p.priority, a.priority), 'done', app.plan_state(p) = 'completed')
      order by p.plan_time nulls last, p.sort, a.priority, d.name), '[]')
    from visit_plans p left join doctors d on d.id = p.doctor_id
    left join doctor_assignments a on a.doctor_id = d.id and a.executive_id = e and a.ends_at is null
    left join doctor_locations l on l.doctor_id = d.id and l.is_primary
    where p.executive_id = e and p.plan_date = p_date and (p.doctor_id is null or (d.is_active and a.id is not null)));
end $$;

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where (pronamespace = 'app'::regnamespace and proname in
      ('planner_for', 'minute', 'plan_state', 'plan_label', 'plan_clash', 'free_slot', 'require_open_plan'))
    or (pronamespace = 'public'::regnamespace and proname in ('visit_planner', 'planner_options', 'doctor_brief', 'save_planned_visit',
      'move_planned_visits', 'remove_planned_visit', 'save_planned_visits', 'complete_place_visit')) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    if f::text not like 'app.%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
