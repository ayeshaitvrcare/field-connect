-- Identity helpers, audit trail, integrity triggers and row level security.
--
-- Access model: only Admins can read or write tables directly. Executives and
-- doctors have no table access at all; they use the narrow functions in 0003,
-- each of which returns only what that person may see.

create function app.role() returns public.account_role
language sql stable security definer set search_path = public, app, pg_temp as $$
  select p.role
  from profiles p
  join app.sessions s on s.user_id = p.user_id and s.revoked_at is null
    and s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
  where p.user_id = auth.uid() and p.is_active
    and (p.role <> 'executive' or exists (select 1 from executives e where e.user_id = p.user_id and e.is_active))
    and (p.role <> 'doctor' or exists (select 1 from doctors d where d.user_id = p.user_id and d.is_active))
$$;

create function app.is_admin() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(app.role() = 'admin', false)
$$;

create function app.require_admin() returns void
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  if not app.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
end $$;

create function app.require_executive() returns uuid
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  if app.role() is distinct from 'executive' then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return (select id from executives where user_id = auth.uid());
end $$;

create function app.require_doctor() returns uuid
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  if app.role() is distinct from 'doctor' then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return (select id from doctors where user_id = auth.uid());
end $$;

-- ---------------------------------------------------------------- audit
-- Records who changed which fields. Values are kept only for tables holding no
-- patient, contact or residential information.
create function app.audit() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end;
  changed jsonb;
begin
  select jsonb_object_agg(k, case when tg_argv[0] = 'values'
           then jsonb_build_object('from', o -> k, 'to', n -> k) else 'true'::jsonb end)
    into changed
  from (select jsonb_object_keys(o || n) k) x
  where (o -> k) is distinct from (n -> k);
  if tg_op = 'UPDATE' and changed is null then return null; end if;
  insert into audit_logs (actor, action, entity, entity_id, detail)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(n ->> 'id', o ->> 'id', n ->> 'user_id', o ->> 'user_id'),
          case when tg_op = 'UPDATE' then changed end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['app_settings', 'regions', 'territories', 'centres', 'doctor_groups',
    'investigation_categories', 'investigation_subcategories', 'investigations', 'tariffs',
    'questionnaire_questions', 'doctor_assignments', 'profiles'] loop
    execute format('create trigger audit after insert or update or delete on public.%I
      for each row execute function app.audit(''values'')', t);
  end loop;
  foreach t in array array['executives', 'executive_start_locations', 'doctors', 'doctor_locations',
    'doctor_requests', 'doctor_referral_links', 'visit_plans', 'referrals', 'referral_items', 'payments',
    'booking_imports'] loop
    execute format('create trigger audit after insert or update or delete on public.%I
      for each row execute function app.audit(''fields'')', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- integrity
create function app.freeze_referral() returns trigger
language plpgsql set search_path = public, app, pg_temp as $$
begin
  if (new.reference, new.source, new.doctor_id, new.executive_id, new.centre_id, new.region_id,
      new.territory_id, new.referred_at)
     is distinct from
     (old.reference, old.source, old.doctor_id, old.executive_id, old.centre_id, old.region_id,
      old.territory_id, old.referred_at) then
    raise exception 'Referral attribution cannot be changed';
  end if;
  return new;
end $$;
create trigger freeze_history before update on public.referrals for each row execute function app.freeze_referral();

create function app.freeze_item() returns trigger
language plpgsql set search_path = public, app, pg_temp as $$
begin
  if (new.referral_id, new.investigation_id, new.investigation_name, new.centre_id, new.tariff_id, new.tariff_amount)
     is distinct from
     (old.referral_id, old.investigation_id, old.investigation_name, old.centre_id, old.tariff_id, old.tariff_amount) then
    raise exception 'A referral tariff snapshot cannot be changed';
  end if;
  return new;
end $$;
create trigger freeze_history before update on public.referral_items for each row execute function app.freeze_item();

create function app.freeze_tariff() returns trigger
language plpgsql set search_path = public, app, pg_temp as $$
begin
  if (to_jsonb(new) - 'is_active') is distinct from (to_jsonb(old) - 'is_active') then
    raise exception 'Tariff history cannot be edited. Add a new effective-dated tariff instead.';
  end if;
  return new;
end $$;
create trigger freeze_history before update on public.tariffs for each row execute function app.freeze_tariff();

-- A territory must belong to the region stored beside it.
create function app.check_territory() returns trigger
language plpgsql set search_path = public, app, pg_temp as $$
begin
  if new.territory_id is not null then
    select region_id into new.region_id from territories where id = new.territory_id;
  end if;
  return new;
end $$;
create trigger territory before insert or update on public.centres for each row execute function app.check_territory();
create trigger territory before insert or update on public.executives for each row execute function app.check_territory();
create trigger territory before insert or update on public.doctors for each row execute function app.check_territory();

-- An active doctor gets a referral link once a centre is mapped. A link revoked
-- by the Admin is not silently recreated.
create function app.ensure_referral_link() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.is_active and new.centre_id is not null
     and not exists (select 1 from doctor_referral_links where doctor_id = new.id) then
    insert into doctor_referral_links (doctor_id) values (new.id);
  end if;
  return null;
end $$;
create trigger referral_link after insert or update on public.doctors
  for each row execute function app.ensure_referral_link();

-- ---------------------------------------------------------------- RLS
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy admin_read on public.%I for select to authenticated
      using ((select app.is_admin()))', t);
  end loop;
  -- Master data the Admin edits directly. Everything else changes only through
  -- functions that apply the business rules.
  foreach t in array array['app_settings', 'regions', 'territories', 'centres', 'doctor_groups',
    'investigation_categories', 'investigation_subcategories', 'investigations', 'tariffs',
    'questionnaire_questions', 'executives', 'executive_start_locations',
    'doctor_locations', 'visit_plans'] loop
    execute format('create policy admin_insert on public.%I for insert to authenticated
      with check ((select app.is_admin()))', t);
    execute format('create policy admin_update on public.%I for update to authenticated
      using ((select app.is_admin())) with check ((select app.is_admin()))', t);
  end loop;
  foreach t in array array['regions', 'territories', 'doctor_groups', 'investigation_categories',
    'investigation_subcategories', 'executive_start_locations', 'visit_plans'] loop
    execute format('create policy admin_delete on public.%I for delete to authenticated
      using ((select app.is_admin()))', t);
  end loop;
end $$;
