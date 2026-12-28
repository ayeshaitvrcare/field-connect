-- Business operations. Every function checks the caller itself.

-- ================================================================ identity
create function public.me() returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('user_id', p.user_id, 'role', p.role, 'username', p.username,
    'full_name', p.full_name, 'organisation', (select name from organisation))
  from profiles p where p.user_id = auth.uid() and app.role() is not null
$$;

-- ---- server only (service role) ----
create function public.srv_rate_limit(p_key text, p_max int, p_window_s int) returns boolean
language sql security definer set search_path = public, app, pg_temp as $$
  insert into app.rate_limits as r (key) values (p_key)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_s) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_s) then now() else r.window_start end
  returning hits <= p_max
$$;

create function public.srv_clear_rate_limit(p_key text) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  delete from app.rate_limits where key = p_key
$$;

-- Maps a username to its internal auth user, only when the account may sign in.
create function public.srv_login_lookup(p_username text) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select u.email::text from profiles p join auth.users u on u.id = p.user_id
  where lower(p.username) = lower(trim(p_username)) and p.is_active
    and (p.role <> 'executive' or exists (select 1 from executives e where e.user_id = p.user_id and e.is_active))
    and (p.role <> 'doctor' or exists (select 1 from doctors d where d.user_id = p.user_id and d.is_active))
$$;

create function public.srv_open_session(p_user uuid, p_session uuid) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  insert into app.sessions (session_id, user_id) values (p_session, p_user);
  insert into audit_logs (actor, action, entity, entity_id) values (p_user, 'sign_in', 'profiles', p_user::text);
$$;

create function public.srv_revoke_sessions(p_user uuid, p_actor uuid, p_reason text) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  update app.sessions set revoked_at = now() where user_id = p_user and revoked_at is null;
  insert into audit_logs (actor, action, entity, entity_id) values (p_actor, p_reason, 'profiles', p_user::text);
$$;

create function public.srv_username_taken(p_username text) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (select 1 from profiles where lower(username) = lower(trim(p_username)))
$$;

create function public.srv_admin_exists() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (select 1 from profiles where role = 'admin')
$$;

create function public.srv_create_profile(p_user uuid, p_role account_role, p_username text,
  p_full_name text, p_link uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  insert into profiles (user_id, role, username, full_name)
  values (p_user, p_role, lower(trim(p_username)), trim(p_full_name));
  if p_role = 'executive' then
    update executives set user_id = p_user where id = p_link and user_id is null;
  elsif p_role = 'doctor' then
    update doctors set user_id = p_user where id = p_link and user_id is null;
  end if;
  if p_role <> 'admin' and not found then
    raise exception 'This profile already has a login or does not exist';
  end if;
  insert into audit_logs (actor, action, entity, entity_id) values (p_actor, 'account_created', 'profiles', p_user::text);
end $$;

create function public.srv_recover_admin(p_username text) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare u uuid;
begin
  update profiles set is_active = true where role = 'admin' and lower(username) = lower(trim(p_username)) returning user_id into u;
  if u is null then raise exception 'No Admin has that username'; end if;
  perform public.srv_revoke_sessions(u, null, 'owner_recovery');
  return u;
end $$;

-- ---- signed-in users ----
create function public.sign_out() returns void
language sql security definer set search_path = public, app, pg_temp as $$
  update app.sessions set revoked_at = now()
  where user_id = auth.uid() and session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
$$;

create function public.set_account_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  if not p_active and p_user = auth.uid() then raise exception 'You cannot deactivate your own account'; end if;
  update profiles set is_active = p_active where user_id = p_user;
  if not found then raise exception 'Account not found'; end if;
  if not p_active then update app.sessions set revoked_at = now() where user_id = p_user and revoked_at is null; end if;
end $$;

-- ================================================================ catalogue helpers
create function app.tariff_on(p_investigation uuid, p_centre uuid, p_date date) returns public.tariffs
language sql stable set search_path = public, app, pg_temp as $$
  select t from tariffs t
  where t.investigation_id = p_investigation and t.centre_id = p_centre and t.is_active and t.effective_from <= p_date
  order by t.effective_from desc, t.created_at desc limit 1
$$;

create function app.executive_on(p_doctor uuid, p_at timestamptz) returns uuid
language sql stable set search_path = public, app, pg_temp as $$
  select executive_id from doctor_assignments
  where doctor_id = p_doctor and starts_at <= p_at and (ends_at is null or ends_at > p_at)
  order by starts_at desc limit 1
$$;

create function app.centre_menu(p_centre uuid, p_date date) returns jsonb
language sql stable set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'category', c.name,
           'subcategory', s.name, 'tariff', t.amount) order by c.name, s.name nulls first, i.name), '[]')
  from investigations i
  join investigation_categories c on c.id = i.category_id
  left join investigation_subcategories s on s.id = i.subcategory_id
  cross join lateral app.tariff_on(i.id, p_centre, p_date) t
  where i.is_active and t.id is not null and t.is_available
$$;

-- ================================================================ referrals
create function app.create_referral(p_doctor uuid, p_source referral_source, p jsonb, p_at timestamptz) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  d doctors; c centres; r referrals; it jsonb; inv investigations; t tariffs;
  key uuid := (p ->> 'submission_key')::uuid;
  v_name text := nullif(trim(regexp_replace(p ->> 'patient_name', '\s+', ' ', 'g')), '');
  v_phone text := nullif(regexp_replace(coalesce(p ->> 'patient_phone', ''), '[^0-9+]', '', 'g'), '');
  reasons text[] := '{}';
  seen uuid[] := '{}';
