-- A monthly scan target, and one calculation of progress for the executive and the Admin.
alter table public.app_settings add column monthly_scan_target int not null default 100 check (monthly_scan_target >= 0);
alter table public.executives add column monthly_scan_target int check (monthly_scan_target >= 0);

-- Visit targets count doctors met in person. Scans are completed investigations credited to the executive.
create function app.target_progress(p_executive uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'day', jsonb_build_object('target', coalesce(e.daily_visit_target, c.daily_visit_target), 'done', x.d),
    'week', jsonb_build_object('target', coalesce(e.weekly_visit_target, c.weekly_visit_target), 'done', x.w),
    'month', jsonb_build_object('target', coalesce(e.monthly_visit_target, c.monthly_visit_target), 'done', x.m),
    'scans', jsonb_build_object('target', coalesce(e.monthly_scan_target, c.monthly_scan_target), 'done',
      (select count(*) from referral_items i join referrals r on r.id = i.referral_id where i.is_current and r.executive_id = e.id
        and i.completed_on between date_trunc('month', app.today())::date and app.today())))
  from executives e cross join app_settings c cross join lateral (
    select count(*) filter (where app.ist_date(checked_in_at) = app.today()) d,
      count(*) filter (where app.ist_date(checked_in_at) >= date_trunc('week', app.today())::date) w,
      count(*) filter (where app.ist_date(checked_in_at) >= date_trunc('month', app.today())::date) m
    from visits where executive_id = e.id and outcome = 'met_doctor' and checked_in_at > now() - interval '40 days') x
  where e.id = p_executive
$$;
create or replace function public.executive_targets(p_executive uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  return app.target_progress(p_executive);
end $$;
create function public.my_targets() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  return app.target_progress(app.require_executive());
end $$;
revoke all on function app.target_progress(uuid), public.my_targets() from public, anon, authenticated;
grant execute on function public.my_targets() to authenticated;
