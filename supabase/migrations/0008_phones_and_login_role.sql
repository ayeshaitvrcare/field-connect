-- Every stored phone number is exactly 10 digits. A +91 or leading 0 is removed.
-- Numbers saved before this rule are checked the next time they are changed.
create function app.clean_phone() returns trigger
language plpgsql set search_path = public, app, pg_temp as $$
declare col text := tg_argv[0]; v text := to_jsonb(new) ->> col; d text;
begin
  if tg_op = 'UPDATE' and v is not distinct from to_jsonb(old) ->> col then return new; end if;
  if coalesce(trim(v), '') = '' then return jsonb_populate_record(new, jsonb_build_object(col, null)); end if;
  d := regexp_replace(v, '[\s()+.-]', '', 'g');
  if d ~ '^91[0-9]{10}$' then d := substr(d, 3); elsif d ~ '^0[0-9]{10}$' then d := substr(d, 2); end if;
  if d !~ '^[1-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit phone number'; end if;
  return jsonb_populate_record(new, jsonb_build_object(col, d));
end $$;

create trigger phone before insert or update on public.executives for each row execute function app.clean_phone('phone');
create trigger phone before insert or update on public.doctors for each row execute function app.clean_phone('phone');
create trigger phone before insert or update on public.doctor_requests for each row execute function app.clean_phone('phone');
create trigger phone before insert or update on public.centres for each row execute function app.clean_phone('contact');
create trigger phone before insert or update on public.referrals for each row execute function app.clean_phone('patient_phone');

-- Lets the server confirm that an account is used from its own sign-in option.
create function public.srv_account_role(p_user uuid) returns account_role
language sql stable security definer set search_path = public, app, pg_temp as $$
  select role from profiles where user_id = p_user
$$;

revoke all on function app.clean_phone(), public.srv_account_role(uuid) from public, anon, authenticated;
grant execute on function public.srv_account_role(uuid) to service_role;