begin
  if key is null then raise exception 'Missing submission key'; end if;
  -- A repeated submission returns the original referral.
  select * into r from referrals where submission_key = key;
  if found then
    if r.doctor_id <> p_doctor then raise exception 'Invalid submission'; end if;
    return jsonb_build_object('id', r.id, 'reference', r.reference);
  end if;

  select * into d from doctors where id = p_doctor and is_active;
  if not found then raise exception 'This doctor is not active'; end if;
  select * into c from centres where id = d.centre_id and is_active;
  if not found then raise exception 'No active diagnostic centre is mapped to this doctor'; end if;

  if v_name is null or length(v_name) > 120 then raise exception 'Enter the patient''s name'; end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9]{7,15}$' then raise exception 'Enter a valid contact number'; end if;
  if coalesce(trim(p ->> 'indication'), '') = '' then raise exception 'Enter the clinical indication'; end if;
  if length(p ->> 'indication') > 1000 or length(p ->> 'instructions') > 1000 then raise exception 'Text is too long'; end if;
  if (p ->> 'consent')::boolean is distinct from true then raise exception 'Patient authorisation is required'; end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') not between 1 and 10 then
    raise exception 'Select at least one investigation';
  end if;

  if exists (select 1 from referrals x where x.doctor_id = p_doctor and lower(x.patient_name) = lower(v_name)
             and x.referred_at between p_at - interval '24 hours' and p_at + interval '24 hours') then
    reasons := reasons || 'Possible duplicate: same doctor and patient name within 24 hours'::text;
  end if;

  for i in 1..5 loop
    begin
      insert into referrals (reference, source, submission_key, doctor_id, executive_id, centre_id, region_id,
        territory_id, referred_at, patient_name, patient_phone, indication, instructions, consent, created_by)
      values ('TFC-' || to_char(p_at at time zone 'Asia/Kolkata', 'YYMMDD') || '-' ||
                upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
        p_source, key, d.id, app.executive_on(d.id, p_at), c.id, coalesce(d.region_id, c.region_id),
        case when d.region_id is null then c.territory_id else d.territory_id end,
        p_at, v_name, v_phone, trim(p ->> 'indication'), nullif(trim(p ->> 'instructions'), ''), true, auth.uid())
      returning * into r;
      exit;
    exception when unique_violation then
      -- Same key submitted concurrently, or an unlucky reference: look again.
      select * into r from referrals where submission_key = key and doctor_id = p_doctor;
      if found then return jsonb_build_object('id', r.id, 'reference', r.reference); end if;
      if i = 5 then raise; end if;
    end;
  end loop;

  for it in select * from jsonb_array_elements(p -> 'items') loop
    if it ->> 'investigation_id' is not null then
      select * into inv from investigations where id = (it ->> 'investigation_id')::uuid and is_active;
      if not found then raise exception 'An investigation is no longer available'; end if;
      if inv.id = any (seen) then raise exception 'The same investigation was selected twice'; end if;
      seen := seen || inv.id;
      t := app.tariff_on(inv.id, c.id, app.ist_date(p_at));
      if t.id is null or not t.is_available then
        raise exception '% is not available at %', inv.name, c.name;
      end if;
      insert into referral_items (referral_id, investigation_id, investigation_name, centre_id, tariff_id, tariff_amount)
      values (r.id, inv.id, inv.name, c.id, t.id, t.amount);
    else
      if coalesce(trim(it ->> 'manual_name'), '') = '' or length(it ->> 'manual_name') > 160 then
        raise exception 'Enter the investigation name';
      end if;
      insert into referral_items (referral_id, investigation_name, centre_id)
      values (r.id, trim(it ->> 'manual_name'), c.id);
      reasons := reasons || 'Investigation not in catalogue'::text;
    end if;
  end loop;

  update referrals set review_reason = nullif(array_to_string(array(select distinct unnest(reasons)), '; '), '')
  where id = r.id;
  insert into referral_status_history (referral_id, status, at, changed_by) values (r.id, 'received', now(), auth.uid());
  return jsonb_build_object('id', r.id, 'reference', r.reference);
end $$;

