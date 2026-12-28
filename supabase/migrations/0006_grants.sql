-- Nothing is reachable unless listed here. Re-run the first block's logic in any
-- later migration that adds functions: Postgres grants EXECUTE to PUBLIC by default.
do $$
declare f regprocedure; n text;
begin
  revoke all on all tables in schema public from anon, authenticated;
  revoke all on all sequences in schema public from anon, authenticated;
  for f, n in select p.oid::regprocedure, p.proname from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace)
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    if n like 'srv\_%' then execute format('grant execute on function %s to service_role', f);
    elsif f::text not like 'app.%' and (select pronamespace from pg_proc where oid = f) = 'public'::regnamespace then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;
-- Needed by policies, view columns and column defaults evaluated as the caller.
grant execute on function app.is_admin(), app.ist_date(timestamptz), app.today() to authenticated;
grant usage on all sequences in schema app to authenticated;

-- Row level security limits all of this to Admins.
grant select on all tables in schema public to authenticated;
grant insert, update on public.app_settings, public.regions, public.territories, public.centres, public.doctor_groups,
  public.investigation_categories, public.investigation_subcategories, public.investigations, public.questionnaire_questions,
  public.executives, public.executive_start_locations, public.visit_plans to authenticated;
grant insert on public.tariffs to authenticated;
grant update (is_active) on public.tariffs to authenticated;
grant insert, update on public.doctor_locations to authenticated;
grant delete on public.regions, public.territories, public.doctor_groups, public.investigation_categories,
  public.investigation_subcategories, public.executive_start_locations, public.visit_plans to authenticated;
