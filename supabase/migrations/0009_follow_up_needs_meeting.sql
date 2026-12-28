-- A follow-up is complete only when the executive has met the doctor in person
-- on a later visit than the one that created it.
create or replace function public.complete_follow_up(p_id uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e uuid := app.require_executive(); f follow_ups;
begin
  select * into f from follow_ups where id = p_id and executive_id = e and completed_at is null for update;
  if not found then return; end if;
  if not exists (select 1 from visits v join visits origin on origin.id = f.visit_id
    where v.executive_id = e and v.doctor_id = f.doctor_id and v.outcome = 'met_doctor'
      and v.id <> origin.id and v.checked_in_at > origin.checked_in_at) then
    raise exception 'You have not met this doctor since the follow-up was set';
  end if;
  update follow_ups set completed_at = now() where id = f.id;
end $$;

-- Meeting the doctor completes the follow-ups that are due.
create or replace function public.check_out(p jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v visits := app.current_visit(app.require_executive());
begin
  if v.meeting_started_at is not null and v.meeting_ended_at is null then raise exception 'End the meeting first'; end if;
  if p ->> 'outcome' = 'met_doctor' and v.meeting_started_at is null then
    raise exception 'Record the meeting before choosing "Doctor met personally"';
  end if;
  perform app.save_visit_result(v, p);
  perform app.set_status(v.session_id, 'meeting_completed');
  if p ->> 'outcome' = 'met_doctor' then
    update follow_ups set completed_at = now() where executive_id = v.executive_id and doctor_id = v.doctor_id
      and visit_id <> v.id and completed_at is null and due_date <= app.today();
  end if;
end $$;