create function app.referral_context(p_doctor uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('doctor_name', d.name, 'centre_name', c.name, 'centre_city', c.city,
    'investigations', app.centre_menu(c.id, app.today()))
  from doctors d join centres c on c.id = d.centre_id and c.is_active
  where d.id = p_doctor and d.is_active
$$;

create function app.doctor_for_token(p_token text) returns uuid
language sql stable security definer set search_path = public, app, pg_temp as $$
  select doctor_id from doctor_referral_links where token = p_token and revoked_at is null
$$;

-- Public portal: service role only, so our server's rate limits always apply.
create function public.srv_portal_context(p_token text) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.referral_context(app.doctor_for_token(p_token))
$$;
create function public.srv_portal_submit(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare d uuid := app.doctor_for_token(p_token);
begin
  if d is null then raise exception 'This referral link is not valid'; end if;
  return app.create_referral(d, 'portal', p, now()) - 'id';
end $$;

create function public.admin_referral_context(p_doctor uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  return (select jsonb_build_object('doctor_name', d.name, 'centre_name', c.name, 'centre_city', c.city,
      'investigations', app.centre_menu(c.id, coalesce(p_date, app.today())))
    from doctors d join centres c on c.id = d.centre_id and c.is_active where d.id = p_doctor and d.is_active);
end $$;

create function public.admin_create_referral(p_doctor uuid, p_date date, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  if p_date > app.today() then raise exception 'The referral date cannot be in the future'; end if;
  return app.create_referral(p_doctor, 'admin', p,
    case when p_date = app.today() then now()
         else (p_date + time '23:59') at time zone 'Asia/Kolkata' end);
end $$;

create function public.set_referral_status(p_referral uuid, p_status referral_status, p_note text default null,
  p_date date default null) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare r referrals; d date := coalesce(p_date, app.today());
begin
  perform app.require_admin();
  select * into r from referrals where id = p_referral for update;
  if not found then raise exception 'Referral not found'; end if;
  if r.status = p_status then return; end if;
  if d > app.today() or d < app.ist_date(r.referred_at) then
    raise exception 'The date must be between the referral date and today';
  end if;
  if p_status = 'completed' then
    update referral_items set completed_on = d where referral_id = r.id and is_current and completed_on is null;
  elsif r.status = 'completed' then
    -- Reopening a completed referral undoes its completion.
    update referral_items set completed_on = null where referral_id = r.id and is_current;
  end if;
  update referrals set status = p_status,
    arrived_at = case when p_status in ('arrived', 'completed') then coalesce(arrived_at, now())
                      when p_status in ('received', 'contacted', 'booked') then null else arrived_at end,
    completed_at = case when p_status = 'completed' then now() end
  where id = r.id;
  insert into referral_status_history (referral_id, status, note, changed_by)
  values (r.id, p_status, nullif(trim(p_note), ''), auth.uid());
end $$;

create function public.complete_item(p_item uuid, p_date date) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare i referral_items; r referrals;
begin
  perform app.require_admin();
  select * into i from referral_items where id = p_item and is_current;
  if not found then raise exception 'Investigation not found'; end if;
  select * into r from referrals where id = i.referral_id for update;
  if r.status in ('cancelled', 'lost') then raise exception 'Reopen this referral before completing it'; end if;
  if p_date > app.today() or p_date < app.ist_date(r.referred_at) then
    raise exception 'The completion date must be between the referral date and today';
  end if;
  update referral_items set completed_on = p_date where id = i.id;
  if not exists (select 1 from referral_items where referral_id = r.id and is_current and completed_on is null) then
    perform public.set_referral_status(r.id, 'completed', null, p_date);
  elsif r.status in ('received', 'contacted', 'booked') then
    perform public.set_referral_status(r.id, 'arrived', 'First investigation completed');
  end if;
end $$;

create function public.update_referral(p_referral uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  if coalesce(trim(p ->> 'patient_name'), '') = '' or coalesce(trim(p ->> 'indication'), '') = '' then
    raise exception 'Patient name and indication are required';
  end if;
  update referrals set patient_name = trim(p ->> 'patient_name'),
    patient_phone = nullif(trim(p ->> 'patient_phone'), ''), indication = trim(p ->> 'indication'),
    instructions = nullif(trim(p ->> 'instructions'), ''),
    booking_reference = nullif(trim(p ->> 'booking_reference'), ''),
    booking_date = nullif(p ->> 'booking_date', '')::date
  where id = p_referral;
exception when unique_violation then
  raise exception 'That booking reference is already linked to another referral';
end $$;

create function public.clear_referral_review(p_referral uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  update referrals set review_reason = null where id = p_referral;
end $$;

-- Replaces an item, keeping the original for history. The new tariff is the one
-- in force on the referral date. Payments follow the replacement.
create function app.supersede_item(i referral_items, p_investigation uuid, p_centre uuid, p_on date) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare n uuid; t tariffs; v_name text := i.investigation_name;
begin
  if p_investigation is not null then
    select name into v_name from investigations where id = p_investigation;
    t := app.tariff_on(p_investigation, p_centre, p_on);
    if t.id is null then
      raise exception 'No tariff for % at this centre was in force on %', v_name, to_char(p_on, 'DD Mon YYYY');
    end if;
  end if;
  update referral_items set is_current = false where id = i.id;
  insert into referral_items (referral_id, investigation_id, investigation_name, centre_id, tariff_id,
    tariff_amount, billed_amount, discount, completed_on, replaces_item_id)
  values (i.referral_id, p_investigation, v_name, p_centre, t.id, t.amount, i.billed_amount, i.discount,
    i.completed_on, i.id) returning id into n;
  update payments set item_id = n where item_id = i.id;
  return n;
end $$;

create function public.change_item_investigation(p_item uuid, p_investigation uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare i referral_items; r referrals;
begin
  perform app.require_admin();
  select * into i from referral_items where id = p_item and is_current for update;
  if not found then raise exception 'Investigation not found'; end if;
  if i.investigation_id = p_investigation then return; end if;
  if exists (select 1 from referral_items where referral_id = i.referral_id and is_current
             and investigation_id = p_investigation) then
    raise exception 'This referral already includes that investigation';
  end if;
  select * into r from referrals where id = i.referral_id;
  perform app.supersede_item(i, p_investigation, i.centre_id, app.ist_date(r.referred_at));
end $$;

create function public.change_referral_centre(p_referral uuid, p_centre uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare i referral_items; r referrals;
begin
  perform app.require_admin();
  select * into r from referrals where id = p_referral for update;
  if exists (select 1 from referral_items where referral_id = p_referral and is_current and completed_on is not null) then
    raise exception 'The centre cannot change once an investigation is completed';
  end if;
  for i in select * from referral_items where referral_id = p_referral and is_current and centre_id <> p_centre loop
    perform app.supersede_item(i, i.investigation_id, p_centre, app.ist_date(r.referred_at));
  end loop;
end $$;

create function app.item_net(p_item uuid) returns numeric
language sql stable set search_path = public, app, pg_temp as $$
  select coalesce(sum(case when kind = 'payment' then amount else -amount end), 0)
  from payments where item_id = p_item and voided_at is null
$$;

create function public.set_billing(p_item uuid, p_billed numeric, p_discount numeric) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  if p_billed < 0 or coalesce(p_discount, 0) < 0 then raise exception 'Amounts cannot be negative'; end if;
  perform 1 from referral_items where id = p_item and is_current for update;
  if not found then raise exception 'Investigation not found'; end if;
  if p_billed is not null and app.item_net(p_item) > p_billed then
    raise exception 'More than this amount has already been collected';
  end if;
  update referral_items set billed_amount = p_billed, discount = coalesce(p_discount, 0) where id = p_item;
end $$;

create function public.record_payment(p_item uuid, p_kind payment_kind, p_amount numeric, p_date date, p_note text)
returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare i referral_items; net numeric;
begin
  perform app.require_admin();
  select * into i from referral_items where id = p_item and is_current for update;
  if not found then raise exception 'Investigation not found'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero'; end if;
  if p_date > app.today() then raise exception 'The date cannot be in the future'; end if;
  net := app.item_net(p_item);
  if p_kind = 'payment' and i.billed_amount is not null and net + p_amount > i.billed_amount then
    raise exception 'This payment exceeds the billed amount. Outstanding: ₹%', i.billed_amount - net;
  elsif p_kind <> 'payment' and p_amount > net then
    raise exception 'This exceeds the net amount collected: ₹%', net;
  end if;
  insert into payments (item_id, kind, amount, paid_on, note, created_by)
  values (p_item, p_kind, p_amount, coalesce(p_date, app.today()), nullif(trim(p_note), ''), auth.uid());
end $$;

create function public.void_payment(p_payment uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare p payments;
begin
  perform app.require_admin();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter a reason'; end if;
  select * into p from payments where id = p_payment and voided_at is null;
  if not found then raise exception 'Payment not found'; end if;
  perform 1 from referral_items where id = p.item_id for update;
  if p.kind = 'payment' and app.item_net(p.item_id) - p.amount < 0 then
    raise exception 'Void the related refund or adjustment first';
  end if;
  update payments set voided_at = now(), void_reason = trim(p_reason) where id = p.id;
end $$;

-- ================================================================ booking import
create function app.apply_booking(p_referral uuid, d jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare r referrals; s referral_status := coalesce(nullif(d ->> 'status', '')::referral_status, 'booked');
begin
  update referrals set booking_reference = d ->> 'booking_reference',
    booking_date = nullif(d ->> 'booking_date', '')::date
  where id = p_referral returning * into r;
  -- Imports only move a referral forward, never back.
  if r.status in ('received', 'contacted', 'booked', 'arrived') and s > r.status then
    perform public.set_referral_status(r.id, s, 'Booking import');
  end if;
end $$;

create function public.import_bookings(p_file text, p_rows jsonb, p_commit boolean) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  d jsonb; n int := 0; r referrals; b referrals; imp uuid; st text; why text; ref uuid; out jsonb := '[]';
  seen text[] := '{}'; bk text; phone text;
begin
  perform app.require_admin();
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time'; end if;
  if p_commit then
    insert into booking_imports (file_name, created_by) values (p_file, auth.uid()) returning id into imp;
  end if;
  for d in select * from jsonb_array_elements(p_rows) loop
    n := n + 1; r := null; b := null; ref := null; why := null; st := 'review';
    bk := lower(trim(d ->> 'booking_reference'));
    phone := right(regexp_replace(coalesce(d ->> 'patient_phone', ''), '[^0-9]', '', 'g'), 10);
    if coalesce(bk, '') = '' then why := 'Booking reference is missing'; st := 'error';
    elsif bk = any (seen) then why := 'Repeated in this file'; st := 'error';
    elsif coalesce(d ->> 'status', '') not in ('', 'booked', 'arrived', 'completed', 'cancelled') then
      why := 'Status must be booked, arrived, completed or cancelled'; st := 'error';
    elsif coalesce(d ->> 'booking_date', '') !~ '^(\d{4}-\d{2}-\d{2})?$' then
      why := 'Booking date must be YYYY-MM-DD'; st := 'error';
    else
      seen := seen || bk;
      select * into b from referrals where lower(booking_reference) = bk;
      select * into r from referrals where reference = upper(trim(d ->> 'referral_reference'));
      if b.id is not null and (r.id is null or r.id = b.id) then
        st := 'matched'; ref := b.id; why := 'Already linked';
      elsif b.id is not null then
        why := 'Booking reference belongs to a different referral'; ref := b.id;
      elsif r.id is not null and r.booking_reference is not null then
        why := 'Referral already has booking ' || r.booking_reference; ref := r.id;
      elsif r.id is not null and lower(regexp_replace(coalesce(d ->> 'patient_name', r.patient_name), '\W', '', 'g'))
                              <> lower(regexp_replace(r.patient_name, '\W', '', 'g')) then
        why := 'Reference matches but the patient name differs'; ref := r.id;
      elsif r.id is not null then
        st := 'matched'; ref := r.id;
      else
        why := 'No matching referral reference';
        if length(phone) = 10 then
          select id into ref from referrals where right(regexp_replace(patient_phone, '[^0-9]', '', 'g'), 10) = phone
            and booking_reference is null order by referred_at desc limit 1;
          if ref is not null then why := 'Possible match by phone number'; end if;
        end if;
      end if;
    end if;
    if p_commit and st <> 'error' then
      if st = 'matched' then perform app.apply_booking(ref, d); end if;
      insert into booking_import_rows (import_id, row_no, data, state, reason, referral_id)
      values (imp, n, d, st, why, ref);
    end if;
    out := out || jsonb_build_object('row', n, 'state', st, 'message', why);
  end loop;
  return out;
end $$;

create function public.resolve_booking_row(p_row uuid, p_reference text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare b booking_import_rows; r referrals;
begin
  perform app.require_admin();
  select * into b from booking_import_rows where id = p_row and state = 'review' for update;
  if not found then raise exception 'This row is already resolved'; end if;
  if p_reference is null then
    update booking_import_rows set state = 'ignored' where id = p_row; return;
  end if;
  select * into r from referrals where reference = upper(trim(p_reference));
  if not found then raise exception 'No referral has that reference'; end if;
  begin
    perform app.apply_booking(r.id, b.data);
  exception when unique_violation then
    raise exception 'That booking reference is already linked to another referral';
  end;
  update booking_import_rows set state = 'resolved', referral_id = r.id where id = p_row;
end $$;

-- ================================================================ doctors and assignment
create function public.assign_doctor(p_doctor uuid, p_executive uuid, p_priority int default 2) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare a doctor_assignments;
begin
  perform app.require_admin();
  perform 1 from doctors where id = p_doctor for update;
  if p_executive is not null and not exists (select 1 from executives where id = p_executive and is_active) then
    raise exception 'Choose an active executive';
  end if;
  select * into a from doctor_assignments where doctor_id = p_doctor and ends_at is null;
  if a.executive_id = p_executive then
    update doctor_assignments set priority = coalesce(p_priority, priority) where id = a.id; return;
  end if;
  update doctor_assignments set ends_at = now() where id = a.id;
  delete from visit_plans where doctor_id = p_doctor and plan_date >= app.today() and executive_id = a.executive_id;
  if p_executive is not null then
    insert into doctor_assignments (doctor_id, executive_id, priority) values (p_doctor, p_executive, coalesce(p_priority, 2));
  end if;
end $$;

-- Creates or updates a doctor with a primary practice location in one step.
create function public.save_doctor(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare d uuid := nullif(p ->> 'id', '')::uuid;
begin
  perform app.require_admin();
  if coalesce(trim(p ->> 'name'), '') = '' then raise exception 'Enter the doctor''s name'; end if;
  if coalesce(trim(p ->> 'clinic_name'), '') = '' then raise exception 'Enter the clinic or hospital name'; end if;
  if d is null then
    insert into doctors (name) values (trim(p ->> 'name')) returning id into d;
  end if;
  update doctors set name = trim(p ->> 'name'),
    code = coalesce(nullif(trim(p ->> 'code'), ''), code),
    qualification = nullif(trim(p ->> 'qualification'), ''), speciality = nullif(trim(p ->> 'speciality'), ''),
    phone = nullif(trim(p ->> 'phone'), ''), region_id = nullif(p ->> 'region_id', '')::uuid,
    territory_id = nullif(p ->> 'territory_id', '')::uuid, centre_id = nullif(p ->> 'centre_id', '')::uuid,
    visits_per_month = nullif(p ->> 'visits_per_month', '')::numeric,
    engagement_status = coalesce(nullif(p ->> 'engagement_status', ''), engagement_status)
  where id = d;
  update doctor_locations set clinic_name = trim(p ->> 'clinic_name'), address = nullif(trim(p ->> 'address'), ''),
    latitude = nullif(p ->> 'latitude', '')::float8, longitude = nullif(p ->> 'longitude', '')::float8
  where doctor_id = d and is_primary;
  if not found then
    insert into doctor_locations (doctor_id, clinic_name, address, latitude, longitude, is_primary)
    values (d, trim(p ->> 'clinic_name'), nullif(trim(p ->> 'address'), ''),
      nullif(p ->> 'latitude', '')::float8, nullif(p ->> 'longitude', '')::float8, true);
  end if;
  if p ? 'executive_id' then
    perform public.assign_doctor(d, nullif(p ->> 'executive_id', '')::uuid, nullif(p ->> 'priority', '')::int);
  end if;
  return d;
exception when unique_violation then raise exception 'That doctor ID is already in use';
end $$;

create function public.set_doctor_active(p_doctor uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  update doctors set is_active = p_active where id = p_doctor;
  if not p_active then
    update app.sessions set revoked_at = now() where revoked_at is null
      and user_id = (select user_id from doctors where id = p_doctor);
  end if;
end $$;

create function public.replace_referral_link(p_doctor uuid, p_create boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  update doctor_referral_links set revoked_at = now() where doctor_id = p_doctor and revoked_at is null;
  if p_create then
    if not exists (select 1 from doctors where id = p_doctor and is_active and centre_id is not null) then
      raise exception 'The doctor must be active and mapped to a centre';
    end if;
    insert into doctor_referral_links (doctor_id) values (p_doctor);
  end if;
end $$;

create function public.review_doctor_request(p_request uuid, p_approve boolean, p_centre uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare q doctor_requests; d uuid;
begin
  perform app.require_admin();
  select * into q from doctor_requests where id = p_request and status = 'pending' for update;
  if not found then raise exception 'This request was already reviewed'; end if;
  if p_approve then
    d := public.save_doctor(to_jsonb(q) - 'id' || jsonb_build_object('centre_id', p_centre,
      'executive_id', q.executive_id,
      'region_id', (select region_id from executives where id = q.executive_id),
      'territory_id', (select territory_id from executives where id = q.executive_id)));
  end if;
  update doctor_requests set status = case when p_approve then 'approved' else 'rejected' end,
    review_note = nullif(trim(p_note), ''), doctor_id = d, reviewed_at = now() where id = q.id;
  return d;
end $$;

create function app.num_or_error(v text, lo numeric, hi numeric, label text) returns numeric
language plpgsql immutable as $$
declare n numeric;
begin
  if coalesce(trim(v), '') = '' then return null; end if;
  begin n := trim(v)::numeric; exception when others then raise exception '% is not a number', label; end;
  if n not between lo and hi then raise exception '% is out of range', label; end if;
  return n;
end $$;

-- Imports validate every row in its own savepoint. With p_commit = false the
-- same code runs and each row is rolled back, so the preview is exact.
create function public.import_doctors(p_rows jsonb, p_commit boolean) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare d jsonb; n int := 0; out jsonb := '[]'; c uuid; x uuid; rg uuid; tr uuid; ph text; seen text[] := '{}'; k text;
begin
  perform app.require_admin();
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time'; end if;
  for d in select * from jsonb_array_elements(p_rows) loop
    n := n + 1; c := null; x := null; rg := null; tr := null;
    begin
      if coalesce(trim(d ->> 'name'), '') = '' then raise exception 'Doctor name is missing'; end if;
      if coalesce(trim(d ->> 'clinic_name'), '') = '' then raise exception 'Clinic name is missing'; end if;
      ph := right(regexp_replace(coalesce(d ->> 'phone', ''), '[^0-9]', '', 'g'), 10);
      k := lower(trim(d ->> 'name')) || '|' || ph || '|' || lower(trim(d ->> 'clinic_name'));
      if k = any (seen) then raise exception 'Repeated in this file'; end if;
      if exists (select 1 from doctors where lower(code) = lower(trim(d ->> 'code'))) then
        raise exception 'Doctor ID already exists';
      end if;
      if exists (select 1 from doctors q where lower(q.name) = lower(trim(d ->> 'name'))
          and ((ph <> '' and right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 10) = ph)
            or exists (select 1 from doctor_locations l where l.doctor_id = q.id
                       and lower(l.clinic_name) = lower(trim(d ->> 'clinic_name'))))) then
        raise exception 'This doctor already exists';
      end if;
      perform app.num_or_error(d ->> 'latitude', -90, 90, 'Latitude');
      perform app.num_or_error(d ->> 'longitude', -180, 180, 'Longitude');
      if (coalesce(d ->> 'latitude', '') = '') <> (coalesce(d ->> 'longitude', '') = '') then
        raise exception 'Give both latitude and longitude, or neither';
      end if;
      perform app.num_or_error(d ->> 'visits_per_month', 0.1, 60, 'Visits per month');
      if coalesce(trim(d ->> 'centre_code'), '') <> '' then
        select id into c from centres where lower(code) = lower(trim(d ->> 'centre_code')) and is_active;
        if c is null then raise exception 'Unknown centre code'; end if;
      end if;
      if coalesce(trim(d ->> 'executive_code'), '') <> '' then
        select id into x from executives where lower(code) = lower(trim(d ->> 'executive_code')) and is_active;
        if x is null then raise exception 'Unknown executive code'; end if;
      end if;
      if coalesce(trim(d ->> 'region'), '') <> '' then
        select id into rg from regions where lower(name) = lower(trim(d ->> 'region'));
        if rg is null then raise exception 'Unknown region'; end if;
      end if;
      if coalesce(trim(d ->> 'territory'), '') <> '' then
        select id into tr from territories where lower(name) = lower(trim(d ->> 'territory'))
          and (rg is null or region_id = rg) limit 1;
        if tr is null then raise exception 'Unknown territory'; end if;
      end if;
      perform public.save_doctor(d - 'id' || jsonb_build_object('centre_id', c, 'executive_id', x,
        'region_id', rg, 'territory_id', tr));
      if not p_commit then raise exception 'preview' using errcode = 'P0099'; end if;
      out := out || jsonb_build_object('row', n, 'state', 'ok'); seen := seen || k;
    exception
      when sqlstate 'P0099' then out := out || jsonb_build_object('row', n, 'state', 'ok'); seen := seen || k;
      when others then out := out || jsonb_build_object('row', n, 'state', 'error', 'message', sqlerrm);
    end;
  end loop;
  return out;
end $$;

create function public.import_tariffs(p_rows jsonb, p_commit boolean) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare d jsonb; n int := 0; out jsonb := '[]'; c uuid; cat uuid; sub uuid; inv investigations; cur tariffs; eff date; amt numeric; st text;
begin
  perform app.require_admin();
  if jsonb_array_length(p_rows) > 5000 then raise exception 'Import at most 5,000 rows at a time'; end if;
  for d in select * from jsonb_array_elements(p_rows) loop
    n := n + 1; c := null; cat := null; sub := null; inv := null; cur := null; st := 'ok';
    begin
      if coalesce(trim(d ->> 'investigation_code'), '') = '' then raise exception 'Investigation code is missing'; end if;
      if coalesce(trim(d ->> 'investigation_name'), '') = '' then raise exception 'Investigation name is missing'; end if;
      if coalesce(trim(d ->> 'category'), '') = '' then raise exception 'Category is missing'; end if;
      select id into cat from investigation_categories where lower(name) = lower(trim(d ->> 'category'));
      if cat is null then insert into investigation_categories (name) values (trim(d ->> 'category')) returning id into cat; end if;
      if coalesce(trim(d ->> 'subcategory'), '') <> '' then
        select id into sub from investigation_subcategories where category_id = cat and lower(name) = lower(trim(d ->> 'subcategory'));
        if sub is null then
          insert into investigation_subcategories (category_id, name) values (cat, trim(d ->> 'subcategory')) returning id into sub;
        end if;
      end if;
      select * into inv from investigations where lower(code) = lower(trim(d ->> 'investigation_code'));
      if inv.id is null then
        insert into investigations (code, name, category_id, subcategory_id)
        values (trim(d ->> 'investigation_code'), trim(d ->> 'investigation_name'), cat, sub) returning * into inv;
      elsif lower(inv.name) <> lower(trim(d ->> 'investigation_name')) then
        raise exception 'Code already belongs to "%"', inv.name;
      end if;
      if coalesce(trim(d ->> 'centre_code'), '') <> '' then
        select id into c from centres where lower(code) = lower(trim(d ->> 'centre_code'));
        if c is null then raise exception 'Unknown centre code'; end if;
        amt := app.num_or_error(d ->> 'tariff', 0, 9999999, 'Tariff');
        if amt is null then raise exception 'Tariff is missing'; end if;
        begin eff := coalesce(nullif(trim(d ->> 'effective_from'), '')::date, app.today());
        exception when others then raise exception 'Effective date must be YYYY-MM-DD'; end;
        if lower(coalesce(trim(d ->> 'available'), '')) not in ('', 'yes', 'no') then raise exception 'Available must be yes or no'; end if;
        cur := app.tariff_on(inv.id, c, eff);
        if cur.amount = amt and cur.is_available = (lower(coalesce(trim(d ->> 'available'), '')) <> 'no') then st := 'unchanged';
        else
          insert into tariffs (investigation_id, centre_id, amount, effective_from, is_available)
          values (inv.id, c, amt, eff, lower(coalesce(trim(d ->> 'available'), '')) <> 'no');
        end if;
      end if;
      if not p_commit then raise exception 'preview' using errcode = 'P0099'; end if;
      out := out || jsonb_build_object('row', n, 'state', st);
    exception
      when sqlstate 'P0099' then out := out || jsonb_build_object('row', n, 'state', st);
      when others then out := out || jsonb_build_object('row', n, 'state', 'error', 'message', sqlerrm);
    end;
  end loop;
  return out;
end $$;

-- ================================================================ field work
create function app.set_status(p_session uuid, p_status work_status) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  update work_sessions set status = p_status where id = p_session and status <> p_status;
  if found then insert into executive_status_history (session_id, status) values (p_session, p_status); end if;
end $$;

-- Name of the nearest authorised start location within the tolerance.
create function app.authorised_place(p_exec uuid, p_lat float8, p_lng float8) returns text
language sql stable set search_path = public, app, pg_temp as $$
  select label from (
    select case kind when 'home' then 'Home' else label end as label, latitude, longitude
      from executive_start_locations where executive_id = p_exec
    union all
    select c.name, c.latitude, c.longitude from executives e join centres c on c.id = e.centre_id
      where e.id = p_exec and c.latitude is not null) x
  where app.dist_m(latitude, longitude, p_lat, p_lng) <= greatest(200, (select geofence_radius_m from app_settings))
  order by app.dist_m(latitude, longitude, p_lat, p_lng) limit 1
$$;

-- Approved end of day point: home, otherwise the assigned centre.
create function app.endpoint(p_exec uuid, out latitude float8, out longitude float8)
language sql stable set search_path = public, app, pg_temp as $$
  select latitude, longitude from (
    select 1 o, latitude, longitude from executive_start_locations where executive_id = p_exec and kind = 'home'
    union all
    select 2, c.latitude, c.longitude from executives e join centres c on c.id = e.centre_id
      where e.id = p_exec and c.latitude is not null) x order by o limit 1
$$;

create function app.finish_session(s work_sessions, p_at timestamptz, p_auto boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare l executive_latest_location; e record; cfg app_settings;
begin
  select * into cfg from app_settings;
  select * into l from executive_latest_location where session_id = s.id;
  select * into e from app.endpoint(s.executive_id);
  update visits set checked_out_at = greatest(p_at, checked_in_at, meeting_started_at), auto_closed = true,
    meeting_ended_at = case when meeting_started_at is not null then coalesce(meeting_ended_at, greatest(p_at, meeting_started_at)) end
  where session_id = s.id and checked_out_at is null;
  update work_sessions set status = 'day_completed', ended_at = greatest(p_at, started_at), auto_closed = p_auto,
    end_latitude = l.latitude, end_longitude = l.longitude,
    return_distance_m = app.dist_m(l.latitude, l.longitude, e.latitude, e.longitude) * cfg.return_road_factor,
    return_method = case when l.latitude is not null and e.latitude is not null then 'estimated' end
  where id = s.id;
  insert into executive_status_history (session_id, status, at) values (s.id, 'day_completed', greatest(p_at, s.started_at));
end $$;

-- A day left open is closed at its last recorded activity, never at midnight.
create function app.close_stale_sessions(p_exec uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s work_sessions;
begin
  for s in select * from work_sessions where executive_id = p_exec and ended_at is null and work_date < app.today() for update loop
    perform app.finish_session(s, greatest(s.started_at,
      (select recorded_at from executive_latest_location where session_id = s.id),
      (select max(greatest(checked_in_at, meeting_started_at, meeting_ended_at, checked_out_at)) from visits where session_id = s.id)), true);
  end loop;
end $$;

create function app.open_session(p_exec uuid) returns work_sessions
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s work_sessions;
begin
  perform app.close_stale_sessions(p_exec);
  select * into s from work_sessions where executive_id = p_exec and ended_at is null for update;
  if not found then raise exception 'Start your day first'; end if;
  return s;
end $$;

-- Accepts a batch of positions. Drops inaccurate, duplicate, out-of-order and
-- implausible ones; standing still refreshes the last-seen time only.
create function app.ingest_points(s work_sessions, p_points jsonb) returns int
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  cfg app_settings; l executive_latest_location; p record; d float8; dt float8; added float8 := 0; kept int := 0;
  near boolean; last_visit record;
begin
  select * into cfg from app_settings;
  select * into l from executive_latest_location where session_id = s.id;
  for p in
    select (x ->> 'lat')::float8 lat, (x ->> 'lng')::float8 lng, (x ->> 'accuracy')::real acc, (x ->> 'at')::timestamptz at
    from jsonb_array_elements(p_points) x order by 4
  loop
    continue when p.lat is null or p.lng is null or p.at is null or p.acc is null
      or abs(p.lat) > 90 or abs(p.lng) > 180 or p.acc < 0 or p.acc > cfg.gps_max_accuracy_m
      or p.at < s.started_at - interval '1 minute' or p.at > now() + interval '1 minute';
    if l.session_id is null then d := null;
    else
      dt := extract(epoch from p.at - l.recorded_at);
      continue when dt <= 0;
      d := app.dist_m(l.latitude, l.longitude, p.lat, p.lng);
      continue when d > 50 and d / dt > 45;            -- faster than about 160 km/h
      if d < greatest(15, least(p.acc, 40)) then       -- stationary jitter
        l.recorded_at := p.at; continue;
      end if;
    end if;
    insert into gps_points (session_id, recorded_at, executive_id, latitude, longitude, accuracy_m)
    values (s.id, p.at, s.executive_id, p.lat, p.lng, p.acc) on conflict do nothing;
    added := added + coalesce(d, 0); kept := kept + 1;
    l.session_id := s.id; l.latitude := p.lat; l.longitude := p.lng; l.accuracy_m := p.acc; l.recorded_at := p.at;
  end loop;
  if l.session_id is null then return 0; end if;

  insert into executive_latest_location values (s.executive_id, s.id, l.latitude, l.longitude, l.accuracy_m, l.recorded_at)
  on conflict (executive_id) do update set session_id = excluded.session_id, latitude = excluded.latitude,
    longitude = excluded.longitude, accuracy_m = excluded.accuracy_m, recorded_at = excluded.recorded_at;
  if added > 0 then update work_sessions set distance_m = distance_m + added where id = s.id; end if;

  -- Geofence. Arrival never counts as a visit; it only changes the status.
  if s.status in ('travelling', 'arrived') then
    near := exists (select 1 from doctor_assignments a join doctor_locations dl on dl.doctor_id = a.doctor_id
      where a.executive_id = s.executive_id and a.ends_at is null and dl.is_active and dl.latitude is not null
        and app.dist_m(dl.latitude, dl.longitude, l.latitude, l.longitude) <= cfg.geofence_radius_m);
    if near and s.status = 'travelling' then
      update work_sessions set arrived_at = l.recorded_at where id = s.id;
      perform app.set_status(s.id, 'arrived');
    elsif not near and s.status = 'arrived' then
      update work_sessions set arrived_at = null where id = s.id;
      perform app.set_status(s.id, 'travelling');
    end if;
  elsif s.status = 'meeting_completed' then
    select check_in_latitude lat, check_in_longitude lng into last_visit from visits
      where session_id = s.id order by checked_in_at desc limit 1;
    if last_visit.lat is null or app.dist_m(last_visit.lat, last_visit.lng, l.latitude, l.longitude) > cfg.geofence_radius_m then
      perform app.set_status(s.id, 'travelling');
    end if;
  end if;
  return kept;
end $$;

create function public.start_day(p_lat float8, p_lng float8, p_accuracy real) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive(); s work_sessions;
begin
  perform app.close_stale_sessions(e);
  insert into work_sessions (executive_id, start_latitude, start_longitude, start_place)
  values (e, p_lat, p_lng, case when p_lat is null then 'Location not available'
    else coalesce(app.authorised_place(e, p_lat, p_lng), 'Other location') end)
  on conflict do nothing returning * into s;
  if s.id is null then raise exception 'Your day has already started'; end if;
  insert into executive_status_history (session_id, status) values (s.id, 'travelling');
  if p_lat is not null then
    perform app.ingest_points(s, jsonb_build_array(jsonb_build_object('lat', p_lat, 'lng', p_lng, 'accuracy', p_accuracy, 'at', now())));
  end if;
  return s.id;
end $$;

create function public.record_locations(p_points jsonb) returns int
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive();
begin
  if jsonb_array_length(p_points) > 500 then raise exception 'Too many points'; end if;
  return app.ingest_points(app.open_session(e), p_points);
end $$;

create function public.set_break(p_on boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s work_sessions := app.open_session(app.require_executive());
begin
  if p_on and exists (select 1 from visits where session_id = s.id and checked_out_at is null) then
    raise exception 'Finish the current visit first';
  end if;
  perform app.set_status(s.id, case when p_on then 'on_break' else 'travelling' end::work_status);
end $$;

create function public.check_in(p_location uuid, p_lat float8, p_lng float8, p_accuracy real, p_reason text) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  e uuid := app.require_executive(); s work_sessions := app.open_session(e); l doctor_locations; cfg app_settings;
  d float8; ok boolean; v uuid; reason text := nullif(trim(p_reason), '');
begin
  select * into cfg from app_settings;
  select dl.* into l from doctor_locations dl join doctor_assignments a on a.doctor_id = dl.doctor_id
    and a.ends_at is null and a.executive_id = e where dl.id = p_location and dl.is_active;
  if not found then raise exception 'This doctor is not assigned to you'; end if;
  if exists (select 1 from visits where executive_id = e and checked_out_at is null) then
    raise exception 'Finish the current visit first';
  end if;
  d := app.dist_m(l.latitude, l.longitude, p_lat, p_lng);
  ok := coalesce(d <= cfg.geofence_radius_m and p_accuracy <= cfg.gps_max_accuracy_m, false);
  if not ok and reason is null then raise exception 'REASON_REQUIRED'; end if;
  insert into visits (session_id, executive_id, doctor_id, location_id, arrived_at, check_in_latitude, check_in_longitude,
    check_in_accuracy_m, check_in_distance_m, gps_verified, manual_reason)
  values (s.id, e, l.doctor_id, l.id, coalesce(s.arrived_at, now()), p_lat, p_lng, p_accuracy, d, ok,
    case when not ok then reason end) returning id into v;
  update work_sessions set arrived_at = null where id = s.id;
  perform app.set_status(s.id, 'waiting');
  return v;
end $$;

create function app.current_visit(p_exec uuid) returns visits
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v visits;
begin
  select * into v from visits where executive_id = p_exec and checked_out_at is null for update;
  if not found then raise exception 'There is no visit in progress'; end if;
  return v;
end $$;

create function public.start_meeting() returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v visits := app.current_visit(app.require_executive());
begin
  if v.meeting_started_at is not null then raise exception 'The meeting has already started'; end if;
  update visits set meeting_started_at = now() where id = v.id;
  perform app.set_status(v.session_id, 'in_meeting');
end $$;

create function public.end_meeting() returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v visits := app.current_visit(app.require_executive());
begin
  if v.meeting_started_at is null or v.meeting_ended_at is not null then raise exception 'There is no meeting to end'; end if;
  update visits set meeting_ended_at = now() where id = v.id;
  perform app.set_status(v.session_id, 'meeting_completed');
end $$;

create function app.save_visit_result(v visits, p jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare o visit_outcome := (p ->> 'outcome')::visit_outcome; q questionnaire_questions; a text[]; due date;
begin
  if o is null then raise exception 'Choose the visit outcome'; end if;
  if o in ('met_doctor', 'met_staff', 'telephone') then
    for q in select * from questionnaire_questions where is_active order by sort loop
      a := array(select trim(x) from jsonb_array_elements_text(coalesce(p -> 'answers' -> q.id::text, '[]')) x where trim(x) <> '');
      if a = '{}' then
        if q.is_required then raise exception 'Please answer: %', q.label; end if;
        continue;
      end if;
      if q.kind <> 'text' and not a <@ q.options then raise exception 'Invalid answer for: %', q.label; end if;
      if q.kind = 'dropdown' and cardinality(a) > 1 then raise exception 'Choose one answer for: %', q.label; end if;
      insert into visit_answers values (v.id, q.id, q.label, a);
    end loop;
  end if;
  due := nullif(p ->> 'follow_up_date', '')::date;
  if due < app.today() then raise exception 'The follow-up date cannot be in the past'; end if;
  update visits set outcome = o, notes = nullif(left(trim(p ->> 'notes'), 2000), ''),
    next_action = nullif(left(trim(p ->> 'next_action'), 500), ''), checked_out_at = now() where id = v.id;
  if due is not null then
    insert into follow_ups (visit_id, doctor_id, executive_id, due_date, note)
    values (v.id, v.doctor_id, v.executive_id, due, nullif(left(trim(p ->> 'next_action'), 500), ''));
  end if;
end $$;

create function public.check_out(p jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v visits := app.current_visit(app.require_executive());
begin
  if v.meeting_started_at is not null and v.meeting_ended_at is null then raise exception 'End the meeting first'; end if;
  if p ->> 'outcome' = 'met_doctor' and v.meeting_started_at is null then
    raise exception 'Record the meeting before choosing "Doctor met personally"';
  end if;
  perform app.save_visit_result(v, p);
  perform app.set_status(v.session_id, 'meeting_completed');
end $$;

create function public.log_phone_call(p_doctor uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive(); v visits;
begin
  if not exists (select 1 from doctor_assignments where doctor_id = p_doctor and executive_id = e and ends_at is null) then
    raise exception 'This doctor is not assigned to you';
  end if;
  insert into visits (session_id, executive_id, doctor_id, outcome, checked_out_at)
  values ((select id from work_sessions where executive_id = e and ended_at is null and work_date = app.today()),
    e, p_doctor, 'telephone', now()) returning * into v;
  perform app.save_visit_result(v, p || '{"outcome":"telephone"}');
end $$;

create function app.session_summary(p_session uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('session_id', s.id, 'work_date', s.work_date, 'started_at', s.started_at, 'ended_at', s.ended_at,
    'start_place', s.start_place, 'auto_closed', s.auto_closed, 'status', s.status,
    'distance_m', s.distance_m, 'return_distance_m', s.return_distance_m, 'return_method', s.return_method,
    'working_seconds', extract(epoch from coalesce(s.ended_at, now()) - s.started_at)::int) ||
    (select jsonb_build_object(
      'visits', count(*) filter (where outcome <> 'telephone'),
      'unique_doctors', count(distinct doctor_id) filter (where outcome <> 'telephone'),
      'met', count(*) filter (where outcome = 'met_doctor'),
      'unsuccessful', count(*) filter (where outcome in ('unavailable', 'postponed')),
      'calls', count(*) filter (where outcome = 'telephone'),
      'meeting_seconds', coalesce(sum(extract(epoch from meeting_ended_at - meeting_started_at)), 0)::int,
      'follow_ups', (select count(*) from follow_ups f join visits w on w.id = f.visit_id where w.session_id = s.id))
     from visits where session_id = s.id)
  from work_sessions s where s.id = p_session
$$;

create function public.end_day(p_lat float8, p_lng float8, p_accuracy real) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s work_sessions := app.open_session(app.require_executive());
begin
  if exists (select 1 from visits where session_id = s.id and checked_out_at is null) then
    raise exception 'Complete the current visit before ending your day';
  end if;
  if p_lat is not null then
    perform app.ingest_points(s, jsonb_build_array(jsonb_build_object('lat', p_lat, 'lng', p_lng, 'accuracy', p_accuracy, 'at', now())));
  end if;
  perform app.finish_session(s, now(), false);
  return app.session_summary(s.id);
end $$;

-- Optional road routing: the server asks for the end points, then stores the result.
create function public.srv_return_leg(p_session uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('from', jsonb_build_array(s.end_longitude, s.end_latitude),
    'to', jsonb_build_array(e.longitude, e.latitude), 'user_id', x.user_id)
  from work_sessions s join executives x on x.id = s.executive_id cross join lateral app.endpoint(s.executive_id) e
  where s.id = p_session and s.return_method = 'estimated'
$$;
create function public.srv_set_return(p_session uuid, p_metres float8) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  update work_sessions set return_distance_m = p_metres, return_method = 'road_route'
  where id = p_session and return_method = 'estimated'
$$;

create function public.request_doctor(p jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive();
begin
  if coalesce(trim(p ->> 'name'), '') = '' or coalesce(trim(p ->> 'clinic_name'), '') = '' then
    raise exception 'Enter the doctor and clinic names';
  end if;
  insert into doctor_requests (executive_id, name, qualification, speciality, phone, clinic_name, address, latitude, longitude)
  values (e, trim(p ->> 'name'), nullif(trim(p ->> 'qualification'), ''), nullif(trim(p ->> 'speciality'), ''),
    nullif(trim(p ->> 'phone'), ''), trim(p ->> 'clinic_name'), nullif(trim(p ->> 'address'), ''),
    (p ->> 'latitude')::float8, (p ->> 'longitude')::float8);
end $$;

create function public.complete_follow_up(p_id uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  update follow_ups set completed_at = now() where id = p_id and executive_id = app.require_executive() and completed_at is null;
end $$;

-- ================================================================ retention (daily job)
create function public.srv_apply_retention() returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare cfg app_settings; g int; p int := 0; e uuid;
begin
  select * into cfg from app_settings;
  for e in select distinct executive_id from work_sessions where ended_at is null and work_date < app.today() loop
    perform app.close_stale_sessions(e);
  end loop;
  delete from gps_points where recorded_at < now() - make_interval(days => cfg.location_retention_days);
  get diagnostics g = row_count;
  update work_sessions set start_latitude = null, start_longitude = null, end_latitude = null, end_longitude = null
  where work_date < app.today() - cfg.location_retention_days and (start_latitude is not null or end_latitude is not null);
  update visits set check_in_latitude = null, check_in_longitude = null
  where checked_in_at < now() - make_interval(days => cfg.location_retention_days) and check_in_latitude is not null;
  delete from executive_latest_location where recorded_at < now() - make_interval(days => cfg.location_retention_days);
  if cfg.patient_retention_days is not null then
    update referrals set patient_name = 'Removed', patient_phone = null, indication = 'Removed', instructions = null, anonymised_at = now()
    where anonymised_at is null and referred_at < now() - make_interval(days => cfg.patient_retention_days);
    get diagnostics p = row_count;
    update booking_import_rows b set data = data - 'patient_name' - 'patient_phone' from booking_imports i
    where i.id = b.import_id and i.created_at < now() - make_interval(days => cfg.patient_retention_days);
  end if;
  delete from app.rate_limits where window_start < now() - interval '2 days';
  delete from app.sessions where created_at < now() - interval '180 days' and revoked_at is not null;
  return jsonb_build_object('gps_points_deleted', g, 'patients_anonymised', p);
end $$;
