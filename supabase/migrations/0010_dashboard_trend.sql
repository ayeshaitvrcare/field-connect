-- Daily figures for the dashboard, for all executives or those of one centre.
create function public.dashboard_trend(p_from date, p_to date, p_centre uuid default null)
returns table (day date, visits int, met int, referrals int, investigations_completed int, net_collections numeric)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_admin();
  return query
  with ex as (select id from executives where p_centre is null or centre_id = p_centre),
  v as (select app.ist_date(checked_in_at) d, count(*) filter (where outcome <> 'telephone')::int n, count(*) filter (where outcome = 'met_doctor')::int met
      from visits where app.ist_date(checked_in_at) between p_from and p_to and executive_id in (select id from ex) group by 1),
  r as (select app.ist_date(referred_at) d, count(*)::int n from referrals
      where app.ist_date(referred_at) between p_from and p_to and (p_centre is null or executive_id in (select id from ex)) group by 1),
  c as (select i.completed_on d, count(*)::int n from referral_items i join referrals x on x.id = i.referral_id
      where i.is_current and i.completed_on between p_from and p_to and (p_centre is null or x.executive_id in (select id from ex)) group by 1),
  m as (select p.paid_on d, sum(case when p.kind = 'payment' then p.amount else -p.amount end) net
      from payments p join referral_items i on i.id = p.item_id join referrals x on x.id = i.referral_id
      where p.voided_at is null and p.paid_on between p_from and p_to and (p_centre is null or x.executive_id in (select id from ex)) group by 1)
  select g::date, coalesce(v.n, 0), coalesce(v.met, 0), coalesce(r.n, 0), coalesce(c.n, 0), coalesce(m.net, 0)
  from generate_series(p_from::timestamp, least(p_to, p_from + 366)::timestamp, '1 day') g
  left join v on v.d = g::date left join r on r.d = g::date left join c on c.d = g::date left join m on m.d = g::date order by 1;
end $$;
revoke all on function public.dashboard_trend(date, date, uuid) from public, anon, authenticated;
grant execute on function public.dashboard_trend(date, date, uuid) to authenticated;
