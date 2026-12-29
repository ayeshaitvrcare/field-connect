-- The patients referred to an executive's credit, for tracking their own performance. The project owner chose to
-- show patient names, investigations and revenue here. Phone numbers, indications and instructions are not included.
-- Revenue is what has been collected so far (less refunds and adjustments) from the patients referred in the period.
create function public.my_referrals(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive();
begin
  if p_to - p_from not between 0 and 366 then raise exception 'Choose a period of up to one year'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'doctor_id', r.doctor_id, 'doctor', d.name, 'patient', r.patient_name,
      'investigations', i.names, 'referred_at', r.referred_at, 'status', r.status, 'revenue', coalesce(m.net, 0),
      'expected', case when r.status in ('completed', 'cancelled', 'lost') then 0 else coalesce(i.value, 0) end)
      order by r.referred_at desc), '[]')
    from referrals r join doctors d on d.id = r.doctor_id
    cross join lateral (select string_agg(investigation_name, ', ' order by created_at, investigation_name) names, sum(tariff_amount) value
      from referral_items where referral_id = r.id and is_current) i
    cross join lateral (select sum(case when p.kind = 'payment' then p.amount else -p.amount end) net
      from payments p join referral_items x on x.id = p.item_id where x.referral_id = r.id and p.voided_at is null) m
    where r.executive_id = e and app.ist_date(r.referred_at) between p_from and p_to);
end $$;
revoke all on function public.my_referrals(date, date) from public, anon, authenticated, service_role;
grant execute on function public.my_referrals(date, date) to authenticated;
